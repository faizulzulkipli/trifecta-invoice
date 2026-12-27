// First-run setup: connect to Supabase, install the tables, create the first admin.
// Open only while the system has no admin account, and only with the one-time setup code
// that is printed in the server log (so a stranger who finds the URL first cannot take it over).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('./db');
const config = require('./config');

const state = { needsSetup: true, dbOk: false, dbError: '' };

// ------------------------------------------------------------- setup code
const rawCode = (process.env.SETUP_CODE || crypto.randomBytes(6).toString('hex')).toUpperCase();
const norm = (s) => String(s || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
const SETUP_CODE = norm(rawCode);
const prettyCode = SETUP_CODE.match(/.{1,4}/g).join('-');

function codeOk(input) {
  const a = Buffer.from(norm(input)); const b = Buffer.from(SETUP_CODE);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function printCode() {
  const line = '='.repeat(62);
  console.log(`\n${line}\n  FIRST-TIME SETUP REQUIRED\n  Open this site in your browser and enter the setup code:\n\n        ${prettyCode}\n${line}\n`);
}

const bad = (m) => Object.assign(new Error(m), { status: 400 });
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Wrong-code attempts per IP
const wrong = new Map();
function guard(req) {
  if (!state.needsSetup) throw Object.assign(new Error('Setup is already complete.'), { status: 409 });
  const now = Date.now();
  const list = (wrong.get(req.ip) || []).filter((t) => now - t < 15 * 60e3);
  if (list.length >= 8) throw Object.assign(new Error('Too many wrong codes. Try again in 15 minutes.'), { status: 429 });
  if (!codeOk(req.body && req.body.code)) {
    list.push(now); wrong.set(req.ip, list);
    throw Object.assign(new Error('Wrong setup code. Copy it from the server log (Render: your service → Logs).'), { status: 403 });
  }
}

// ------------------------------------------------------------- database helpers
function cleanUrl(raw) {
  const url = String(raw || '').trim().replace(/^["']|["']$/g, '');
  if (!url) throw bad('Paste the Supabase connection string.');
  if (!/^postgres(ql)?:\/\//i.test(url)) throw bad('The connection string must start with postgresql://');
  if (/\[YOUR-PASSWORD\]/i.test(url)) throw bad('Replace [YOUR-PASSWORD] in the string with your real database password.');
  try { new URL(url); } catch (e) {
    throw bad('Could not read the connection string. If your password contains characters such as @ # / : ? replace them with %40 %23 %2F %3A %3F (or reset the password to letters and numbers).');
  }
  return url;
}

// Plain-language explanation of a failed connection
function friendly(e, url) {
  const msg = String((e && e.message) || e);
  const host = ((/@([^:/?]+)/.exec(url || '') || [])[1] || '');
  const direct = /^db\..+\.supabase\.co$/i.test(host);
  if (e && e.code === '28P01' || /password authentication failed/i.test(msg)) return 'Wrong database password. In Supabase use Project Settings → Database → Reset database password, then paste the new one into the string.';
  if (/tenant or user not found/i.test(msg)) return 'Supabase did not recognise the username. Copy the whole Session pooler string again (the username looks like postgres.yourprojectref).';
  if (direct && /ENOTFOUND|ENETUNREACH|ETIMEDOUT|ECONNREFUSED|EAI_AGAIN/.test(msg + (e.code || ''))) return 'This is the Direct connection string, which only works over IPv6 and cannot be reached from Render. In Supabase click Connect → Session pooler and use that string instead.';
  if (e && /ENOTFOUND|EAI_AGAIN/.test(e.code || msg)) return `Could not find the server "${host}". Check the host name in the connection string.`;
  if (e && /ETIMEDOUT|ECONNREFUSED|ENETUNREACH/.test(e.code || msg)) return 'Could not reach the database server (timed out). Check the string, and that the Supabase project is not paused.';
  if (/does not exist/i.test(msg) && /database/i.test(msg)) return 'That database name does not exist. In the string it is the part after the last slash (normally "postgres").';
  return `Could not connect: ${msg}`;
}

async function withTempPool(url, fn) {
  const p = db.makePool(url, { max: 1, connectionTimeoutMillis: 10000 });
  try {
    try { await p.query('select 1'); } catch (e) { throw bad(friendly(e, url)); }
    return await fn(p);
  } finally { await p.end().catch(() => {}); }
}

async function inspect(p) {
  const has = (await p.query(`select to_regclass('public.users') is not null as h`)).rows[0].h;
  const users = has ? (await p.query('select count(*)::int as n from users')).rows[0].n : 0;
  const dbname = (await p.query('select current_database() as d')).rows[0].d;
  return { has_schema: has, user_count: users, database: dbname };
}

// Optional: create the first admin from environment variables (older / scripted installs).
async function ensureEnvAdmin() {
  if (!process.env.ADMIN_PASSWORD) return;
  const { rows } = await db.query('select count(*)::int as n from users');
  if (rows[0].n > 0) return;
  const email = (process.env.ADMIN_EMAIL || 'admin@trifecta.local').toLowerCase();
  await db.query('insert into users(email,name,role,password_hash) values($1,$2,$3,$4)',
    [email, process.env.ADMIN_NAME || 'Administrator', 'admin', await bcrypt.hash(process.env.ADMIN_PASSWORD, 10)]);
  console.log(`Created first admin user from environment: ${email}`);
}

// Decide whether the app is ready or still needs the setup page.
async function refresh() {
  state.dbError = '';
  if (!db.isConfigured()) {
    db.fallbackToMock('DATABASE_URL not set');
  }
  try {
    await db.query('select 1');
    state.dbOk = true;
    const has = (await db.query(`select to_regclass('public.users') is not null as h`)).rows[0].h;
    if (!has) { state.needsSetup = true; return; }
    await ensureEnvAdmin();
    state.needsSetup = (await db.query('select count(*)::int as n from users')).rows[0].n === 0;
  } catch (e) {
    if (!db.usingMock) {
      db.fallbackToMock(friendly(e, db.currentUrl()));
      state.dbOk = true;
      state.dbError = '';
      state.needsSetup = false;
      return;
    }
    state.dbOk = false; state.needsSetup = true; state.dbError = friendly(e, db.currentUrl());
  }
}

let lastRefresh = 0;
async function init() {
  await refresh(); lastRefresh = Date.now();
  if (state.needsSetup) printCode();
  else console.log('Setup already complete.');
}

// ------------------------------------------------------------- routes
function register(app) {
  // While setup is needed the rest of the API is closed.
  app.use((req, res, next) => {
    const url = String(req.originalUrl || req.url || '').split('?')[0];
    if (!state.needsSetup || !url.startsWith('/api/') || url.startsWith('/api/setup/')) return next();
    res.status(503).json({ error: 'The system has not been set up yet.', setup_required: true });
  });

  app.get('/api/setup/status', ah(async (req, res) => {
    // Self-heal: if the database was briefly unreachable at boot, re-check (at most every 3 s).
    if (state.needsSetup && Date.now() - lastRefresh > 3000) { await refresh(); lastRefresh = Date.now(); }
    if (!state.needsSetup) return res.json({ needs_setup: false });
    res.json({
      needs_setup: true,
      db_configured: db.isConfigured(),
      db_ok: state.dbOk,
      db_error: state.dbError,
      db_from_env: !!process.env.DATABASE_URL,
      is_render: !!process.env.RENDER_SERVICE_ID,
    });
  }));

  app.post('/api/setup/test', ah(async (req, res) => {
    guard(req);
    const url = req.body.database_url ? cleanUrl(req.body.database_url) : db.currentUrl();
    if (!url) throw bad('Paste the Supabase connection string.');
    const info = await withTempPool(url, inspect);
    res.json({ ok: true, ...info });
  }));

  app.post('/api/setup/complete', ah(async (req, res) => {
    guard(req);
    const b = req.body;
    const url = b.database_url ? cleanUrl(b.database_url) : db.currentUrl();
    if (!url) throw bad('Paste the Supabase connection string.');

    let adminCreated = false;
    await withTempPool(url, async (p) => {
      const info = await inspect(p);
      // Validate the admin details first so a typo cannot leave a half-finished setup.
      let admin = null;
      if (info.user_count === 0) {
        const name = String(b.admin_name || '').trim();
        const email = String(b.admin_email || '').trim().toLowerCase();
        const pw = String(b.admin_password || '');
        if (!name) throw bad('Enter the admin name.');
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('Enter a valid admin email address.');
        if (pw.length < 8) throw bad('The admin password must be at least 8 characters.');
        admin = { name, email, hash: await bcrypt.hash(pw, 10) };
      }
      // Tables + default subjects (safe to run on a database that already has them)
      await p.query(fs.readFileSync(path.join(__dirname, 'supabase', 'schema.sql'), 'utf8'));
      if (admin) {
        const r = await p.query(
          `insert into users(name,email,password_hash,role) select $1,$2,$3,'admin' where not exists (select 1 from users) returning id`,
          [admin.name, admin.email, admin.hash]);
        adminCreated = r.rows.length > 0;
      }
      if (b.sample_data) {
        const has = (await p.query('select 1 from parents limit 1')).rows.length;
        if (!has) await p.query(fs.readFileSync(path.join(__dirname, 'supabase', 'sample-data.sql'), 'utf8'));
      }
    });

    // Remember the connection, then switch the running app over to it.
    let persisted = true;
    if (process.env.DATABASE_URL) persisted = process.env.DATABASE_URL === url;
    else { try { config.save({ ...config.load(), database_url: url }); } catch (e) { persisted = false; console.warn('Could not save config file:', e.message); } }
    db.connect(url);
    await refresh(); lastRefresh = Date.now();
    res.json({ ok: true, admin_created: adminCreated, persisted, is_render: !!process.env.RENDER_SERVICE_ID });
  }));
}

module.exports = { register, init, state };
