require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const zlib = require('zlib');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./db');
const setup = require('./setup');
const { query, tx, today, currentMonth, monthRange, addDays, addMonths, monthLabel, round2 } = db;

// ---- gzip: pages, scripts and API answers are 4-8x smaller on the wire (no extra package needed)
function gzip(req, res, next) {
  if (req.method === 'HEAD' || !/\bgzip\b/.test(req.headers['accept-encoding'] || '')) return next();
  const write = res.write.bind(res), end = res.end.bind(res), chunks = [];
  let decided = false, active = false;
  const decide = () => {
    if (decided) return; decided = true;
    const type = String(res.getHeader('Content-Type') || '');
    active = !res.getHeader('Content-Encoding') && res.statusCode !== 204 && res.statusCode !== 304 && /json|text|javascript|xml|svg/.test(type);
    if (active) { res.removeHeader('Content-Length'); res.setHeader('Content-Encoding', 'gzip'); res.setHeader('Vary', 'Accept-Encoding'); }
  };
  res.write = (chunk, enc, cb) => {
    decide(); if (!active) return write(chunk, enc, cb);
    chunks.push(Buffer.from(chunk, typeof enc === 'string' ? enc : undefined));
    const done = typeof enc === 'function' ? enc : cb; if (done) done(); return true;
  };
  res.end = (chunk, enc, cb) => {
    decide(); if (!active) return end(chunk, enc, cb);
    if (chunk && typeof chunk !== 'function') chunks.push(Buffer.from(chunk, typeof enc === 'string' ? enc : undefined));
    const body = Buffer.concat(chunks);
    if (body.length < 1024) { res.removeHeader('Content-Encoding'); res.setHeader('Content-Length', body.length); return end(body); }
    zlib.gzip(body, { level: 6 }, (err, z) => {
      if (err) { res.removeHeader('Content-Encoding'); return end(body); }
      res.setHeader('Content-Length', z.length); end(z);
    });
    return res;
  };
  next();
}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(gzip);
app.use(express.json({ limit: '256kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  // Only this site's own scripts may run: an injected <script> or onerror= handler is blocked by the browser.
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'");
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  if (req.path.startsWith('/api/') || req.path === '/healthz') res.setHeader('Cache-Control', 'no-store');
  next();
});

let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  JWT_SECRET = crypto.randomBytes(32).toString('hex');
  console.warn('JWT_SECRET not set - using a random one. Logins will reset on every restart.');
}

// ------------------------------------------------------------------ helpers
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (m) => new HttpError(400, m);
const notFound = (m = 'Not found') => new HttpError(404, m);
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isMonth = (s) => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const str = (v) => (v === undefined || v === null ? '' : String(v).trim());
const num = (v, d = 0) => (v === undefined || v === null || v === '' ? d : Number(v));
// A record id from the URL or query string: a positive whole number, otherwise a clean 400.
const pid = (v) => { const n = Number(v); if (!Number.isSafeInteger(n) || n < 1) throw bad('Invalid id'); return n; };
const bool = (v, d = true) => (v === undefined || v === null ? d : v === true || v === 'true' || v === 1 || v === '1');

// Tiny WHERE builder: add('col = ?', value) / raw('col is null')
function Q() {
  const params = [];
  const parts = [];
  return {
    params,
    add(sql, val) { params.push(val); parts.push(sql.replaceAll('?', '$' + params.length)); },
    raw(sql) { parts.push(sql); },
    get where() { return parts.length ? 'where ' + parts.join(' and ') : ''; },
  };
}

const METHODS = ['cash', 'bank_transfer', 'duitnow', 'online_banking', 'cheque', 'card', 'ewallet', 'other'];

// ------------------------------------------------------------------ auth
const loginAttempts = new Map();
setInterval(() => { const now = Date.now(); for (const [k, v] of loginAttempts) if (now > v.reset) loginAttempts.delete(k); }, 10 * 60 * 1000).unref();
function hit(key, max) {
  const now = Date.now();
  const rec = loginAttempts.get(key) || { n: 0, reset: now + 15 * 60 * 1000 };
  if (now > rec.reset) { rec.n = 0; rec.reset = now + 15 * 60 * 1000; }
  rec.n++; loginAttempts.set(key, rec);
  return rec.n > max;
}
// Max 10 wrong tries per person+email and 60 per person (IP) in 15 minutes.
function loginLimiter(req, res, next) {
  const email = str(req.body && req.body.email).toLowerCase().slice(0, 200);
  if (hit('ip:' + req.ip, 60) || hit('ip-email:' + req.ip + '|' + email, 10))
    return res.status(429).json({ error: 'Too many login attempts. Try again in 15 minutes.' });
  req._loginKey = 'ip-email:' + req.ip + '|' + email;
  next();
}

// A token is only a claim: every request re-checks that the account is still active, still has this role and
// still has the password the token was issued for (so deactivating, demoting or resetting a password cuts access at once).
const pwTag = (hash) => crypto.createHash('sha256').update(String(hash)).digest('hex').slice(0, 16);
const signToken = (u) => jwt.sign({ id: u.id, pv: pwTag(u.password_hash) }, JWT_SECRET, { algorithm: 'HS256', expiresIn: '12h' });
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser', 10);

const userCache = new Map(); // id -> { u, exp }: saves a database round trip on every request
const USER_TTL = 30 * 1000;
const forgetUsers = () => userCache.clear(); // called whenever a user is edited, so changes still apply at once
const auth = ah(async (req, res, next) => {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Not signed in' });
  let p;
  try { p = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }); }
  catch (e) { return res.status(401).json({ error: 'Session expired. Please sign in again.' }); }
  let hit = userCache.get(Number(p.id));
  if (!hit || hit.exp < Date.now()) {
    const { rows } = await query('select id,email,name,role,active,password_hash from users where id=$1', [Number(p.id)]);
    hit = { u: rows[0], exp: Date.now() + USER_TTL };
    if (hit.u) userCache.set(Number(p.id), hit); else userCache.delete(Number(p.id));
  }
  const u = hit.u;
  if (!u || !u.active || p.pv !== pwTag(u.password_hash)) return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  req.user = { id: u.id, email: u.email, name: u.name, role: u.role };
  next();
});
const adminOnly = (req, res, next) =>
  req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Admin access required' });

// ---- activity log: who did what (changes only, never passwords)
const AUDIT_SQL = `alter table settings add column if not exists payment_qr text default '';
  alter table products add column if not exists billing_type text not null default 'monthly' check (billing_type in ('monthly','hourly'));
  alter table enrolments add column if not exists hours_per_month numeric(6,2);
  alter table invoices add column if not exists ref_commission numeric(12,2) not null default 0;
  create or replace function recalc_invoice(p_id bigint) returns void
  language plpgsql as $$
  declare
    v_status text;
    v_sub numeric(12,2);
    v_disc numeric(12,2);
    v_ref numeric(12,2);
    v_total numeric(12,2);
    v_paid numeric(12,2);
  begin
    select status, discount, coalesce(ref_commission, 0) into v_status, v_disc, v_ref from invoices where id = p_id;
    if v_status is null or v_status = 'void' then return; end if;
    select coalesce(sum(amount), 0) into v_sub from invoice_items where invoice_id = p_id;
    select coalesce(sum(a.amount), 0) into v_paid
      from payment_allocations a
      join payments p on p.id = a.payment_id
     where a.invoice_id = p_id and p.status = 'valid';
    v_total := greatest(v_sub - v_disc - v_ref, 0);
    update invoices set
      subtotal    = v_sub,
      total       = v_total,
      amount_paid = v_paid,
      balance     = v_total - v_paid,
      status      = case when v_paid >= v_total then 'paid'
                         when v_paid > 0 then 'partial'
                         else 'unpaid' end,
      updated_at  = now()
    where id = p_id;
  end $$;
  create table if not exists audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id bigint, user_email text, action text not null, path text, status int, ip text, detail text);
  create index if not exists audit_log_at_idx on audit_log (at desc);
  alter table audit_log enable row level security;
  create index if not exists invoices_open_idx on invoices (due_date) where status in ('unpaid','partial');
  create index if not exists payments_status_date_idx on payments (status, payment_date);`;
