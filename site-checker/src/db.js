import {readFile} from 'node:fs/promises';
import pg from 'pg';

// Postgres returns bigint ids as text by default; ours are small enough to be numbers.
pg.types.setTypeParser(20, Number);

export async function openDb(connectionString) {
  const db = new pg.Pool({connectionString, max: 5});
  db.on('error', (e) => console.error('Database connection lost:', e.message));
  await db.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  return db;
}

// Anything still marked running when the app starts was cut off by a restart.
export async function clearInterrupted(db, site) {
  for (const [table, col] of [['runs', 'error'], ['load_tests', 'reason']])
    await db.query(`update ${table} set status='failed', finished_at=now(), ${col}='Interrupted by a restart' where site=$1 and status='running'`, [site]);
}

// Returns null if today's scheduled check has already been claimed.
export async function startRun(db, site, kind, localDay) {
  const r = await db.query(`insert into runs (site, kind, local_day) values ($1,$2,$3) on conflict do nothing returning id`, [site, kind, localDay]);
  return r.rows[0]?.id ?? null;
}

export async function finishRun(db, id, {pages, issues, summary: s}) {
  const c = await db.connect();
  try {
    await c.query('begin');
    await c.query(`insert into pages (run_id,url,status,ok,ms,bytes,title,words,error)
      select $1, * from jsonb_to_recordset($2::jsonb) as p(url text,status int,ok boolean,ms int,bytes int,title text,words int,error text)`, [id, clean(pages)]);
    await c.query(`insert into issues (run_id,url,severity,code,message)
      select $1, * from jsonb_to_recordset($2::jsonb) as i(url text,severity text,code text,message text)`, [id, clean(issues)]);
    await c.query(`update runs set status='done', finished_at=now(), pages=$2, broken=$3, errors=$4, warnings=$5, median_ms=$6, p95_ms=$7 where id=$1`,
      [id, s.pages, s.broken, s.errors, s.warnings, s.medianMs, s.p95Ms]);
    await c.query('commit');
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally { c.release(); }
}
// Postgres text cannot hold NUL characters.
const clean = (rows) => JSON.stringify(rows, (k, v) => typeof v === 'string' ? v.replaceAll('\0', '') : v);

export const failRun = (db, id, message) => db.query(`update runs set status='failed', finished_at=now(), error=$2 where id=$1`, [id, message]);

export async function startLoad(db, site, peak) {
  return (await db.query('insert into load_tests (site, peak) values ($1,$2) returning id', [site, peak])).rows[0].id;
}
export const saveStage = (db, id, s) => db.query('insert into load_stages values ($1,$2,$3,$4,$5,$6,$7)',
  [id, s.visitors, s.requests, s.errors, s.rps, s.p50 === null ? null : Math.round(s.p50), s.p95 === null ? null : Math.round(s.p95)]);
export const finishLoad = (db, id, {status = 'done', passed = null, reason}) =>
  db.query('update load_tests set status=$2, finished_at=now(), passed=$3, reason=$4 where id=$1', [id, status, passed, reason]);

export async function workingPages(db, site) {
  const r = await db.query(`select url from pages where words is not null and ok and run_id =
    (select max(id) from runs where site=$1 and status='done') order by url`, [site]);
  return r.rows.map((x) => x.url);
}

export async function overview(db, site) {
  const [runs, tests] = await Promise.all([
    db.query(`select id,kind,status,started_at,finished_at,pages,broken,errors,warnings,median_ms,p95_ms,error from runs where site=$1 order by id desc limit 90`, [site]),
    db.query(`select t.id,t.peak,t.status,t.started_at,t.passed,t.reason,
      coalesce((select json_agg(s order by s.visitors) from load_stages s where s.test_id=t.id),'[]') as stages
      from load_tests t where site=$1 order by id desc limit 10`, [site]),
  ]);
  return {site, runs: runs.rows, loadTests: tests.rows};
}

export async function runDetail(db, site, id) {
  const run = (await db.query('select id from runs where id=$1 and site=$2', [id, site])).rows[0];
  if (!run) return null;
  const prev = (await db.query(`select max(id) as id from runs where site=$1 and status='done' and id<$2`, [site, id])).rows[0].id;
  const [pages, issues] = await Promise.all([
    db.query('select url,status,ok,ms,bytes,title,words,error from pages where run_id=$1 order by ok, url', [id]),
    db.query(`select i.url,i.severity,i.code,i.message,
      $2::bigint is not null and not exists (select 1 from issues p where p.run_id=$2 and p.url=i.url and p.code=i.code) as is_new
      from issues i where run_id=$1 order by array_position(array['error','warning','info'], severity), code, url`, [id, prev]),
  ]);
  return {pages: pages.rows, issues: issues.rows};
}
