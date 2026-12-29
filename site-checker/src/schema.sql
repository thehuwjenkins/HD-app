create table if not exists runs (
  id bigint generated always as identity primary key,
  site text not null,
  kind text not null check (kind in ('scheduled','manual')),
  local_day date not null,
  status text not null default 'running' check (status in ('running','done','failed')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  pages int, broken int, errors int, warnings int, median_ms int, p95_ms int,
  error text
);
-- One scheduled check per site per day, however many copies of the app are running.
create unique index if not exists runs_one_scheduled_a_day on runs (site, local_day) where kind = 'scheduled';
create index if not exists runs_recent on runs (site, id desc);

create table if not exists pages (
  run_id bigint not null references runs on delete cascade,
  url text not null,
  status int, ok boolean not null, ms int not null, bytes int not null, title text not null default '', words int, error text,
  primary key (run_id, url)
);
create table if not exists issues (
  id bigint generated always as identity primary key,
  run_id bigint not null references runs on delete cascade,
  url text not null,
  severity text not null check (severity in ('error','warning','info')),
  code text not null,
  message text not null
);
create index if not exists issues_run on issues (run_id);

create table if not exists load_tests (
  id bigint generated always as identity primary key,
  site text not null,
  peak int not null,
  status text not null default 'running' check (status in ('running','done','failed')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  passed boolean,
  reason text
);
create table if not exists load_stages (
  test_id bigint not null references load_tests on delete cascade,
  visitors int not null,
  requests int not null, errors int not null, rps real not null, p50 int, p95 int,
  primary key (test_id, visitors)
);