const redact = (b) => JSON.stringify(b, (k, v) => (/pass|token|secret/i.test(k) ? '***' : v)).slice(0, 2000);
function audit(entry) {
  return query('insert into audit_log(user_id,user_email,action,path,status,ip,detail) values($1,$2,$3,$4,$5,$6,$7)',
    [entry.user_id || null, entry.user_email || '', entry.action, entry.path || '', entry.status || null, entry.ip || '', entry.detail || ''])
    .catch((e) => console.warn('audit log failed:', e.message));
}
function auditChanges(req, res, next) {
  if (req.method === 'GET') return next();
  res.on('finish', () => audit({ user_id: req.user.id, user_email: req.user.email, action: req.method, path: req.originalUrl.split('?')[0],
    status: res.statusCode, ip: req.ip, detail: redact(req.body) }));
  next();
}

app.get('/healthz', ah(async (req, res) => {
  if (setup.state.needsSetup) return res.json({ ok: true, setup: true }); // keep Render's health check green during first-run setup
  await query('select 1');
  res.json({ ok: true });
}));

// First-run setup page API (also closes the rest of the API until setup is done)
setup.register(app);

app.post('/api/auth/login', loginLimiter, ah(async (req, res) => {
  const email = str(req.body.email).toLowerCase();
  const password = String(req.body.password == null ? '' : req.body.password).slice(0, 200);
  const { rows } = await query('select * from users where lower(email)=$1 and active', [email]);
  const u = rows[0];
  // compare even when the email is unknown so the response time does not reveal which emails exist
  const ok = await bcrypt.compare(password, u ? u.password_hash : DUMMY_HASH);
  if (!u || !ok) {
    audit({ user_email: email.slice(0, 200), action: 'LOGIN FAILED', path: '/api/auth/login', status: 401, ip: req.ip });
    throw new HttpError(401, 'Wrong email or password');
  }
  loginAttempts.delete(req._loginKey);
  audit({ user_id: u.id, user_email: u.email, action: 'LOGIN', path: '/api/auth/login', status: 200, ip: req.ip });
  res.json({ token: signToken(u), user: { id: u.id, email: u.email, name: u.name, role: u.role } });
}));

app.get('/api/auth/me', auth, (req, res) => res.json({ user: req.user }));

app.post('/api/auth/change-password', auth, ah(async (req, res) => {
  const current = String(req.body.current_password == null ? '' : req.body.current_password).slice(0, 200);
  const next = String(req.body.new_password == null ? '' : req.body.new_password).slice(0, 200);
  if (next.length < 8) throw bad('New password must be at least 8 characters');
  const { rows } = await query('select * from users where id=$1', [req.user.id]);
  if (!rows[0] || !(await bcrypt.compare(current, rows[0].password_hash))) throw bad('Current password is wrong');
  const hash = await bcrypt.hash(next, 10);
  await query('update users set password_hash=$1 where id=$2', [hash, req.user.id]);
  forgetUsers();
  audit({ user_id: req.user.id, user_email: req.user.email, action: 'PASSWORD CHANGED', path: req.originalUrl, status: 200, ip: req.ip });
  res.json({ ok: true, token: signToken({ id: req.user.id, password_hash: hash }) }); // other sessions are signed out
}));

// everything below needs login
app.use('/api', auth, auditChanges);

// ------------------------------------------------------------------ users (admin)
app.get('/api/users', adminOnly, ah(async (req, res) => {
  const { rows } = await query('select id,email,name,role,active,created_at from users order by name');
  res.json(rows);
}));
app.post('/api/users', adminOnly, ah(async (req, res) => {
  const email = str(req.body.email).toLowerCase();
  const name = str(req.body.name);
  const role = req.body.role === 'admin' ? 'admin' : 'staff';
  if (!email || !name) throw bad('Name and email are required');
  const pw = String(req.body.password == null ? '' : req.body.password).slice(0, 200);
  if (pw.length < 8) throw bad('Password must be at least 8 characters');
  const hash = await bcrypt.hash(pw, 10);
  const { rows } = await query(
    'insert into users(email,name,role,password_hash) values($1,$2,$3,$4) returning id,email,name,role,active',
    [email, name, role, hash]);
  res.status(201).json(rows[0]);
}));
app.put('/api/users/:id', adminOnly, ah(async (req, res) => {
  const id = pid(req.params.id);
  const { name, role, active, password } = req.body;
  if (id === req.user.id && active === false) throw bad('You cannot deactivate your own account');
  if (id === req.user.id && role && role !== 'admin') throw bad('You cannot remove your own admin role');
  const sets = []; const p = [];
  if (name !== undefined) { p.push(str(name)); sets.push(`name=$${p.length}`); }
  if (role !== undefined) { p.push(role === 'admin' ? 'admin' : 'staff'); sets.push(`role=$${p.length}`); }
  if (active !== undefined) { p.push(bool(active)); sets.push(`active=$${p.length}`); }
  if (password) {
    const pw = String(password).slice(0, 200);
    if (pw.length < 8) throw bad('Password must be at least 8 characters');
    p.push(await bcrypt.hash(pw, 10)); sets.push(`password_hash=$${p.length}`);
  }
  if (!sets.length) throw bad('Nothing to update');
  p.push(id);
  const { rows } = await query(`update users set ${sets.join(',')} where id=$${p.length} returning id,email,name,role,active`, p);
  if (!rows[0]) throw notFound();
  forgetUsers();
  res.json(rows[0]);
}));

// ------------------------------------------------------------------ settings
const SETTING_FIELDS = ['company_name', 'reg_no', 'address', 'phone', 'email', 'website', 'bank_name', 'bank_account_no',
  'bank_account_name', 'invoice_prefix', 'receipt_prefix', 'next_invoice_no', 'next_receipt_no', 'payment_terms_days',
  'default_due_day', 'currency', 'invoice_footer', 'print_size', 'payment_qr'];

app.get('/api/settings', ah(async (req, res) => {
  const { rows } = await query('select * from settings where id=1');
  res.json(rows[0]);
}));
app.put('/api/settings', adminOnly, ah(async (req, res) => {
  const sets = []; const p = [];
  for (const f of SETTING_FIELDS) {
    if (req.body[f] === undefined) continue;
    let v = req.body[f];
    if (['next_invoice_no', 'next_receipt_no', 'payment_terms_days', 'default_due_day'].includes(f)) {
      v = parseInt(v, 10);
      if (!Number.isInteger(v) || v < 1) throw bad(`${f} must be a positive whole number`);
    } else if (f === 'payment_qr') {
      v = String(v || '');
      if (v && (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+\/=]+$/.test(v) || v.length > 150000)) throw bad('The QR image must be a PNG or JPG under about 100 KB.');
    } else if (f === 'print_size') {
      if (!['A4', 'A5'].includes(v)) throw bad('Print size must be A4 or A5');
    } else {
      v = str(v);
    }
    if (f === 'company_name' && !v) throw bad('Company name is required');
    p.push(v); sets.push(`${f}=$${p.length}`);
  }
  if (!sets.length) throw bad('Nothing to update');
  const { rows } = await query(`update settings set ${sets.join(',')}, updated_at=now() where id=1 returning *`, p);
  res.json(rows[0]);
}));

// ------------------------------------------------------------------ parents
app.get('/api/parents', ah(async (req, res) => {
  const q = new Q();
  if (req.query.q) q.add('(p.name ilike ? or p.phone ilike ? or p.code ilike ? or p.email ilike ?)', `%${req.query.q}%`);
  if (req.query.active === 'true') q.raw('p.active');
  if (req.query.active === 'false') q.raw('not p.active');
  const { rows } = await query(`
    select p.*,
      (select count(*) from students s where s.parent_id=p.id and s.status='active') as students_count,
      (select coalesce(sum(i.balance),0) from invoices i where i.parent_id=p.id and i.status<>'void') as outstanding
    from parents p ${q.where} order by lower(p.name) limit 1000`, q.params);
  res.json(rows);
}));

async function parentCredit(c, parentId) {
  const { rows } = await c.query(`
    select coalesce(sum(pay.amount - coalesce((select sum(a.amount) from payment_allocations a where a.payment_id=pay.id),0)),0) as credit
    from payments pay where pay.parent_id=$1 and pay.status='valid'`, [parentId]);
  return rows[0].credit;
}

