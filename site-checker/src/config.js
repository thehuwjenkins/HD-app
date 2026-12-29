// Settings come from environment variables; see README.md.
const int = (name, fallback, min, max) => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) throw Error(`${name} must be a whole number from ${min} to ${max}`);
  return n;
};

// Every request says plainly what it is, so it can be filtered out of visitor statistics.
export const userAgent = (purpose) => `HDSiteChecker/1.0 (synthetic monitoring; ${purpose})`;
export const syntheticHeaders = (purpose) => ({'user-agent': userAgent(purpose), 'x-synthetic-traffic': purpose});

// Hard limits for the load test, whatever is asked for.
export const MAX_VISITORS = 100;
export const MAX_REQUESTS = 5000;

export function loadConfig() {
  const site = new URL(process.env.SITE_URL || 'https://www.hd-events.co.uk').origin;
  const checkTime = process.env.CHECK_TIME || '06:30';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(checkTime)) throw Error('CHECK_TIME must look like 06:30');
  return {
    site,
    checkTime,
    timeZone: process.env.CHECK_TIMEZONE || 'Europe/London',
    databaseUrl: process.env.DATABASE_URL || 'postgres://localhost/site_checker',
    maxPages: int('MAX_PAGES', 300, 1, 5000),
    port: int('PORT', 8090, 1, 65535),
    host: process.env.HOST || '127.0.0.1',
    password: process.env.DASHBOARD_PASSWORD || '',
  };
}
