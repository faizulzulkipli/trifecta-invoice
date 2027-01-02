require('dotenv').config();
const { Pool, types } = require('pg');

// Return DATE as 'YYYY-MM-DD' string, NUMERIC as number, BIGINT as number
types.setTypeParser(1082, (v) => v);
types.setTypeParser(1700, (v) => parseFloat(v));
types.setTypeParser(20, (v) => parseInt(v, 10));

const config = require('./config');
const { createMockDb } = require('./mock-db');

// Where the connection string comes from: DATABASE_URL env var first, then the file saved by the setup page.
const currentUrl = () => process.env.DATABASE_URL || config.load().database_url || '';
let usingMock = false;
const isConfigured = () => !!currentUrl() || usingMock;

// SSL: Supabase needs it; a local Postgres usually has none. "sslmode" in the URL is handled here
// (not by pg) so a pasted "?sslmode=require" doesn't switch on strict certificate checking.
function makePool(url, opts = {}) {
  const mode = (/[?&]sslmode=([^&]*)/.exec(url) || [])[1];
  const cleanUrl = url.replace(/([?&])sslmode=[^&]*&?/, '$1').replace(/[?&]$/, '');
  const local = /@(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(url);
  const noSsl = process.env.DATABASE_SSL === 'false' || mode === 'disable' || (local && process.env.DATABASE_SSL !== 'true');
  const p = new Pool({
    connectionString: cleanUrl,
    ssl: noSsl ? false : { rejectUnauthorized: false },
    max: 8,
    idleTimeoutMillis: 10 * 60 * 1000, // keep connections open: a new one to Supabase costs a slow TLS handshake
    keepAlive: true,
    connectionTimeoutMillis: 10000,
    ...opts,
  });
  p.on('error', (err) => console.error('Unexpected PG pool error', err.message));
  return p;
}

const isProdLike = () => !!process.env.RENDER_SERVICE_ID || process.env.NODE_ENV === 'production';
const canUseMock = () => !isProdLike() && !currentUrl();

let pool = null;
function fallbackToMock(reason) {
  if (!canUseMock()) {
    console.error('Refusing mock database fallback:', reason || 'DATABASE_URL unavailable');
    return false;
  }
  const old = pool;
  if (old && old.isMock) return true;
  console.warn('[AI Studio] Falling back to in-memory mock database (data resets on restart):', reason || 'DATABASE_URL unavailable');
  clearInterval(connect.ping);
  usingMock = true;
  pool = createMockDb();
  module.exports.pool = pool;
  module.exports.usingMock = usingMock;
  if (old && !old.isMock) old.end().catch(() => {});
  return true;
}

// Point the app at a (new) database. Called at boot and again when the setup page finishes.
function connect(url) {
  const old = pool;
  usingMock = false;
  try {
    pool = makePool(url);
    module.exports.pool = pool;
    module.exports.usingMock = usingMock;
    if (old && !old.isMock) old.end().catch(() => {});
    // open one connection now (and keep it warm) so the first page after a quiet spell isn't the slow one
    pool.query('select 1').catch(() => {});
    clearInterval(connect.ping);
    connect.ping = setInterval(() => { if (pool && !pool.isMock) pool.query('select 1').catch(() => {}); }, 4 * 60 * 1000);
    connect.ping.unref();
  } catch (err) {
    console.error('Database connection setup failed:', err.message);
    pool = null;
    module.exports.pool = pool;
    module.exports.usingMock = usingMock;
    if (canUseMock()) fallbackToMock(err.message);
  }
}

const notReady = () => { const e = new Error('Database is not configured yet'); e.code = 'NOT_CONFIGURED'; return e; };
const query = (text, params) => (pool ? pool.query(text, params) : Promise.reject(notReady()));

async function tx(fn) {
  if (!pool) throw notReady();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) { /* ignore */ }
    throw e;
  } finally {
    client.release();
  }
}

if (currentUrl()) {
  connect(currentUrl());
} else if (canUseMock()) {
  fallbackToMock('DATABASE_URL not set');
}

// ---- Date helpers (Malaysia time, independent of server timezone) ----
const TZ = 'Asia/Kuala_Lumpur';
const pad = (n) => String(n).padStart(2, '0');

function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}
function currentMonth() {
  return today().slice(0, 7);
}
function monthRange(ym) {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(last)}` };
}
function addDays(d, n) {
  const dt = new Date(d + 'T00:00:00Z');
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}
function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}`;
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function monthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

module.exports = { pool, usingMock, canUseMock, fallbackToMock, connect, makePool, currentUrl, isConfigured, query, tx, today, currentMonth, monthRange, addDays, addMonths, monthLabel, round2 };