app.get('/api/parents/:id', ah(async (req, res) => {
  const id = pid(req.params.id);
  const { rows } = await query('select * from parents where id=$1', [id]);
  if (!rows[0]) throw notFound('Parent not found');
  const students = (await query(`
    select s.*, coalesce(json_agg(json_build_object('id',e.id,'product_id',e.product_id,'product_name',pr.name,
      'monthly_fee',e.monthly_fee,'class_day',e.class_day,'active',e.active,'billing_type',pr.billing_type,'hours_per_month',e.hours_per_month) order by pr.name) filter (where e.id is not null),'[]') as enrolments
    from students s left join enrolments e on e.student_id=s.id and e.active
    left join products pr on pr.id=e.product_id
    where s.parent_id=$1 group by s.id order by s.name`, [id])).rows;
  const invoices = (await query(
    `select id,number,issue_date,due_date,period_month,status,total,amount_paid,balance from invoices
     where parent_id=$1 and status<>'void' order by issue_date desc, id desc limit 50`, [id])).rows;
  const outstanding = invoices.reduce((s, i) => s + i.balance, 0);
  const total_outstanding = (await query(`select coalesce(sum(balance),0) v from invoices where parent_id=$1 and status<>'void'`, [id])).rows[0].v;
  res.json({ ...rows[0], students, invoices, outstanding: total_outstanding || outstanding, credit: await parentCredit(db.pool, id) });
}));

app.get('/api/parents/:id/open-invoices', ah(async (req, res) => {
  const { rows } = await query(`select id,number,issue_date,due_date,period_month,total,amount_paid,balance,status
    from invoices where parent_id=$1 and status in ('unpaid','partial') and balance>0 order by due_date, id`, [pid(req.params.id)]);
  res.json(rows);
}));

function parentBody(b) {
  const name = str(b.name);
  if (!name) throw bad('Parent name is required');
  return [name, str(b.phone), str(b.email), str(b.address), str(b.ic_no), str(b.notes), bool(b.active)];
}
app.post('/api/parents', ah(async (req, res) => {
  const v = parentBody(req.body);
  const out = await tx(async (c) => {
    const { rows } = await c.query(`select coalesce(max(substring(code from 2)::int),0)+1 as n from parents where code ~ '^P[0-9]+$'`);
    const code = 'P' + String(rows[0].n).padStart(4, '0');
    const r = await c.query(
      'insert into parents(name,phone,email,address,ic_no,notes,active,code) values($1,$2,$3,$4,$5,$6,$7,$8) returning *',
      [...v, code]);
    return r.rows[0];
  });
  res.status(201).json(out);
}));
app.put('/api/parents/:id', ah(async (req, res) => {
  const v = parentBody(req.body);
  const { rows } = await query(
    'update parents set name=$1,phone=$2,email=$3,address=$4,ic_no=$5,notes=$6,active=$7,updated_at=now() where id=$8 returning *',
    [...v, pid(req.params.id)]);
  if (!rows[0]) throw notFound();
  res.json(rows[0]);
}));
app.delete('/api/parents/:id', ah(async (req, res) => {
  const id = pid(req.params.id);
  const used = (await query(`select
     (select count(*) from students where parent_id=$1) s,
     (select count(*) from invoices where parent_id=$1) i,
     (select count(*) from payments where parent_id=$1) p`, [id])).rows[0];
  if (used.s || used.i || used.p) throw new HttpError(409, 'This parent has students, invoices or payments. Set them to inactive instead of deleting.');
  await query('delete from parents where id=$1', [id]);
  res.json({ ok: true });
}));

// ------------------------------------------------------------------ students
app.get('/api/students', ah(async (req, res) => {
  const q = new Q();
  if (req.query.q) q.add('(s.name ilike ? or p.name ilike ? or s.school ilike ?)', `%${req.query.q}%`);
  if (req.query.parent_id) q.add('s.parent_id = ?', pid(req.query.parent_id));
  if (req.query.status) q.add('s.status = ?', req.query.status);
  const { rows } = await query(`
    select s.*, p.name as parent_name, p.phone as parent_phone,
      coalesce((select string_agg(pr.name, ', ' order by pr.name) from enrolments e join products pr on pr.id=e.product_id
                where e.student_id=s.id and e.active),'') as subjects,
      coalesce((select sum(case when pr.billing_type='hourly' then e.monthly_fee*coalesce(e.hours_per_month,0) else e.monthly_fee end)
                from enrolments e join products pr on pr.id=e.product_id where e.student_id=s.id and e.active),0) as monthly_total
    from students s join parents p on p.id=s.parent_id ${q.where} order by lower(s.name) limit 1000`, q.params);
  res.json(rows);
}));
app.get('/api/students/:id', ah(async (req, res) => {
  const id = pid(req.params.id);
  const { rows } = await query(`select s.*, p.name as parent_name from students s join parents p on p.id=s.parent_id where s.id=$1`, [id]);
  if (!rows[0]) throw notFound('Student not found');
  const enrolments = (await query(`select e.*, pr.name as product_name from enrolments e join products pr on pr.id=e.product_id
    where e.student_id=$1 order by e.active desc, pr.name`, [id])).rows;
  res.json({ ...rows[0], enrolments });
}));
function studentBody(b) {
  const name = str(b.name);
  if (!name) throw bad('Student name is required');
  const parent_id = Number(b.parent_id);
  if (!parent_id) throw bad('Please choose a parent');
  const status = ['active', 'inactive', 'graduated'].includes(b.status) ? b.status : 'active';
  const join_date = isDate(b.join_date) ? b.join_date : today();
  return [parent_id, name, str(b.school), str(b.level), str(b.ic_no), join_date, status, str(b.notes)];
}
app.post('/api/students', ah(async (req, res) => {
  const { rows } = await query(
    'insert into students(parent_id,name,school,level,ic_no,join_date,status,notes) values($1,$2,$3,$4,$5,$6,$7,$8) returning *',
    studentBody(req.body));
  res.status(201).json(rows[0]);
}));
app.put('/api/students/:id', ah(async (req, res) => {
  const { rows } = await query(
    'update students set parent_id=$1,name=$2,school=$3,level=$4,ic_no=$5,join_date=$6,status=$7,notes=$8,updated_at=now() where id=$9 returning *',
    [...studentBody(req.body), pid(req.params.id)]);
  if (!rows[0]) throw notFound();
  res.json(rows[0]);
}));
app.delete('/api/students/:id', ah(async (req, res) => {
  const id = pid(req.params.id);
  const used = (await query('select count(*) n from invoice_items where student_id=$1', [id])).rows[0].n;
  if (used) throw new HttpError(409, 'This student appears on invoices. Set the student to inactive instead of deleting.');
  await query('delete from students where id=$1', [id]);
  res.json({ ok: true });
}));

// ------------------------------------------------------------------ products
app.get('/api/products', ah(async (req, res) => {
  const q = new Q();
  if (req.query.q) q.add('(name ilike ? or code ilike ?)', `%${req.query.q}%`);
  if (req.query.active === 'true') q.raw('active');
  if (req.query.category) q.add('category = ?', req.query.category);
  const { rows } = await query(`select * from products ${q.where} order by category, name`, q.params);
  res.json(rows);
}));
function productBody(b) {
  const name = str(b.name);
  if (!name) throw bad('Product name is required');
  const price = num(b.price);
  if (!(price >= 0 && price <= 1000000)) throw bad('Price must be between 0 and 1,000,000');
  const category = ['subject', 'registration', 'material', 'exam', 'other'].includes(b.category) ? b.category : 'subject';
  const hourly = b.billing_type === 'hourly';
  return [str(b.code) || null, name, category, hourly || bool(b.recurring, category === 'subject'), round2(price), str(b.description), bool(b.active), hourly ? 'hourly' : 'monthly'];
}
app.post('/api/products', ah(async (req, res) => {
  const { rows } = await query(
    'insert into products(code,name,category,recurring,price,description,active,billing_type) values($1,$2,$3,$4,$5,$6,$7,$8) returning *',
    productBody(req.body));
  res.status(201).json(rows[0]);
}));
app.put('/api/products/:id', ah(async (req, res) => {
  const id = pid(req.params.id);
  const vals = productBody(req.body);
  const newPrice = vals[4];
  const applyToEnrolments = bool(req.body.apply_to_enrolments, false);
  const out = await tx(async (c) => {
    const cur = (await c.query('select price from products where id=$1 for update', [id])).rows[0];
    if (!cur) throw notFound();
    const oldPrice = round2(cur.price);
    const { rows } = await c.query(
      'update products set code=$1,name=$2,category=$3,recurring=$4,price=$5,description=$6,active=$7,billing_type=$8,updated_at=now() where id=$9 returning *',
      [...vals, id]);
    let enrolments_updated = 0;
    if (applyToEnrolments && newPrice !== oldPrice) {
      const r = await c.query(
        'update enrolments set monthly_fee=$1 where product_id=$2 and monthly_fee=$3',
        [newPrice, id, oldPrice]);
      enrolments_updated = r.rowCount || 0;
    }
    return { ...rows[0], enrolments_updated };
  });
  res.json(out);
}));
app.delete('/api/products/:id', ah(async (req, res) => {
  const id = pid(req.params.id);
  const used = (await query(`select (select count(*) from invoice_items where product_id=$1) + (select count(*) from enrolments where product_id=$1) n`, [id])).rows[0].n;
  if (used) throw new HttpError(409, 'This product is used by invoices or enrolments. Set it to inactive instead of deleting.');
  await query('delete from products where id=$1', [id]);
  res.json({ ok: true });
}));

// ------------------------------------------------------------------ enrolments
app.get('/api/enrolments', ah(async (req, res) => {
  const q = new Q();
  if (req.query.student_id) q.add('e.student_id = ?', pid(req.query.student_id));
  if (req.query.product_id) q.add('e.product_id = ?', pid(req.query.product_id));
  if (req.query.active === 'true') q.raw('e.active');
  const { rows } = await query(`
    select e.*, s.name as student_name, s.level, p.id as parent_id, p.name as parent_name, pr.name as product_name, pr.billing_type
    from enrolments e join students s on s.id=e.student_id join parents p on p.id=s.parent_id join products pr on pr.id=e.product_id
    ${q.where} order by lower(s.name), pr.name limit 2000`, q.params);
  res.json(rows);
}));
function enrolBody(b) {
  const student_id = Number(b.student_id), product_id = Number(b.product_id);
  if (!student_id || !product_id) throw bad('Student and subject are required');
  const fee = num(b.monthly_fee);
  if (!(fee >= 0 && fee <= 1000000)) throw bad('Fee must be between 0 and 1,000,000');
  const hrs = b.hours_per_month === '' || b.hours_per_month == null ? null : num(b.hours_per_month);
  if (hrs !== null && !(hrs >= 0 && hrs <= 744)) throw bad('Hours per month must be between 0 and 744');
  return [student_id, product_id, round2(fee), str(b.class_day), isDate(b.start_date) ? b.start_date : today(),
    isDate(b.end_date) ? b.end_date : null, bool(b.active), hrs === null ? null : round2(hrs)];
}
app.post('/api/enrolments', ah(async (req, res) => {
  const { rows } = await query(
    'insert into enrolments(student_id,product_id,monthly_fee,class_day,start_date,end_date,active,hours_per_month) values($1,$2,$3,$4,$5,$6,$7,$8) returning *',
    enrolBody(req.body));
  res.status(201).json(rows[0]);
}));
app.put('/api/enrolments/:id', ah(async (req, res) => {
  const { rows } = await query(
    'update enrolments set student_id=$1,product_id=$2,monthly_fee=$3,class_day=$4,start_date=$5,end_date=$6,active=$7,hours_per_month=$8 where id=$9 returning *',
    [...enrolBody(req.body), pid(req.params.id)]);
  if (!rows[0]) throw notFound();
  res.json(rows[0]);
}));
app.delete('/api/enrolments/:id', ah(async (req, res) => {
  await query('delete from enrolments where id=$1', [pid(req.params.id)]);
  res.json({ ok: true });
}));

// ------------------------------------------------------------------ invoices
function normItems(items) {
  if (!Array.isArray(items) || !items.length) throw bad('Add at least one line item');
  if (items.length > 100) throw bad('An invoice can have at most 100 lines');
  return items.map((it) => {
    const description = str(it.description);
    if (!description) throw bad('Every line item needs a description');
    const qty = num(it.qty, 1);
    const price = num(it.unit_price, 0);
    if (!(qty > 0 && qty <= 10000)) throw bad('Quantity must be more than 0 and at most 10,000');
    if (!(price >= 0 && price <= 1000000)) throw bad('Price must be between 0 and 1,000,000');
    return {
      product_id: Number(it.product_id) || null,
      student_id: Number(it.student_id) || null,
      description, qty, unit_price: round2(price), amount: round2(qty * price),
    };
  });
}

// All lines of one or many invoices in a single database call.
async function insertItemsBulk(c, rows) {
  if (!rows.length) return;
  await c.query(
    `insert into invoice_items(invoice_id,product_id,student_id,description,qty,unit_price,amount)
     select * from unnest($1::bigint[],$2::bigint[],$3::bigint[],$4::text[],$5::numeric[],$6::numeric[],$7::numeric[])`,
    [rows.map((r) => r.invoice_id), rows.map((r) => r.product_id || null), rows.map((r) => r.student_id || null),
      rows.map((r) => r.description), rows.map((r) => r.qty), rows.map((r) => r.unit_price), rows.map((r) => r.amount)]);
}
const insertItems = (c, invoiceId, items) => insertItemsBulk(c, items.map((it) => ({ ...it, invoice_id: invoiceId })));

async function createInvoice(c, d, userId) {
  const issue = isDate(d.issue_date) ? d.issue_date : today();
  const due = isDate(d.due_date) ? d.due_date : addDays(issue, (await c.query('select payment_terms_days from settings where id=1')).rows[0].payment_terms_days);
  if (due < issue) throw bad('Due date cannot be before the issue date');
  const parent = Number(d.parent_id);
  if (!parent) throw bad('Please choose a parent');
  const items = normItems(d.items);
  const discount = round2(Math.max(num(d.discount), 0));
  const ref_commission = round2(Math.max(num(d.ref_commission), 0));
  if (round2(discount + ref_commission) > round2(items.reduce((t, it) => t + it.amount, 0))) throw bad('Total discount and ref commission cannot be more than the invoice subtotal');
  const period = d.period_month && isMonth(d.period_month.slice(0, 7)) ? d.period_month.slice(0, 7) + '-01' : null;
  const r = await c.query(
    `insert into invoices(number,parent_id,issue_date,due_date,period_month,source,discount,ref_commission,notes,created_by)
     values(next_doc_no('invoice',$3::date),$1,$3,$2,$4,$5,$6,$7,$8,$9) returning id`,
    [parent, due, issue, period, d.source === 'auto' ? 'auto' : 'manual', discount, ref_commission, str(d.notes), userId]);
  const id = r.rows[0].id;
  await insertItems(c, id, items);
  await c.query('select recalc_invoice($1)', [id]);
  return id;
}

async function getInvoice(id) {
  const [h, items, pays] = await Promise.all([
    query(`select i.*, p.name as parent_name, p.phone as parent_phone, p.email as parent_email, p.address as parent_address, p.code as parent_code
      from invoices i join parents p on p.id=i.parent_id where i.id=$1`, [id]),
    query(`select ii.*, s.name as student_name from invoice_items ii left join students s on s.id=ii.student_id
      where ii.invoice_id=$1 order by ii.id`, [id]),
    query(`select a.id, a.amount, pay.id as payment_id, pay.receipt_no, pay.payment_date, pay.method, pay.reference, pay.status
      from payment_allocations a join payments pay on pay.id=a.payment_id where a.invoice_id=$1 order by pay.payment_date, a.id`, [id]),
  ]);
  const inv = h.rows[0];
  if (!inv) return null;
  inv.items = items.rows;
  inv.payments = pays.rows;
  return inv;
}

app.get('/api/invoices', ah(async (req, res) => {
  const q = new Q();
  const t = today();
  if (req.query.q) q.add('(i.number ilike ? or p.name ilike ?)', `%${req.query.q}%`);
  if (req.query.parent_id) q.add('i.parent_id = ?', pid(req.query.parent_id));
  if (req.query.status === 'overdue') { q.add(`i.status in ('unpaid','partial') and i.due_date < ?::date`, t); }
  else if (req.query.status === 'open') q.raw(`i.status in ('unpaid','partial')`);
  else if (req.query.status) q.add('i.status = ?', req.query.status);
  if (isDate(req.query.from)) q.add('i.issue_date >= ?', req.query.from);
  if (isDate(req.query.to)) q.add('i.issue_date <= ?', req.query.to);
  if (isMonth(req.query.month)) q.add('i.period_month = ?', req.query.month + '-01');
  const { rows } = await query(`
    select i.id,i.number,i.parent_id,i.issue_date,i.due_date,i.period_month,i.status,i.source,i.total,i.amount_paid,i.balance,
      p.name as parent_name, p.phone as parent_phone,
      (i.status in ('unpaid','partial') and i.due_date < $${q.params.length + 1}::date) as overdue
    from invoices i join parents p on p.id=i.parent_id ${q.where}
    order by i.issue_date desc, i.id desc limit 1000`, [...q.params, t]);
  res.json(rows);
}));

// Candidates for monthly bulk generation
// What to bill for a month. Monthly-fee subjects are billed in full; hourly subjects are rate x hours, where the
// hours come from `hoursByEnrolment` (typed on the Monthly Billing screen) or else the student's usual hours.
async function monthlyCandidates(c, ym, hoursByEnrolment = {}) {
  const { from, to } = monthRange(ym);
  const label = monthLabel(ym);
  const rows = (await c.query(`
    select p.id as parent_id, p.name as parent_name, s.id as student_id, s.name as student_name,
           e.id as enrolment_id, e.product_id, pr.name as product_name, pr.billing_type, e.monthly_fee, e.hours_per_month
    from enrolments e
      join students s on s.id=e.student_id
      join parents p on p.id=s.parent_id
      join products pr on pr.id=e.product_id
    where e.active and s.status='active' and p.active and e.monthly_fee > 0
      and e.start_date <= $2 and (e.end_date is null or e.end_date >= $1)
    order by lower(p.name), p.id, lower(s.name), pr.name`, [from, to])).rows;
  const billed = new Set((await c.query(
    `select parent_id from invoices where period_month=$1 and status<>'void' and source='auto'`, [from])).rows.map((r) => r.parent_id));
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.parent_id)) {
      map.set(r.parent_id, { parent_id: r.parent_id, parent_name: r.parent_name, items: [], total: 0, already_billed: billed.has(r.parent_id) });
    }
    const g = map.get(r.parent_id);
    const hourly = r.billing_type === 'hourly';
    let hours = null;
    if (hourly) {
      const typed = hoursByEnrolment[r.enrolment_id];
      hours = typed !== undefined && typed !== '' && typed !== null ? num(typed) : num(r.hours_per_month);
      if (!(hours >= 0 && hours <= 744)) throw bad('Hours must be between 0 and 744');
    }
    const qty = hourly ? hours : 1;
    g.items.push({
      enrolment_id: r.enrolment_id, billing_type: r.billing_type, hours,
      product_id: r.product_id, student_id: r.student_id, qty, unit_price: r.monthly_fee,
      description: `${r.product_name} - ${r.student_name} (${label})` + (hourly ? ` - ${hours} hr${hours === 1 ? '' : 's'} @ ${r.monthly_fee.toFixed(2)}/hr` : ''),
    });
    g.total = round2(g.total + qty * r.monthly_fee);
  }
  return [...map.values()];
}

app.get('/api/invoices/monthly-preview', ah(async (req, res) => {
  const ym = isMonth(req.query.month) ? req.query.month : currentMonth();
  res.json({ month: ym, parents: await monthlyCandidates(db.pool, ym) });
}));

app.post('/api/invoices/generate-monthly', ah(async (req, res) => {
  const ym = req.body.month;
  if (!isMonth(ym)) throw bad('Choose a valid month');
  const only = Array.isArray(req.body.parent_ids) ? new Set(req.body.parent_ids.map(Number)) : null;
  const result = await tx(async (c) => {
    const s = (await c.query('select payment_terms_days, default_due_day from settings where id=1')).rows[0];
    const { from } = monthRange(ym);
    const issue = isDate(req.body.issue_date) ? req.body.issue_date : today();
    let due = isDate(req.body.due_date) ? req.body.due_date : `${ym}-${String(Math.min(s.default_due_day, 28)).padStart(2, '0')}`;
    if (due < issue) due = addDays(issue, s.payment_terms_days);
    const hoursIn = req.body.hours && typeof req.body.hours === 'object' && !Array.isArray(req.body.hours) ? req.body.hours : {};
    const cands = await monthlyCandidates(c, ym, hoursIn);
    // hourly subjects with 0 hours are simply left off; a parent with nothing left to bill is skipped
    cands.forEach((g) => { g.items = g.items.filter((it) => it.qty > 0); });
    const todo = cands.filter((g) => !(g.already_billed || (only && !only.has(g.parent_id))) && g.items.length);
    const skipped = cands.length - todo.length;
    const created = [];
    if (todo.length) {
      // numbers for all invoices in one go (same format as next_doc_no: PREFIX-YYYY-00001)
      const nn = (await c.query(
        `update settings set next_invoice_no = next_invoice_no + $1 where id=1
         returning invoice_prefix as prefix, next_invoice_no - $1 as first`, [todo.length])).rows[0];
      const numbers = todo.map((g, i) => `${nn.prefix}-${issue.slice(0, 4)}-${String(nn.first + i).padStart(5, '0')}`);
      const lines = todo.map((g) => normItems(g.items));
      const ins = await c.query(
        `insert into invoices(number,parent_id,issue_date,due_date,period_month,source,discount,ref_commission,notes,created_by)
         select t.n, t.p, $3::date, $4::date, $5::date, 'auto', 0, 0, ''::text, $6::bigint from unnest($1::text[], $2::bigint[]) as t(n, p)
         returning id, parent_id`, [numbers, todo.map((g) => g.parent_id), issue, due, from, req.user.id]);
      const idOf = new Map(ins.rows.map((r) => [r.parent_id, r.id]));
      const rows = [];
      todo.forEach((g, i) => lines[i].forEach((it) => rows.push({ ...it, invoice_id: idOf.get(g.parent_id) })));
      await insertItemsBulk(c, rows);
      await c.query('select recalc_invoice(x) from unnest($1::bigint[]) as x', [ins.rows.map((r) => r.id)]);
      todo.forEach((g) => created.push({ id: idOf.get(g.parent_id), parent_name: g.parent_name, total: round2(g.items.reduce((t, it) => t + it.qty * it.unit_price, 0)) }));
    }
    return { created, skipped };
  });
  res.json(result);
}));

app.get('/api/invoices/:id', ah(async (req, res) => {
  const inv = await getInvoice(pid(req.params.id));
  if (!inv) throw notFound('Invoice not found');
  res.json(inv);
}));

app.post('/api/invoices', ah(async (req, res) => {
  const id = await tx((c) => createInvoice(c, req.body, req.user.id));
  res.status(201).json(await getInvoice(id));
}));

app.put('/api/invoices/:id', ah(async (req, res) => {
  const id = pid(req.params.id);
  await tx(async (c) => {
    const cur = (await c.query('select * from invoices where id=$1 for update', [id])).rows[0];
    if (!cur) throw notFound('Invoice not found');
    if (cur.status === 'void') throw bad('A void invoice cannot be edited');
    const issue = isDate(req.body.issue_date) ? req.body.issue_date : cur.issue_date;
    const due = isDate(req.body.due_date) ? req.body.due_date : cur.due_date;
    if (due < issue) throw bad('Due date cannot be before the issue date');
    let period = cur.period_month ? String(cur.period_month).slice(0, 10) : null;
    if (req.body.period_month !== undefined) {
      const curMonth = period ? period.slice(0, 7) : null;
      const trimmed = typeof req.body.period_month === 'string' ? req.body.period_month.trim() : req.body.period_month;
      let nextMonth;
      if (trimmed === null || trimmed === '') nextMonth = null;
      else if (typeof trimmed === 'string' && (isMonth(trimmed) || isDate(trimmed))) nextMonth = trimmed.slice(0, 7);
      else throw bad('Choose a valid billing month');
      if (nextMonth !== curMonth) {
        if (req.user.role !== 'admin') throw new HttpError(403, 'Only admins can change the billing month');
        period = nextMonth ? nextMonth + '-01' : null;
      }
    }
    const items = normItems(req.body.items);
    const discount = round2(Math.max(num(req.body.discount), 0));
    const ref_commission = round2(Math.max(num(req.body.ref_commission), 0));
    if (round2(discount + ref_commission) > round2(items.reduce((t, it) => t + it.amount, 0))) throw bad('Total discount and ref commission cannot be more than the invoice subtotal');
    await c.query('update invoices set issue_date=$1,due_date=$2,period_month=$3,discount=$4,ref_commission=$5,notes=$6 where id=$7',
      [issue, due, period, discount, ref_commission, str(req.body.notes), id]);
    await c.query('delete from invoice_items where invoice_id=$1', [id]);
    await insertItems(c, id, items);
    await c.query('select recalc_invoice($1)', [id]);
    const after = (await c.query('select balance from invoices where id=$1', [id])).rows[0];
    if (after.balance < 0) throw bad('New total is lower than the amount already paid. Void or adjust the payment first.');
  });
  res.json(await getInvoice(id));
}));

app.post('/api/invoices/:id/void', ah(async (req, res) => {
  const id = pid(req.params.id);
  await tx(async (c) => {
    const cur = (await c.query('select * from invoices where id=$1 for update', [id])).rows[0];
    if (!cur) throw notFound('Invoice not found');
    if (cur.status === 'void') throw bad('Invoice is already void');
    const paid = (await c.query(`select count(*) n from payment_allocations a join payments p on p.id=a.payment_id
      where a.invoice_id=$1 and p.status='valid'`, [id])).rows[0].n;
    if (paid) throw bad('This invoice has payments. Void those payments first.');
    await c.query(`update invoices set status='void', balance=0, updated_at=now() where id=$1`, [id]);
  });
  res.json(await getInvoice(id));
}));

// Permanently delete a VOID invoice (admin only). Its items go with it; allocations left over from voided payments are cleared.
app.delete('/api/invoices/:id', adminOnly, ah(async (req, res) => {
  const id = pid(req.params.id);
  let number = '';
  await tx(async (c) => {
    const cur = (await c.query('select * from invoices where id=$1 for update', [id])).rows[0];
    if (!cur) throw notFound('Invoice not found');
    if (cur.status !== 'void') throw bad('Only a void invoice can be deleted. Void it first.');
    const live = (await c.query(`select count(*)::int n from payment_allocations a join payments p on p.id=a.payment_id
      where a.invoice_id=$1 and p.status='valid'`, [id])).rows[0].n;
    if (live) throw bad('This invoice still has payments. Void those payments first.');
    number = cur.number;
    await c.query('delete from payment_allocations where invoice_id=$1', [id]);
    await c.query('delete from invoices where id=$1', [id]);
  });
  await audit({ user_id: req.user.id, user_email: req.user.email, action: 'DELETE INVOICE', path: '/api/invoices/' + id, status: 200, ip: req.ip, detail: 'Deleted void invoice ' + number });
  res.json({ ok: true });
}));

// ------------------------------------------------------------------ payments
// Validate and insert allocations for a payment. `available` = money still unallocated on the payment.
async function allocate(c, paymentId, parentId, allocs, available) {
  const merged = new Map();
  for (const a of allocs) {
    const inv = Number(a.invoice_id); const amt = round2(num(a.amount));
    if (!inv) throw bad('Invalid invoice in allocation');
    if (!(amt > 0)) continue;
    merged.set(inv, round2((merged.get(inv) || 0) + amt));
  }
  let total = 0;
  for (const [invId, amt] of merged) {
    const inv = (await c.query('select id,number,parent_id,status,balance from invoices where id=$1 for update', [invId])).rows[0];
    if (!inv) throw bad('Invoice not found');
    if (inv.parent_id !== parentId) throw bad(`Invoice ${inv.number} belongs to a different parent`);
    if (inv.status === 'void') throw bad(`Invoice ${inv.number} is void`);
    if (amt > inv.balance + 0.005) throw bad(`Amount for ${inv.number} is more than its balance (${inv.balance.toFixed(2)})`);
    total = round2(total + amt);
  }
  if (total > available + 0.005) throw bad('Allocated amount is more than the payment amount');
  for (const [invId, amt] of merged) {
    await c.query('insert into payment_allocations(payment_id,invoice_id,amount) values($1,$2,$3)', [paymentId, invId, amt]);
    await c.query('select recalc_invoice($1)', [invId]);
  }
  return total;
}

async function autoAllocations(c, parentId, amount) {
  const open = (await c.query(`select id,balance from invoices where parent_id=$1 and status in ('unpaid','partial') and balance>0
    order by due_date, id for update`, [parentId])).rows;
  let left = amount; const out = [];
  for (const i of open) {
    if (left <= 0) break;
    const take = round2(Math.min(i.balance, left));
    out.push({ invoice_id: i.id, amount: take });
    left = round2(left - take);
  }
  return out;
}

async function getPayment(id) {
  const pay = (await query(`select pay.*, p.name as parent_name, p.phone as parent_phone, p.address as parent_address, p.code as parent_code
    from payments pay join parents p on p.id=pay.parent_id where pay.id=$1`, [id])).rows[0];
  if (!pay) return null;
  pay.allocations = (await query(`select a.id, a.amount, i.id as invoice_id, i.number, i.period_month, i.total, i.balance
    from payment_allocations a join invoices i on i.id=a.invoice_id where a.payment_id=$1 order by i.due_date, i.id`, [id])).rows;
  pay.allocated = round2(pay.allocations.reduce((s, a) => s + a.amount, 0));
  pay.unallocated = round2(pay.amount - pay.allocated);
  return pay;
}

app.get('/api/payments', ah(async (req, res) => {
  const q = new Q();
  if (req.query.q) q.add('(pay.receipt_no ilike ? or p.name ilike ? or pay.reference ilike ?)', `%${req.query.q}%`);
  if (req.query.parent_id) q.add('pay.parent_id = ?', pid(req.query.parent_id));
  if (req.query.method) q.add('pay.method = ?', req.query.method);
  if (req.query.status) q.add('pay.status = ?', req.query.status);
  if (isDate(req.query.from)) q.add('pay.payment_date >= ?', req.query.from);
  if (isDate(req.query.to)) q.add('pay.payment_date <= ?', req.query.to);
  const { rows } = await query(`
    select pay.*, p.name as parent_name,
      coalesce((select sum(a.amount) from payment_allocations a where a.payment_id=pay.id),0) as allocated,
      (select string_agg(i.number, ', ' order by i.number) from payment_allocations a join invoices i on i.id=a.invoice_id where a.payment_id=pay.id) as invoices
    from payments pay join parents p on p.id=pay.parent_id ${q.where}
    order by pay.payment_date desc, pay.id desc limit 1000`, q.params);
  res.json(rows);
}));

app.get('/api/payments/:id', ah(async (req, res) => {
  const pay = await getPayment(pid(req.params.id));
  if (!pay) throw notFound('Payment not found');
  res.json(pay);
}));

app.post('/api/payments', ah(async (req, res) => {
  const b = req.body;
  const parent_id = Number(b.parent_id);
  if (!parent_id) throw bad('Please choose a parent');
  const amount = round2(num(b.amount));
  if (!(amount > 0 && amount <= 10000000)) throw bad('Amount must be more than 0 and at most 10,000,000');
  const method = METHODS.includes(b.method) ? b.method : 'cash';
  const date = isDate(b.payment_date) ? b.payment_date : today();
  const id = await tx(async (c) => {
    const r = await c.query(
      `insert into payments(receipt_no,parent_id,payment_date,method,reference,amount,notes,created_by)
       select next_doc_no('receipt',$2::date),p.id,$2::date,$3::text,$4::text,$5::numeric,$6::text,$7::bigint from parents p where p.id=$1 returning id`,
      [parent_id, date, method, str(b.reference), amount, str(b.notes), req.user.id]);
    if (!r.rows[0]) throw bad('Parent not found');
    const pid = r.rows[0].id;
    const allocs = b.auto_allocate ? await autoAllocations(c, parent_id, amount) : (Array.isArray(b.allocations) ? b.allocations : []);
    if (allocs.length) await allocate(c, pid, parent_id, allocs, amount);
    return pid;
  });
  res.status(201).json(await getPayment(id));
}));

// Apply leftover (advance) money of an existing payment to invoices
app.post('/api/payments/:id/allocate', ah(async (req, res) => {
  const id = pid(req.params.id);
  await tx(async (c) => {
    const pay = (await c.query('select * from payments where id=$1 for update', [id])).rows[0];
    if (!pay) throw notFound('Payment not found');
    if (pay.status === 'void') throw bad('This payment is void');
    const used = (await c.query('select coalesce(sum(amount),0) s from payment_allocations where payment_id=$1', [id])).rows[0].s;
    const left = round2(pay.amount - used);
    if (left <= 0) throw bad('This payment is fully allocated');
    const allocs = req.body.auto_allocate ? await autoAllocations(c, pay.parent_id, left) : (req.body.allocations || []);
    if (!allocs.length) throw bad('No open invoices to allocate to');
    await allocate(c, id, pay.parent_id, allocs, left);
  });
  res.json(await getPayment(id));
}));

app.post('/api/payments/:id/void', ah(async (req, res) => {
  const id = pid(req.params.id);
  await tx(async (c) => {
    const pay = (await c.query('select * from payments where id=$1 for update', [id])).rows[0];
    if (!pay) throw notFound('Payment not found');
    if (pay.status === 'void') throw bad('Payment is already void');
    await c.query(`update payments set status='void' where id=$1`, [id]);
    const invs = (await c.query('select distinct invoice_id from payment_allocations where payment_id=$1', [id])).rows;
    for (const r of invs) await c.query('select recalc_invoice($1)', [r.invoice_id]);
  });
  res.json(await getPayment(id));
}));

// ------------------------------------------------------------------ reports
const range = (req) => {
  const t = today();
  const from = isDate(req.query.from) ? req.query.from : monthRange(t.slice(0, 7)).from;
  const to = isDate(req.query.to) ? req.query.to : t;
  if (from > to) throw bad('"From" date is after "To" date');
  return { from, to };
};

app.get('/api/reports/dashboard', ah(async (req, res) => {
  const t = today();
  const ym = t.slice(0, 7);
  const { from, to } = monthRange(ym);
  const start12 = addMonths(ym, -11) + '-01';

  const [kpi, series, recent, overdue, unbilled] = await Promise.all([
    query(`select
      (select coalesce(sum(total),0) from invoices where status<>'void' and issue_date between $1 and $2) as month_billed,
      (select coalesce(sum(amount),0) from payments where status='valid' and payment_date between $1 and $2) as month_collected,
      (select coalesce(sum(balance),0) from invoices where status in ('unpaid','partial')) as total_outstanding,
      (select coalesce(sum(balance),0) from invoices where status in ('unpaid','partial') and due_date < $3::date) as overdue_amount,
      (select count(*) from invoices where status in ('unpaid','partial') and due_date < $3::date) as overdue_count,
      (select count(*) from invoices where status in ('unpaid','partial')) as open_count,
      (select count(*) from students where status='active') as active_students,
      (select count(*) from parents where active) as active_parents,
      (select coalesce(sum(pay.amount - coalesce((select sum(a.amount) from payment_allocations a where a.payment_id=pay.id),0)),0)
         from payments pay where pay.status='valid') as unallocated_credit`, [from, to, t]),
    query(`select to_char(m,'YYYY-MM') as month,
      coalesce((select sum(total) from invoices where status<>'void' and date_trunc('month', issue_date)=m),0) as billed,
      coalesce((select sum(amount) from payments where status='valid' and date_trunc('month', payment_date)=m),0) as collected
      from generate_series($1::date, $2::date, interval '1 month') m order by m`, [start12, from]),
    query(`select pay.id, pay.receipt_no, pay.payment_date, pay.amount, pay.method, p.name as parent_name
      from payments pay join parents p on p.id=pay.parent_id where pay.status='valid' order by pay.payment_date desc, pay.id desc limit 8`),
    query(`select i.id, i.number, i.due_date, i.balance, p.name as parent_name, ($1::date - i.due_date) as days_overdue
      from invoices i join parents p on p.id=i.parent_id where i.status in ('unpaid','partial') and i.due_date < $1::date
      order by i.due_date, i.id limit 8`, [t]),
    monthlyCandidates(db.pool, ym),
  ]);
  const k = kpi.rows[0];
  res.json({
    today: t, month: ym, ...k,
    unbilled_parents: unbilled.filter((g) => !g.already_billed).length,
    series: series.rows, recent_payments: recent.rows, overdue_invoices: overdue.rows,
  });
}));

app.get('/api/reports/sales', ah(async (req, res) => {
  const { from, to } = range(req);
  const group = req.query.group === 'day' ? 'day' : 'month';
  const trunc = group === 'day' ? 'YYYY-MM-DD' : 'YYYY-MM';
  const [b, c] = await Promise.all([
    query(`select to_char(issue_date,'${trunc}') as k, count(*) as invoices, coalesce(sum(total),0) as billed
      from invoices where status<>'void' and issue_date between $1 and $2 group by 1`, [from, to]),
    query(`select to_char(payment_date,'${trunc}') as k, count(*) as payments, coalesce(sum(amount),0) as collected
      from payments where status='valid' and payment_date between $1 and $2 group by 1`, [from, to]),
  ]);
  const m = new Map();
  for (const r of b.rows) m.set(r.k, { period: r.k, invoices: r.invoices, billed: r.billed, payments: 0, collected: 0 });
  for (const r of c.rows) {
    const e = m.get(r.k) || { period: r.k, invoices: 0, billed: 0, payments: 0, collected: 0 };
    e.payments = r.payments; e.collected = r.collected; m.set(r.k, e);
  }
  const rows = [...m.values()].sort((a, z) => a.period.localeCompare(z.period));
  res.json({ from, to, group, rows });
}));

app.get('/api/reports/collections', ah(async (req, res) => {
  const { from, to } = range(req);
  const rows = (await query(`select pay.id, pay.receipt_no, pay.payment_date, pay.method, pay.reference, pay.amount, p.name as parent_name,
      (select string_agg(i.number, ', ' order by i.number) from payment_allocations a join invoices i on i.id=a.invoice_id where a.payment_id=pay.id) as invoices
    from payments pay join parents p on p.id=pay.parent_id
    where pay.status='valid' and pay.payment_date between $1 and $2 order by pay.payment_date, pay.id`, [from, to])).rows;
  const by = new Map();
  for (const r of rows) by.set(r.method, round2((by.get(r.method) || 0) + r.amount));
  res.json({ from, to, rows, by_method: [...by].map(([method, amount]) => ({ method, amount })), total: round2(rows.reduce((s, r) => s + r.amount, 0)) });
}));

app.get('/api/reports/outstanding', ah(async (req, res) => {
  const asOf = isDate(req.query.as_of) ? req.query.as_of : today();
  const rows = (await query(`
    select p.id as parent_id, p.name as parent_name, p.phone,
      count(*) as invoices, sum(i.balance) as total,
      coalesce(sum(i.balance) filter (where i.due_date >= $1::date),0) as current,
      coalesce(sum(i.balance) filter (where $1::date - i.due_date between 1 and 30),0) as d1_30,
      coalesce(sum(i.balance) filter (where $1::date - i.due_date between 31 and 60),0) as d31_60,
      coalesce(sum(i.balance) filter (where $1::date - i.due_date between 61 and 90),0) as d61_90,
      coalesce(sum(i.balance) filter (where $1::date - i.due_date > 90),0) as d90_plus
    from invoices i join parents p on p.id=i.parent_id
    where i.status in ('unpaid','partial') and i.balance>0 and i.issue_date <= $1::date
    group by p.id order by sum(i.balance) desc`, [asOf])).rows;
  const sum = (k) => round2(rows.reduce((s, r) => s + r[k], 0));
  res.json({ as_of: asOf, rows, totals: { total: sum('total'), current: sum('current'), d1_30: sum('d1_30'), d31_60: sum('d31_60'), d61_90: sum('d61_90'), d90_plus: sum('d90_plus') } });
}));

app.get('/api/reports/by-product', ah(async (req, res) => {
  const { from, to } = range(req);
  const rows = (await query(`
    select coalesce(pr.name, ii.description) as product, coalesce(pr.category,'other') as category,
      sum(ii.qty) as qty, sum(ii.amount) as revenue, count(distinct i.parent_id) as parents
    from invoice_items ii join invoices i on i.id=ii.invoice_id left join products pr on pr.id=ii.product_id
    where i.status<>'void' and i.issue_date between $1 and $2 group by 1,2 order by revenue desc`, [from, to])).rows;
  res.json({ from, to, rows, total: round2(rows.reduce((s, r) => s + r.revenue, 0)) });
}));

app.get('/api/reports/monthly-status', ah(async (req, res) => {
  const ym = isMonth(req.query.month) ? req.query.month : currentMonth();
  const { from } = monthRange(ym);
  const rows = (await query(`
    select p.id as parent_id, p.name as parent_name, p.phone,
      (select string_agg(s.name, ', ' order by s.name) from students s where s.parent_id=p.id and s.status='active') as students,
      i.numbers, coalesce(i.total,0) as total, coalesce(i.paid,0) as paid, coalesce(i.balance,0) as balance, i.cnt
    from parents p
    left join (select parent_id, string_agg(number, ', ' order by number) as numbers, count(*) as cnt,
                 sum(total) as total, sum(amount_paid) as paid, sum(balance) as balance
               from invoices where period_month=$1 and status<>'void' group by parent_id) i on i.parent_id=p.id
    where p.active and (i.cnt is not null or exists (select 1 from students s where s.parent_id=p.id and s.status='active'))
    order by lower(p.name)`, [from])).rows;
  for (const r of rows) {
    r.status = !r.cnt ? 'not_billed' : r.balance <= 0 ? 'paid' : r.paid > 0 ? 'partial' : 'unpaid';
  }
  const count = (s) => rows.filter((r) => r.status === s).length;
  res.json({
    month: ym, rows,
    summary: {
      paid: count('paid'), partial: count('partial'), unpaid: count('unpaid'), not_billed: count('not_billed'),
      billed: round2(rows.reduce((s, r) => s + r.total, 0)), collected: round2(rows.reduce((s, r) => s + r.paid, 0)),
      outstanding: round2(rows.reduce((s, r) => s + r.balance, 0)),
    },
  });
}));

app.get('/api/reports/statement', ah(async (req, res) => {
  const parentId = pid(req.query.parent_id);
  if (!parentId) throw bad('Choose a parent');
  const { from, to } = range(req);
  const [pq, oq, iq, yq] = await Promise.all([
    query('select * from parents where id=$1', [parentId]),
    query(`select
    (select coalesce(sum(total),0) from invoices where parent_id=$1 and status<>'void' and issue_date < $2) -
    (select coalesce(sum(amount),0) from payments where parent_id=$1 and status='valid' and payment_date < $2) as opening`, [parentId, from]),
    query(`select issue_date as date, 'Invoice' as type, number as ref, coalesce(to_char(period_month,'Mon YYYY'),'') as description, total as debit, 0 as credit, id
    from invoices where parent_id=$1 and status<>'void' and issue_date between $2 and $3`, [parentId, from, to]),
    query(`select payment_date as date, 'Payment' as type, receipt_no as ref, method as description, 0 as debit, amount as credit, id
    from payments where parent_id=$1 and status='valid' and payment_date between $2 and $3`, [parentId, from, to]),
  ]);
  const parent = pq.rows[0];
  if (!parent) throw notFound('Parent not found');
  const open = oq.rows[0].opening;
  const inv = iq.rows, pay = yq.rows;
  const rows = [...inv, ...pay].sort((a, b) => a.date.localeCompare(b.date) || (a.type === 'Invoice' ? -1 : 1));
  let bal = open;
  for (const r of rows) { bal = round2(bal + r.debit - r.credit); r.balance = bal; }
  res.json({ parent, from, to, opening: open, rows, closing: bal });
}));

app.get('/api/reports/enrolments', ah(async (req, res) => {
  const rows = (await query(`
    select pr.id as product_id, pr.name as product, pr.category, count(distinct e.student_id) as students, coalesce(sum(case when pr.billing_type='hourly' then e.monthly_fee*coalesce(e.hours_per_month,0) else e.monthly_fee end),0) as monthly_revenue
    from products pr join enrolments e on e.product_id=pr.id and e.active
    join students s on s.id=e.student_id and s.status='active'
    where pr.recurring group by pr.id order by students desc, pr.name`)).rows;
  res.json({ rows, total_students: rows.reduce((s, r) => s + r.students, 0), total_monthly: round2(rows.reduce((s, r) => s + r.monthly_revenue, 0)) });
}));

// ------------------------------------------------------------------ activity log (admin)
app.get('/api/audit', adminOnly, ah(async (req, res) => {
  const lim = Math.min(Math.max(parseInt(req.query.limit, 10) || 200, 1), 1000);
  const { rows } = await query('select id,at,user_email,action,path,status,ip,detail from audit_log order by id desc limit $1', [lim]);
  res.json(rows);
}));

// ------------------------------------------------------------------ static + errors
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
// Scripts/styles are requested as /js/x.js?v=<hash of the files>, so they can be cached for a year and
// still update the moment you deploy a new version. index.html itself is always re-checked.
const PUBLIC = path.join(__dirname, 'public');
const ASSET_V = (() => {
  const h = crypto.createHash('sha1');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else { const st = fs.statSync(p); h.update(p + st.size + st.mtimeMs); }
  });
  try { walk(PUBLIC); } catch (e) { /* ignore */ }
  return h.digest('hex').slice(0, 8);
})();
let INDEX_HTML = '';
try {
  INDEX_HTML = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8')
    .replace(/((?:src|href)=")(\/(?:js|css)\/[^"?]+)"/g, `$1$2?v=${ASSET_V}"`);
} catch (e) { /* ignore */ }
const sendIndex = (req, res) => { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'no-cache'); res.send(INDEX_HTML); };
app.get('/', sendIndex);
app.get('/index.html', sendIndex);
const YEAR = 365 * 24 * 3600 * 1000;
app.use('/js', express.static(path.join(PUBLIC, 'js'), { maxAge: YEAR, immutable: true }));
app.use('/css', express.static(path.join(PUBLIC, 'css'), { maxAge: YEAR, immutable: true }));
app.use(express.static(PUBLIC, { extensions: ['html'], maxAge: 24 * 3600 * 1000 }));

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.status && err.status >= 400 && err.status < 500 && err.message) return res.status(err.status).json({ error: err.message }); // setup page errors
  if (err.code === 'NOT_CONFIGURED') return res.status(503).json({ error: 'The system has not been set up yet.', setup_required: true });
  if (err.code === '23505') return res.status(409).json({ error: 'That record already exists (duplicate code, email or monthly invoice).' });
  if (err.code === '23503') return res.status(409).json({ error: 'This record is linked to other data and cannot be changed this way.' });
  if (err.code === '22P02' || err.code === '22007' || err.code === '22003') return res.status(400).json({ error: 'Invalid value in the form.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request body' });
  console.error(err);
  res.status(500).json({ error: 'Server error. Please try again.' });
});

// ------------------------------------------------------------------ boot
const PORT = process.env.PORT || 3000;
if (require.main === module) {
  setup.init()
    .then(() => (setup.state.needsSetup ? null : query(AUDIT_SQL)))
    .catch((e) => console.error('Startup check failed:', e.message))
    .finally(() => app.listen(PORT, '0.0.0.0', () => console.log(`Trifecta Invoice System running on port ${PORT}`)));
}
module.exports = app;
