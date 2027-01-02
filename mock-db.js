// In-memory mock database used when DATABASE_URL is not configured in AI Studio.
// Provides the same query/tx interface as pg.Pool for all routes in server.js & setup.js.
// Data resets when the container restarts. Connect Cloud SQL / DATABASE_URL for persistence.
const bcrypt = require('bcryptjs');

const TZ = 'Asia/Kuala_Lumpur';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const daysBetween = (a, b) => Math.round((new Date(a + 'T00:00:00Z') - new Date(b + 'T00:00:00Z')) / 86400000);
const likeMatch = (val, pattern) => {
  const s = String(val ?? '').toLowerCase();
  const p = String(pattern ?? '').replace(/^%|%$/g, '').toLowerCase();
  return s.includes(p);
};
const duplicateError = (msg = 'Duplicate record') => Object.assign(new Error(msg), { code: '23505' });

function clone(obj) {
  return obj == null ? obj : JSON.parse(JSON.stringify(obj));
}

function createMockDb() {
  const now = new Date().toISOString();
  const t = today();

  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@trifecta.local').toLowerCase();
  const adminName = process.env.ADMIN_NAME || 'Administrator';
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin1234';

  const users = [
    {
      id: 1,
      email: adminEmail,
      name: adminName,
      password_hash: bcrypt.hashSync(adminPassword, 10),
      role: 'admin',
      active: true,
      created_at: now,
    },
  ];
  if (adminEmail !== 'admin@trifecta.local') {
    users.push({
      id: 2,
      email: 'admin@trifecta.local',
      name: 'Demo Admin',
      password_hash: bcrypt.hashSync('admin1234', 10),
      role: 'admin',
      active: true,
      created_at: now,
    });
  }

  const seq = {
    users: users.length,
    parents: 2,
    students: 3,
    products: 15,
    enrolments: 7,
    invoices: 0,
    invoice_items: 0,
    payments: 0,
    payment_allocations: 0,
    audit_log: 0,
  };

  const db = {
    settings: {
      id: 1,
      company_name: 'Trifecta Academy',
      reg_no: '',
      address: 'Your centre address here',
      phone: '',
      email: '',
      website: '',
      bank_name: 'Maybank',
      bank_account_no: '0000 0000 0000',
      bank_account_name: 'Trifecta Academy',
      invoice_prefix: 'INV',
      receipt_prefix: 'RCP',
      next_invoice_no: 1,
      next_receipt_no: 1,
      payment_terms_days: 7,
      default_due_day: 7,
      currency: 'RM',
      invoice_footer: 'Thank you. Fees are payable on or before the due date. This is a computer generated document.',
      print_size: 'A5',
      payment_qr: '',
      updated_at: now,
    },
    users,
    // Seeded from supabase/sample-data.sql
    parents: [
      { id: 1, code: 'P0001', name: 'Encik Ahmad bin Ismail', phone: '012-3456789', email: 'ahmad@example.com', address: 'Melaka', ic_no: '', notes: '', active: true, created_at: now, updated_at: now },
      { id: 2, code: 'P0002', name: 'Puan Tan Mei Ling', phone: '016-7890123', email: 'meiling@example.com', address: 'Melaka', ic_no: '', notes: '', active: true, created_at: now, updated_at: now },
    ],
    students: [
      { id: 1, parent_id: 1, name: 'Aisyah binti Ahmad', school: 'SK Contoh', level: 'Standard 5', ic_no: '', join_date: t, status: 'active', notes: '', created_at: now, updated_at: now },
      { id: 2, parent_id: 1, name: 'Hakim bin Ahmad', school: 'SMK Contoh', level: 'Form 4', ic_no: '', join_date: t, status: 'active', notes: '', created_at: now, updated_at: now },
      { id: 3, parent_id: 2, name: 'Tan Jia Wen', school: 'SMK Contoh', level: 'Form 5', ic_no: '', join_date: t, status: 'active', notes: '', created_at: now, updated_at: now },
    ],
    // Seeded from supabase/schema.sql
    products: [
      { id: 1, code: 'REG', name: 'Registration Fee', category: 'registration', recurring: false, billing_type: 'monthly', price: 50.00, description: 'One-time registration fee', active: true, created_at: now, updated_at: now },
      { id: 2, code: 'MOD', name: 'Module / Workbook Fee', category: 'material', recurring: false, billing_type: 'monthly', price: 40.00, description: 'Learning materials', active: true, created_at: now, updated_at: now },
      { id: 3, code: 'EXM', name: 'Mock Exam Fee', category: 'exam', recurring: false, billing_type: 'monthly', price: 30.00, description: 'Mock exam papers and marking', active: true, created_at: now, updated_at: now },
      { id: 4, code: 'MTH-P', name: 'Mathematics (Primary)', category: 'subject', recurring: true, billing_type: 'monthly', price: 80.00, description: 'Monthly tuition - 4 lessons', active: true, created_at: now, updated_at: now },
      { id: 5, code: 'ENG-P', name: 'English (Primary)', category: 'subject', recurring: true, billing_type: 'monthly', price: 80.00, description: 'Monthly tuition - 4 lessons', active: true, created_at: now, updated_at: now },
      { id: 6, code: 'BM-P', name: 'Bahasa Melayu (Primary)', category: 'subject', recurring: true, billing_type: 'monthly', price: 80.00, description: 'Monthly tuition - 4 lessons', active: true, created_at: now, updated_at: now },
      { id: 7, code: 'SCI-P', name: 'Science (Primary)', category: 'subject', recurring: true, billing_type: 'monthly', price: 80.00, description: 'Monthly tuition - 4 lessons', active: true, created_at: now, updated_at: now },
      { id: 8, code: 'MTH-S', name: 'Mathematics (Secondary)', category: 'subject', recurring: true, billing_type: 'monthly', price: 120.00, description: 'Monthly tuition - 4 lessons', active: true, created_at: now, updated_at: now },
      { id: 9, code: 'ADM-S', name: 'Additional Mathematics (SPM)', category: 'subject', recurring: true, billing_type: 'monthly', price: 140.00, description: 'Monthly tuition - 4 lessons', active: true, created_at: now, updated_at: now },
      { id: 10, code: 'ENG-S', name: 'English (Secondary)', category: 'subject', recurring: true, billing_type: 'monthly', price: 120.00, description: 'Monthly tuition - 4 lessons', active: true, created_at: now, updated_at: now },
      { id: 11, code: 'BM-S', name: 'Bahasa Melayu (Secondary)', category: 'subject', recurring: true, billing_type: 'monthly', price: 120.00, description: 'Monthly tuition - 4 lessons', active: true, created_at: now, updated_at: now },
      { id: 12, code: 'SCI-S', name: 'Science (Secondary)', category: 'subject', recurring: true, billing_type: 'monthly', price: 120.00, description: 'Monthly tuition - 4 lessons', active: true, created_at: now, updated_at: now },
      { id: 13, code: 'PHY', name: 'Physics (SPM)', category: 'subject', recurring: true, billing_type: 'monthly', price: 130.00, description: 'Monthly tuition - 4 lessons', active: true, created_at: now, updated_at: now },
      { id: 14, code: 'CHM', name: 'Chemistry (SPM)', category: 'subject', recurring: true, billing_type: 'monthly', price: 130.00, description: 'Monthly tuition - 4 lessons', active: true, created_at: now, updated_at: now },
      { id: 15, code: 'BIO', name: 'Biology (SPM)', category: 'subject', recurring: true, billing_type: 'monthly', price: 130.00, description: 'Monthly tuition - 4 lessons', active: true, created_at: now, updated_at: now },
    ],
    enrolments: [
      { id: 1, student_id: 1, product_id: 4, monthly_fee: 80.00, hours_per_month: null, class_day: 'Sat 10:00-12:00', start_date: t.slice(0, 7) + '-01', end_date: null, active: true, created_at: now },
      { id: 2, student_id: 1, product_id: 5, monthly_fee: 80.00, hours_per_month: null, class_day: 'Sat 10:00-12:00', start_date: t.slice(0, 7) + '-01', end_date: null, active: true, created_at: now },
      { id: 3, student_id: 2, product_id: 9, monthly_fee: 140.00, hours_per_month: null, class_day: 'Sun 10:00-12:00', start_date: t.slice(0, 7) + '-01', end_date: null, active: true, created_at: now },
      { id: 4, student_id: 2, product_id: 13, monthly_fee: 130.00, hours_per_month: null, class_day: 'Sun 10:00-12:00', start_date: t.slice(0, 7) + '-01', end_date: null, active: true, created_at: now },
      { id: 5, student_id: 3, product_id: 9, monthly_fee: 140.00, hours_per_month: null, class_day: 'Sun 14:00-16:00', start_date: t.slice(0, 7) + '-01', end_date: null, active: true, created_at: now },
      { id: 6, student_id: 3, product_id: 14, monthly_fee: 130.00, hours_per_month: null, class_day: 'Sun 14:00-16:00', start_date: t.slice(0, 7) + '-01', end_date: null, active: true, created_at: now },
      { id: 7, student_id: 3, product_id: 15, monthly_fee: 130.00, hours_per_month: null, class_day: 'Sun 14:00-16:00', start_date: t.slice(0, 7) + '-01', end_date: null, active: true, created_at: now },
    ],
    invoices: [],
    invoice_items: [],
    payments: [],
    payment_allocations: [],
    audit_log: [],
  };

  function nextDocNo(kind, dateStr) {
    const year = String(dateStr || today()).slice(0, 4);
    if (kind === 'invoice') {
      const n = db.settings.next_invoice_no++;
      return `${db.settings.invoice_prefix}-${year}-${String(n).padStart(5, '0')}`;
    }
    const n = db.settings.next_receipt_no++;
    return `${db.settings.receipt_prefix}-${year}-${String(n).padStart(5, '0')}`;
  }

  function recalcInvoice(id) {
    const inv = db.invoices.find((i) => i.id === Number(id));
    if (!inv || inv.status === 'void') return;
    const sub = round2(db.invoice_items.filter((it) => it.invoice_id === inv.id).reduce((s, it) => s + Number(it.amount), 0));
    const paid = round2(
      db.payment_allocations
        .filter((a) => a.invoice_id === inv.id)
        .reduce((s, a) => {
          const pay = db.payments.find((p) => p.id === a.payment_id);
          return pay && pay.status === 'valid' ? s + Number(a.amount) : s;
        }, 0)
    );
    const total = round2(Math.max(sub - Number(inv.discount || 0) - Number(inv.ref_commission || 0), 0));
    inv.subtotal = sub;
    inv.total = total;
    inv.amount_paid = paid;
    inv.balance = round2(total - paid);
    inv.status = paid >= total ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
    inv.updated_at = new Date().toISOString();
  }

  function parseSetClause(sql, params) {
    const m = /set\s+(.+?)\s+where/is.exec(sql);
    if (!m) return {};
    const out = {};
    const parts = m[1].split(',');
    for (const part of parts) {
      const kv = /([a-z_]+)\s*=\s*(\$\d+|now\(\)|'[^']*'|true|false|\d+)/i.exec(part.trim());
      if (!kv) continue;
      const key = kv[1];
      const rhs = kv[2];
      if (rhs.startsWith('$')) out[key] = params[Number(rhs.slice(1)) - 1];
      else if (/^now\(\)$/i.test(rhs)) out[key] = new Date().toISOString();
      else if (rhs.startsWith("'")) out[key] = rhs.slice(1, -1);
      else if (/^true$/i.test(rhs)) out[key] = true;
      else if (/^false$/i.test(rhs)) out[key] = false;
      else out[key] = Number(rhs);
    }
    return out;
  }

  function getParamAfter(sql, regex, params) {
    const m = regex.exec(sql);
    if (!m) return undefined;
    return params[Number(m[1]) - 1];
  }

  function parentCreditValue(parentId) {
    return round2(
      db.payments
        .filter((p) => p.parent_id === parentId && p.status === 'valid')
        .reduce((s, p) => {
          const used = db.payment_allocations.filter((a) => a.payment_id === p.id).reduce((x, a) => x + Number(a.amount), 0);
          return s + (Number(p.amount) - used);
        }, 0)
    );
  }

  async function query(text, params = []) {
    const raw = String(text || '').trim();
    const sql = raw.replace(/\s+/g, ' ');
    const low = sql.toLowerCase();

    // Transaction / health / DDL / setup probes
    if (/^(begin|commit|rollback)$/i.test(low)) return { rows: [] };
    if (low === 'select 1') return { rows: [{ '?column?': 1 }] };
    if (low.includes("to_regclass('public.users')")) return { rows: [{ h: true }] };
    if (low === 'select current_database() as d') return { rows: [{ d: 'mock_memory' }] };
    if (low.includes('alter table ') || low.includes('create table ') || low.includes('create index ')) return { rows: [] };

    // Audit log
    if (low.startsWith('insert into audit_log')) {
      db.audit_log.push({
        id: ++seq.audit_log,
        at: new Date().toISOString(),
        user_id: params[0],
        user_email: params[1],
        action: params[2],
        path: params[3],
        status: params[4],
        ip: params[5],
        detail: params[6],
      });
      return { rows: [] };
    }
    if (low.includes('from audit_log')) {
      const lim = Number(params[0]) || 200;
      const rows = [...db.audit_log].sort((a, b) => b.id - a.id).slice(0, lim).map(clone);
      return { rows };
    }

    // Users & Auth
    if (low === 'select count(*)::int as n from users') {
      return { rows: [{ n: db.users.length }] };
    }
    if (low.includes('from users where lower(email)=$1 and active')) {
      const u = db.users.find((x) => x.email.toLowerCase() === String(params[0]).toLowerCase() && x.active);
      return { rows: u ? [clone(u)] : [] };
    }
    if (low.includes('from users where id=$1')) {
      const u = db.users.find((x) => x.id === Number(params[0]));
      return { rows: u ? [clone(u)] : [] };
    }
    if (low.includes('from users order by name')) {
      const rows = [...db.users]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(({ password_hash, ...rest }) => clone(rest));
      return { rows };
    }
    if (low.startsWith('insert into users')) {
      const email = String(params[0]).toLowerCase();
      if (db.users.some((u) => u.email.toLowerCase() === email)) throw duplicateError('Duplicate email');
      const u = { id: ++seq.users, email, name: params[1], role: params[2], password_hash: params[3], active: true, created_at: new Date().toISOString() };
      db.users.push(u);
      const { password_hash, ...rest } = u;
      return { rows: [clone(rest)] };
    }
    if (low.startsWith('update users set password_hash=$1 where id=$2')) {
      const u = db.users.find((x) => x.id === Number(params[1]));
      if (u) u.password_hash = params[0];
      return { rows: [] };
    }
    if (low.startsWith('update users set ')) {
      const id = Number(params[params.length - 1]);
      const u = db.users.find((x) => x.id === id);
      if (!u) return { rows: [] };
      Object.assign(u, parseSetClause(sql, params));
      const { password_hash, ...rest } = u;
      return { rows: [clone(rest)] };
    }

    // Settings
    if (low.includes('from settings where id=1')) {
      return { rows: [clone(db.settings)] };
    }
    if (low.startsWith('update settings set next_invoice_no = next_invoice_no + $1')) {
      const count = Number(params[0]);
      const first = db.settings.next_invoice_no;
      db.settings.next_invoice_no += count;
      return { rows: [{ prefix: db.settings.invoice_prefix, first }] };
    }
    if (low.startsWith('update settings set ')) {
      Object.assign(db.settings, parseSetClause(sql, params));
      db.settings.updated_at = new Date().toISOString();
      return { rows: [clone(db.settings)] };
    }

    // Stored functions
    if (low.startsWith('select recalc_invoice(x) from unnest')) {
      for (const id of params[0] || []) recalcInvoice(id);
      return { rows: [] };
    }
    if (low.startsWith('select recalc_invoice($1)')) {
      recalcInvoice(params[0]);
      return { rows: [] };
    }

    // Parents
    if (low.includes('substring(code from 2)') && low.includes('from parents')) {
      const max = db.parents.reduce((m, p) => {
        const match = /^P(\d+)$/.exec(p.code || '');
        return match ? Math.max(m, parseInt(match[1], 10)) : m;
      }, 0);
      return { rows: [{ n: max + 1 }] };
    }
    if (low.includes('from parents p ') && low.includes('students_count')) {
      let rows = db.parents.map((p) => clone(p));
      if (low.includes('p.name ilike $1')) rows = rows.filter((p) => likeMatch(p.name, params[0]) || likeMatch(p.phone, params[0]) || likeMatch(p.code, params[0]) || likeMatch(p.email, params[0]));
      if (low.includes('and p.active') || low.includes('where p.active')) rows = rows.filter((p) => p.active);
      if (low.includes('not p.active')) rows = rows.filter((p) => !p.active);
      rows.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
      return {
        rows: rows.slice(0, 1000).map((p) => ({
          ...p,
          students_count: db.students.filter((s) => s.parent_id === p.id && s.status === 'active').length,
          outstanding: round2(db.invoices.filter((i) => i.parent_id === p.id && i.status !== 'void').reduce((s, i) => s + Number(i.balance), 0)),
        })),
      };
    }
    if (low.includes('from parents where id=$1')) {
      const p = db.parents.find((x) => x.id === Number(params[0]));
      return { rows: p ? [clone(p)] : [] };
    }
    if (low.startsWith('select (select count(*) from students where parent_id=$1) s')) {
      const id = Number(params[0]);
      return {
        rows: [{
          s: db.students.filter((x) => x.parent_id === id).length,
          i: db.invoices.filter((x) => x.parent_id === id).length,
          p: db.payments.filter((x) => x.parent_id === id).length,
        }],
      };
    }
    if (low.startsWith('insert into parents')) {
      const p = { id: ++seq.parents, name: params[0], phone: params[1], email: params[2], address: params[3], ic_no: params[4], notes: params[5], active: params[6], code: params[7], created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
      db.parents.push(p);
      return { rows: [clone(p)] };
    }
    if (low.startsWith('update parents set ')) {
      const p = db.parents.find((x) => x.id === Number(params[7]));
      if (!p) return { rows: [] };
      Object.assign(p, { name: params[0], phone: params[1], email: params[2], address: params[3], ic_no: params[4], notes: params[5], active: params[6], updated_at: new Date().toISOString() });
      return { rows: [clone(p)] };
    }
    if (low.startsWith('delete from parents where id=$1')) {
      db.parents = db.parents.filter((x) => x.id !== Number(params[0]));
      return { rows: [] };
    }

    // Students
    if (low.includes('from students s left join enrolments e') && low.includes('where s.parent_id=$1')) {
      const pid = Number(params[0]);
      const rows = db.students
        .filter((s) => s.parent_id === pid)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((s) => ({
          ...clone(s),
          enrolments: db.enrolments
            .filter((e) => e.student_id === s.id && e.active)
            .map((e) => {
              const pr = db.products.find((x) => x.id === e.product_id) || {};
              return { id: e.id, product_id: e.product_id, product_name: pr.name, monthly_fee: e.monthly_fee, class_day: e.class_day, active: e.active, billing_type: pr.billing_type, hours_per_month: e.hours_per_month };
            })
            .sort((a, b) => String(a.product_name).localeCompare(String(b.product_name))),
        }));
      return { rows };
    }
    if (low.includes('from students s join parents p on p.id=s.parent_id') && low.includes('where s.id=$1')) {
      const s = db.students.find((x) => x.id === Number(params[0]));
      if (!s) return { rows: [] };
      const p = db.parents.find((x) => x.id === s.parent_id) || {};
      return { rows: [{ ...clone(s), parent_name: p.name }] };
    }
    if (low.includes('from students s join parents p on p.id=s.parent_id') && low.includes('monthly_total')) {
      let rows = db.students.map((s) => {
        const p = db.parents.find((x) => x.id === s.parent_id) || {};
        const enrs = db.enrolments.filter((e) => e.student_id === s.id && e.active).map((e) => ({ e, pr: db.products.find((x) => x.id === e.product_id) || {} }));
        enrs.sort((a, b) => String(a.pr.name).localeCompare(String(b.pr.name)));
        return {
          ...clone(s),
          parent_name: p.name || '',
          parent_phone: p.phone || '',
          subjects: enrs.map((x) => x.pr.name).filter(Boolean).join(', '),
          monthly_total: round2(enrs.reduce((sum, x) => sum + (x.pr.billing_type === 'hourly' ? Number(x.e.monthly_fee) * Number(x.e.hours_per_month || 0) : Number(x.e.monthly_fee)), 0)),
        };
      });
      const qVal = getParamAfter(sql, /s\.name ilike \$(\d+)/i, params);
      if (qVal !== undefined) rows = rows.filter((s) => likeMatch(s.name, qVal) || likeMatch(s.parent_name, qVal) || likeMatch(s.school, qVal));
      const pVal = getParamAfter(sql, /s\.parent_id = \$(\d+)/i, params);
      if (pVal !== undefined) rows = rows.filter((s) => s.parent_id === Number(pVal));
      const stVal = getParamAfter(sql, /s\.status = \$(\d+)/i, params);
      if (stVal !== undefined) rows = rows.filter((s) => s.status === stVal);
      rows.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
      return { rows: rows.slice(0, 1000) };
    }
    if (low.startsWith('insert into students')) {
      const s = { id: ++seq.students, parent_id: Number(params[0]), name: params[1], school: params[2], level: params[3], ic_no: params[4], join_date: params[5], status: params[6], notes: params[7], created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
      db.students.push(s);
      return { rows: [clone(s)] };
    }
    if (low.startsWith('update students set ')) {
      const s = db.students.find((x) => x.id === Number(params[8]));
      if (!s) return { rows: [] };
      Object.assign(s, { parent_id: Number(params[0]), name: params[1], school: params[2], level: params[3], ic_no: params[4], join_date: params[5], status: params[6], notes: params[7], updated_at: new Date().toISOString() });
      return { rows: [clone(s)] };
    }
    if (low.startsWith('select count(*) n from invoice_items where student_id=$1')) {
      return { rows: [{ n: db.invoice_items.filter((x) => x.student_id === Number(params[0])).length }] };
    }
    if (low.startsWith('delete from students where id=$1')) {
      db.students = db.students.filter((x) => x.id !== Number(params[0]));
      return { rows: [] };
    }

    // Products
    if (low.startsWith('select price from products where id=$1')) {
      const p = db.products.find((x) => x.id === Number(params[0]));
      return { rows: p ? [{ price: p.price }] : [] };
    }
    if (low.startsWith('select * from products ')) {
      let rows = db.products.map(clone);
      const qVal = getParamAfter(sql, /name ilike \$(\d+)/i, params);
      if (qVal !== undefined) rows = rows.filter((p) => likeMatch(p.name, qVal) || likeMatch(p.code, qVal));
      if (/\bactive\b/.test(low.split('order by')[0])) rows = rows.filter((p) => p.active);
      const cVal = getParamAfter(sql, /category = \$(\d+)/i, params);
      if (cVal !== undefined) rows = rows.filter((p) => p.category === cVal);
      rows.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
      return { rows };
    }
    if (low.startsWith('insert into products')) {
      const code = params[0];
      if (code && db.products.some((p) => p.code === code)) throw duplicateError('Duplicate product code');
      const p = { id: ++seq.products, code, name: params[1], category: params[2], recurring: params[3], price: params[4], description: params[5], active: params[6], billing_type: params[7], created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
      db.products.push(p);
      return { rows: [clone(p)] };
    }
    if (low.startsWith('update products set ')) {
      const p = db.products.find((x) => x.id === Number(params[8]));
      if (!p) return { rows: [] };
      const code = params[0];
      if (code && db.products.some((x) => x.id !== p.id && x.code === code)) throw duplicateError('Duplicate product code');
      Object.assign(p, { code, name: params[1], category: params[2], recurring: params[3], price: params[4], description: params[5], active: params[6], billing_type: params[7], updated_at: new Date().toISOString() });
      return { rows: [clone(p)] };
    }
    if (low.startsWith('update enrolments set monthly_fee=$1 where product_id=$2 and monthly_fee=$3')) {
      const [newFee, productId, oldFee] = params;
      let count = 0;
      for (const e of db.enrolments) {
        if (e.product_id === Number(productId) && round2(e.monthly_fee) === round2(oldFee)) {
          e.monthly_fee = round2(newFee);
          count++;
        }
      }
      return { rows: [], rowCount: count };
    }
    if (low.includes('from invoice_items where product_id=$1') && low.includes('from enrolments where product_id=$1')) {
      const id = Number(params[0]);
      return { rows: [{ n: db.invoice_items.filter((x) => x.product_id === id).length + db.enrolments.filter((x) => x.product_id === id).length }] };
    }
    if (low.startsWith('delete from products where id=$1')) {
      db.products = db.products.filter((x) => x.id !== Number(params[0]));
      return { rows: [] };
    }

    // Enrolments
    if (low.includes('from enrolments e join products pr on pr.id=e.product_id where e.student_id=$1')) {
      const sid = Number(params[0]);
      const rows = db.enrolments
        .filter((e) => e.student_id === sid)
        .map((e) => ({ ...clone(e), product_name: (db.products.find((x) => x.id === e.product_id) || {}).name || '' }))
        .sort((a, b) => (b.active - a.active) || a.product_name.localeCompare(b.product_name));
      return { rows };
    }
    if (low.includes('from enrolments e join students s on s.id=e.student_id join parents p on p.id=s.parent_id join products pr on pr.id=e.product_id') && low.includes('e.active and s.status=')) {
      const [from, to] = params;
      const rows = db.enrolments
        .map((e) => {
          const s = db.students.find((x) => x.id === e.student_id);
          const p = s && db.parents.find((x) => x.id === s.parent_id);
          const pr = db.products.find((x) => x.id === e.product_id);
          return s && p && pr ? { e, s, p, pr } : null;
        })
        .filter((x) => x && x.e.active && x.s.status === 'active' && x.p.active && Number(x.e.monthly_fee) > 0 && x.e.start_date <= to && (!x.e.end_date || x.e.end_date >= from))
        .sort((a, b) => a.p.name.toLowerCase().localeCompare(b.p.name.toLowerCase()) || a.p.id - b.p.id || a.s.name.toLowerCase().localeCompare(b.s.name.toLowerCase()) || a.pr.name.localeCompare(b.pr.name))
        .map(({ e, s, p, pr }) => ({
          parent_id: p.id, parent_name: p.name, student_id: s.id, student_name: s.name,
          enrolment_id: e.id, product_id: e.product_id, product_name: pr.name, billing_type: pr.billing_type,
          monthly_fee: e.monthly_fee, hours_per_month: e.hours_per_month,
        }));
      return { rows };
    }
    if (low.includes('from enrolments e join students s on s.id=e.student_id join parents p on p.id=s.parent_id join products pr on pr.id=e.product_id')) {
      let rows = db.enrolments.map((e) => {
        const s = db.students.find((x) => x.id === e.student_id) || {};
        const p = db.parents.find((x) => x.id === s.parent_id) || {};
        const pr = db.products.find((x) => x.id === e.product_id) || {};
        return { ...clone(e), student_name: s.name || '', level: s.level || '', parent_id: p.id, parent_name: p.name || '', product_name: pr.name || '', billing_type: pr.billing_type || 'monthly' };
      });
      const sVal = getParamAfter(sql, /e\.student_id = \$(\d+)/i, params);
      if (sVal !== undefined) rows = rows.filter((e) => e.student_id === Number(sVal));
      const pVal = getParamAfter(sql, /e\.product_id = \$(\d+)/i, params);
      if (pVal !== undefined) rows = rows.filter((e) => e.product_id === Number(pVal));
      if (low.includes('e.active')) rows = rows.filter((e) => e.active);
      rows.sort((a, b) => a.student_name.toLowerCase().localeCompare(b.student_name.toLowerCase()) || a.product_name.localeCompare(b.product_name));
      return { rows: rows.slice(0, 2000) };
    }
    if (low.startsWith('insert into enrolments')) {
      const [student_id, product_id, monthly_fee, class_day, start_date, end_date, active, hours_per_month] = params;
      if (active && db.enrolments.some((e) => e.student_id === Number(student_id) && e.product_id === Number(product_id) && e.active)) throw duplicateError('Student is already enrolled in this subject');
      const e = { id: ++seq.enrolments, student_id: Number(student_id), product_id: Number(product_id), monthly_fee, class_day, start_date, end_date, active, hours_per_month, created_at: new Date().toISOString() };
      db.enrolments.push(e);
      return { rows: [clone(e)] };
    }
    if (low.startsWith('update enrolments set ')) {
      const id = Number(params[8]);
      const e = db.enrolments.find((x) => x.id === id);
      if (!e) return { rows: [] };
      const [student_id, product_id, monthly_fee, class_day, start_date, end_date, active, hours_per_month] = params;
      if (active && db.enrolments.some((x) => x.id !== id && x.student_id === Number(student_id) && x.product_id === Number(product_id) && x.active)) throw duplicateError('Student is already enrolled in this subject');
      Object.assign(e, { student_id: Number(student_id), product_id: Number(product_id), monthly_fee, class_day, start_date, end_date, active, hours_per_month });
      return { rows: [clone(e)] };
    }
    if (low.startsWith('delete from enrolments where id=$1')) {
      db.enrolments = db.enrolments.filter((x) => x.id !== Number(params[0]));
      return { rows: [] };
    }

    // Invoices
    if (low.startsWith("select parent_id from invoices where period_month=$1 and status<>'void' and source='auto'")) {
      return { rows: db.invoices.filter((i) => i.period_month === params[0] && i.status !== 'void' && i.source === 'auto').map((i) => ({ parent_id: i.parent_id })) };
    }
    if (low.startsWith("select coalesce(sum(balance),0) v from invoices where parent_id=$1 and status<>'void'")) {
      return { rows: [{ v: round2(db.invoices.filter((i) => i.parent_id === Number(params[0]) && i.status !== 'void').reduce((s, i) => s + Number(i.balance), 0)) }] };
    }
    if (low.startsWith("select id,number,issue_date,due_date,period_month,status,total,amount_paid,balance from invoices where parent_id=$1 and status<>'void'")) {
      const rows = db.invoices.filter((i) => i.parent_id === Number(params[0]) && i.status !== 'void').sort((a, b) => b.issue_date.localeCompare(a.issue_date) || b.id - a.id).slice(0, 50).map(clone);
      return { rows };
    }
    if (low.includes("from invoices where parent_id=$1 and status in ('unpaid','partial') and balance>0")) {
      const rows = db.invoices.filter((i) => i.parent_id === Number(params[0]) && (i.status === 'unpaid' || i.status === 'partial') && Number(i.balance) > 0).sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id - b.id).map(clone);
      return { rows };
    }
    if (low.startsWith('insert into invoices(') && low.includes("next_doc_no('invoice'")) {
      const [parent_id, due_date, issue_date, period_month, source, discount, ref_commission, notes, created_by] = params;
      if (source === 'auto' && period_month && db.invoices.some((i) => i.parent_id === Number(parent_id) && i.period_month === period_month && i.source === 'auto' && i.status !== 'void')) throw duplicateError('Monthly invoice already exists');
      const inv = { id: ++seq.invoices, number: nextDocNo('invoice', issue_date), parent_id: Number(parent_id), issue_date, due_date, period_month, source, status: 'unpaid', subtotal: 0, discount: round2(discount), ref_commission: round2(ref_commission), total: 0, amount_paid: 0, balance: 0, notes, created_by, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
      db.invoices.push(inv);
      return { rows: [{ id: inv.id }] };
    }
    if (low.startsWith('insert into invoices(') && low.includes('from unnest')) {
      const [numbers, parentIds, issue_date, due_date, period_month, created_by] = params;
      const out = [];
      for (let i = 0; i < numbers.length; i++) {
        const inv = { id: ++seq.invoices, number: numbers[i], parent_id: Number(parentIds[i]), issue_date, due_date, period_month, source: 'auto', status: 'unpaid', subtotal: 0, discount: 0, ref_commission: 0, total: 0, amount_paid: 0, balance: 0, notes: '', created_by, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
        db.invoices.push(inv);
        out.push({ id: inv.id, parent_id: inv.parent_id });
      }
      return { rows: out };
    }
    if (low.startsWith('insert into invoice_items')) {
      const [invIds, prodIds, studIds, descs, qtys, prices, amts] = params;
      for (let i = 0; i < invIds.length; i++) {
        db.invoice_items.push({ id: ++seq.invoice_items, invoice_id: Number(invIds[i]), product_id: prodIds[i] ? Number(prodIds[i]) : null, student_id: studIds[i] ? Number(studIds[i]) : null, description: descs[i], qty: Number(qtys[i]), unit_price: Number(prices[i]), amount: Number(amts[i]) });
      }
      return { rows: [] };
    }
    if (low.includes('from invoices i join parents p on p.id=i.parent_id where i.id=$1')) {
      const inv = db.invoices.find((i) => i.id === Number(params[0]));
      if (!inv) return { rows: [] };
      const p = db.parents.find((x) => x.id === inv.parent_id) || {};
      return { rows: [{ ...clone(inv), parent_name: p.name || '', parent_phone: p.phone || '', parent_email: p.email || '', parent_address: p.address || '', parent_code: p.code || '' }] };
    }
    if (low.includes('from invoice_items ii left join students s on s.id=ii.student_id where ii.invoice_id=$1')) {
      const rows = db.invoice_items.filter((it) => it.invoice_id === Number(params[0])).sort((a, b) => a.id - b.id).map((it) => ({ ...clone(it), student_name: (db.students.find((s) => s.id === it.student_id) || {}).name || null }));
      return { rows };
    }
    if (low.includes('from payment_allocations a join payments pay on pay.id=a.payment_id where a.invoice_id=$1')) {
      const rows = db.payment_allocations
        .filter((a) => a.invoice_id === Number(params[0]))
        .map((a) => {
          const pay = db.payments.find((p) => p.id === a.payment_id) || {};
          return { id: a.id, amount: a.amount, payment_id: pay.id, receipt_no: pay.receipt_no, payment_date: pay.payment_date, method: pay.method, reference: pay.reference, status: pay.status };
        })
        .sort((a, b) => String(a.payment_date).localeCompare(String(b.payment_date)) || a.id - b.id);
      return { rows };
    }
    if (low.includes('from invoices i join parents p on p.id=i.parent_id') && low.includes('as overdue')) {
      const todayParam = params[params.length - 1];
      const wherePart = (sql.split(/from invoices i join parents p on p\.id=i\.parent_id/i)[1] || '').split(/order by/i)[0];
      const whereLow = wherePart.toLowerCase();
      let rows = db.invoices.map((i) => {
        const p = db.parents.find((x) => x.id === i.parent_id) || {};
        return { ...clone(i), parent_name: p.name || '', parent_phone: p.phone || '' };
      });
      const qVal = getParamAfter(wherePart, /i\.number ilike \$(\d+)/i, params);
      if (qVal !== undefined) rows = rows.filter((i) => likeMatch(i.number, qVal) || likeMatch(i.parent_name, qVal));
      const pVal = getParamAfter(wherePart, /i\.parent_id = \$(\d+)/i, params);
      if (pVal !== undefined) rows = rows.filter((i) => i.parent_id === Number(pVal));
      const odVal = getParamAfter(wherePart, /i\.due_date < \$(\d+)::date/i, params);
      if (odVal !== undefined && whereLow.includes("i.status in ('unpaid','partial') and i.due_date <")) rows = rows.filter((i) => (i.status === 'unpaid' || i.status === 'partial') && i.due_date < odVal);
      else if (whereLow.includes("i.status in ('unpaid','partial')")) rows = rows.filter((i) => i.status === 'unpaid' || i.status === 'partial');
      const stVal = getParamAfter(wherePart, /i\.status = \$(\d+)/i, params);
      if (stVal !== undefined) rows = rows.filter((i) => i.status === stVal);
      const fromVal = getParamAfter(wherePart, /i\.issue_date >= \$(\d+)/i, params);
      if (fromVal !== undefined) rows = rows.filter((i) => i.issue_date >= fromVal);
      const toVal = getParamAfter(wherePart, /i\.issue_date <= \$(\d+)/i, params);
      if (toVal !== undefined) rows = rows.filter((i) => i.issue_date <= toVal);
      const mVal = getParamAfter(wherePart, /i\.period_month = \$(\d+)/i, params);
      if (mVal !== undefined) rows = rows.filter((i) => i.period_month === mVal);
      rows.sort((a, b) => b.issue_date.localeCompare(a.issue_date) || b.id - a.id);
      return {
        rows: rows.slice(0, 1000).map((i) => ({
          id: i.id, number: i.number, parent_id: i.parent_id, issue_date: i.issue_date, due_date: i.due_date,
          period_month: i.period_month, status: i.status, source: i.source, total: i.total, amount_paid: i.amount_paid,
          balance: i.balance, parent_name: i.parent_name, parent_phone: i.parent_phone,
          overdue: (i.status === 'unpaid' || i.status === 'partial') && i.due_date < todayParam,
        })),
      };
    }
    if (low.startsWith('select * from invoices where id=$1') || low.startsWith('select id,number,parent_id,status,balance from invoices where id=$1')) {
      const inv = db.invoices.find((i) => i.id === Number(params[0]));
      return { rows: inv ? [clone(inv)] : [] };
    }
    if (low.startsWith('select balance from invoices where id=$1')) {
      const inv = db.invoices.find((i) => i.id === Number(params[0]));
      return { rows: inv ? [{ balance: inv.balance }] : [] };
    }
    if (low.startsWith('update invoices set issue_date=$1,due_date=$2,period_month=$3,discount=$4,ref_commission=$5,notes=$6 where id=$7')) {
      const inv = db.invoices.find((i) => i.id === Number(params[6]));
      if (inv) {
        const nextPeriod = params[2];
        if (inv.source === 'auto' && inv.status !== 'void' && nextPeriod && db.invoices.some((i) => i.id !== inv.id && i.parent_id === inv.parent_id && i.period_month === nextPeriod && i.source === 'auto' && i.status !== 'void')) {
          throw duplicateError('Monthly invoice already exists');
        }
        Object.assign(inv, { issue_date: params[0], due_date: params[1], period_month: nextPeriod, discount: round2(params[3]), ref_commission: round2(params[4]), notes: params[5] });
      }
      return { rows: [] };
    }
    if (low.startsWith('delete from invoice_items where invoice_id=$1')) {
      db.invoice_items = db.invoice_items.filter((it) => it.invoice_id !== Number(params[0]));
      return { rows: [] };
    }
    if (low.includes('from payment_allocations a join payments p on p.id=a.payment_id where a.invoice_id=$1')) {
      const n = db.payment_allocations.filter((a) => a.invoice_id === Number(params[0]) && (db.payments.find((p) => p.id === a.payment_id) || {}).status === 'valid').length;
      return { rows: [{ n }] };
    }
    if (low.startsWith("update invoices set status='void'")) {
      const inv = db.invoices.find((i) => i.id === Number(params[0]));
      if (inv) { inv.status = 'void'; inv.balance = 0; inv.updated_at = new Date().toISOString(); }
      return { rows: [] };
    }
    if (low.startsWith('delete from payment_allocations where invoice_id=$1')) {
      db.payment_allocations = db.payment_allocations.filter((a) => a.invoice_id !== Number(params[0]));
      return { rows: [] };
    }
    if (low.startsWith('delete from invoices where id=$1')) {
      db.invoices = db.invoices.filter((i) => i.id !== Number(params[0]));
      db.invoice_items = db.invoice_items.filter((it) => it.invoice_id !== Number(params[0]));
      return { rows: [] };
    }

    // Payments & allocations
    if (low.includes('as credit from payments pay where pay.parent_id=$1')) {
      return { rows: [{ credit: parentCreditValue(Number(params[0])) }] };
    }
    if (low.startsWith('insert into payment_allocations')) {
      db.payment_allocations.push({ id: ++seq.payment_allocations, payment_id: Number(params[0]), invoice_id: Number(params[1]), amount: round2(params[2]) });
      return { rows: [] };
    }
    if (low.includes('from payments pay join parents p on p.id=pay.parent_id where pay.id=$1')) {
      const pay = db.payments.find((x) => x.id === Number(params[0]));
      if (!pay) return { rows: [] };
      const p = db.parents.find((x) => x.id === pay.parent_id) || {};
      return { rows: [{ ...clone(pay), parent_name: p.name || '', parent_phone: p.phone || '', parent_address: p.address || '', parent_code: p.code || '' }] };
    }
    if (low.includes('from payment_allocations a join invoices i on i.id=a.invoice_id where a.payment_id=$1')) {
      const rows = db.payment_allocations
        .filter((a) => a.payment_id === Number(params[0]))
        .map((a) => {
          const i = db.invoices.find((x) => x.id === a.invoice_id) || {};
          return { id: a.id, amount: a.amount, invoice_id: i.id, number: i.number, period_month: i.period_month, total: i.total, balance: i.balance, due_date: i.due_date };
        })
        .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)) || a.invoice_id - b.invoice_id);
      return { rows };
    }
    if (low.includes('from payments pay join parents p on p.id=pay.parent_id') && low.includes('as allocated')) {
      let rows = db.payments.map((pay) => {
        const p = db.parents.find((x) => x.id === pay.parent_id) || {};
        const allocs = db.payment_allocations.filter((a) => a.payment_id === pay.id);
        const invNums = allocs.map((a) => (db.invoices.find((i) => i.id === a.invoice_id) || {}).number).filter(Boolean).sort().join(', ');
        return { ...clone(pay), parent_name: p.name || '', allocated: round2(allocs.reduce((s, a) => s + Number(a.amount), 0)), invoices: invNums || null };
      });
      const qVal = getParamAfter(sql, /pay\.receipt_no ilike \$(\d+)/i, params);
      if (qVal !== undefined) rows = rows.filter((x) => likeMatch(x.receipt_no, qVal) || likeMatch(x.parent_name, qVal) || likeMatch(x.reference, qVal));
      const pVal = getParamAfter(sql, /pay\.parent_id = \$(\d+)/i, params);
      if (pVal !== undefined) rows = rows.filter((x) => x.parent_id === Number(pVal));
      const mVal = getParamAfter(sql, /pay\.method = \$(\d+)/i, params);
      if (mVal !== undefined) rows = rows.filter((x) => x.method === mVal);
      const stVal = getParamAfter(sql, /pay\.status = \$(\d+)/i, params);
      if (stVal !== undefined) rows = rows.filter((x) => x.status === stVal);
      const fromVal = getParamAfter(sql, /pay\.payment_date >= \$(\d+)/i, params);
      if (fromVal !== undefined) rows = rows.filter((x) => x.payment_date >= fromVal);
      const toVal = getParamAfter(sql, /pay\.payment_date <= \$(\d+)/i, params);
      if (toVal !== undefined) rows = rows.filter((x) => x.payment_date <= toVal);
      rows.sort((a, b) => b.payment_date.localeCompare(a.payment_date) || b.id - a.id);
      return { rows: rows.slice(0, 1000) };
    }
    if (low.startsWith('insert into payments(')) {
      const [parent_id, payment_date, method, reference, amount, notes, created_by] = params;
      if (!db.parents.some((p) => p.id === Number(parent_id))) return { rows: [] };
      const pay = { id: ++seq.payments, receipt_no: nextDocNo('receipt', payment_date), parent_id: Number(parent_id), payment_date, method, reference, amount: round2(amount), notes, status: 'valid', created_by, created_at: new Date().toISOString() };
      db.payments.push(pay);
      return { rows: [{ id: pay.id }] };
    }
    if (low.startsWith('select * from payments where id=$1')) {
      const pay = db.payments.find((x) => x.id === Number(params[0]));
      return { rows: pay ? [clone(pay)] : [] };
    }
    if (low.startsWith('select coalesce(sum(amount),0) s from payment_allocations where payment_id=$1')) {
      return { rows: [{ s: round2(db.payment_allocations.filter((a) => a.payment_id === Number(params[0])).reduce((s, a) => s + Number(a.amount), 0)) }] };
    }
    if (low.startsWith("update payments set status='void' where id=$1")) {
      const pay = db.payments.find((x) => x.id === Number(params[0]));
      if (pay) pay.status = 'void';
      return { rows: [] };
    }
    if (low.startsWith('select distinct invoice_id from payment_allocations where payment_id=$1')) {
      const ids = [...new Set(db.payment_allocations.filter((a) => a.payment_id === Number(params[0])).map((a) => a.invoice_id))];
      return { rows: ids.map((invoice_id) => ({ invoice_id })) };
    }

    // Reports: dashboard KPIs
    if (low.includes('as month_billed') && low.includes('as unallocated_credit')) {
      const [from, to, refToday] = params;
      const open = db.invoices.filter((i) => i.status === 'unpaid' || i.status === 'partial');
      const overdue = open.filter((i) => i.due_date < refToday);
      return {
        rows: [{
          month_billed: round2(db.invoices.filter((i) => i.status !== 'void' && i.issue_date >= from && i.issue_date <= to).reduce((s, i) => s + Number(i.total), 0)),
          month_collected: round2(db.payments.filter((p) => p.status === 'valid' && p.payment_date >= from && p.payment_date <= to).reduce((s, p) => s + Number(p.amount), 0)),
          total_outstanding: round2(open.reduce((s, i) => s + Number(i.balance), 0)),
          overdue_amount: round2(overdue.reduce((s, i) => s + Number(i.balance), 0)),
          overdue_count: overdue.length,
          open_count: open.length,
          active_students: db.students.filter((s) => s.status === 'active').length,
          active_parents: db.parents.filter((p) => p.active).length,
          unallocated_credit: round2(db.parents.reduce((s, p) => s + parentCreditValue(p.id), 0)),
        }],
      };
    }
    // Reports: 12-month series
    if (low.includes('from generate_series($1::date, $2::date')) {
      const [start, end] = params;
      const rows = [];
      let [y, m] = start.slice(0, 7).split('-').map(Number);
      const endYm = end.slice(0, 7);
      while (`${y}-${String(m).padStart(2, '0')}` <= endYm) {
        const ym = `${y}-${String(m).padStart(2, '0')}`;
        rows.push({
          month: ym,
          billed: round2(db.invoices.filter((i) => i.status !== 'void' && i.issue_date.startsWith(ym)).reduce((s, i) => s + Number(i.total), 0)),
          collected: round2(db.payments.filter((p) => p.status === 'valid' && p.payment_date.startsWith(ym)).reduce((s, p) => s + Number(p.amount), 0)),
        });
        m++; if (m > 12) { m = 1; y++; }
      }
      return { rows };
    }
    // Reports: recent payments (dashboard)
    if (low.includes('select pay.id, pay.receipt_no, pay.payment_date, pay.amount, pay.method')) {
      const rows = db.payments
        .filter((p) => p.status === 'valid')
        .sort((a, b) => b.payment_date.localeCompare(a.payment_date) || b.id - a.id)
        .slice(0, 8)
        .map((p) => ({ id: p.id, receipt_no: p.receipt_no, payment_date: p.payment_date, amount: p.amount, method: p.method, parent_name: (db.parents.find((x) => x.id === p.parent_id) || {}).name || '' }));
      return { rows };
    }
    // Reports: overdue invoices (dashboard)
    if (low.includes('as days_overdue')) {
      const refToday = params[0];
      const rows = db.invoices
        .filter((i) => (i.status === 'unpaid' || i.status === 'partial') && i.due_date < refToday)
        .sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id - b.id)
        .slice(0, 8)
        .map((i) => ({ id: i.id, number: i.number, due_date: i.due_date, balance: i.balance, parent_name: (db.parents.find((x) => x.id === i.parent_id) || {}).name || '', days_overdue: daysBetween(refToday, i.due_date) }));
      return { rows };
    }
    // Reports: sales
    if (low.includes("as k, count(*) as invoices, coalesce(sum(total),0) as billed")) {
      const [from, to] = params;
      const len = low.includes('yyyy-mm-dd') ? 10 : 7;
      const map = new Map();
      for (const i of db.invoices) {
        if (i.status === 'void' || i.issue_date < from || i.issue_date > to) continue;
        const k = i.issue_date.slice(0, len);
        const cur = map.get(k) || { k, invoices: 0, billed: 0 };
        cur.invoices++; cur.billed = round2(cur.billed + Number(i.total)); map.set(k, cur);
      }
      return { rows: [...map.values()] };
    }
    if (low.includes("as k, count(*) as payments, coalesce(sum(amount),0) as collected")) {
      const [from, to] = params;
      const len = low.includes('yyyy-mm-dd') ? 10 : 7;
      const map = new Map();
      for (const p of db.payments) {
        if (p.status !== 'valid' || p.payment_date < from || p.payment_date > to) continue;
        const k = p.payment_date.slice(0, len);
        const cur = map.get(k) || { k, payments: 0, collected: 0 };
        cur.payments++; cur.collected = round2(cur.collected + Number(p.amount)); map.set(k, cur);
      }
      return { rows: [...map.values()] };
    }
    // Reports: collections
    if (low.includes('where pay.status=\'valid\' and pay.payment_date between $1 and $2 order by pay.payment_date')) {
      const [from, to] = params;
      const rows = db.payments
        .filter((p) => p.status === 'valid' && p.payment_date >= from && p.payment_date <= to)
        .sort((a, b) => a.payment_date.localeCompare(b.payment_date) || a.id - b.id)
        .map((p) => ({
          id: p.id, receipt_no: p.receipt_no, payment_date: p.payment_date, method: p.method, reference: p.reference, amount: p.amount,
          parent_name: (db.parents.find((x) => x.id === p.parent_id) || {}).name || '',
          invoices: db.payment_allocations.filter((a) => a.payment_id === p.id).map((a) => (db.invoices.find((i) => i.id === a.invoice_id) || {}).number).filter(Boolean).sort().join(', ') || null,
        }));
      return { rows };
    }
    // Reports: outstanding aging
    if (low.includes('as d1_30') && low.includes('as d90_plus')) {
      const asOf = params[0];
      const byParent = new Map();
      for (const i of db.invoices) {
        if ((i.status !== 'unpaid' && i.status !== 'partial') || Number(i.balance) <= 0 || i.issue_date > asOf) continue;
        const p = db.parents.find((x) => x.id === i.parent_id) || {};
        const rec = byParent.get(i.parent_id) || { parent_id: i.parent_id, parent_name: p.name || '', phone: p.phone || '', invoices: 0, total: 0, current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0 };
        const age = daysBetween(asOf, i.due_date);
        const bal = Number(i.balance);
        rec.invoices++; rec.total = round2(rec.total + bal);
        if (age <= 0) rec.current = round2(rec.current + bal);
        else if (age <= 30) rec.d1_30 = round2(rec.d1_30 + bal);
        else if (age <= 60) rec.d31_60 = round2(rec.d31_60 + bal);
        else if (age <= 90) rec.d61_90 = round2(rec.d61_90 + bal);
        else rec.d90_plus = round2(rec.d90_plus + bal);
        byParent.set(i.parent_id, rec);
      }
      return { rows: [...byParent.values()].sort((a, b) => b.total - a.total) };
    }
    // Reports: by-product
    if (low.includes('coalesce(pr.name, ii.description) as product')) {
      const [from, to] = params;
      const map = new Map();
      for (const it of db.invoice_items) {
        const i = db.invoices.find((x) => x.id === it.invoice_id);
        if (!i || i.status === 'void' || i.issue_date < from || i.issue_date > to) continue;
        const pr = db.products.find((x) => x.id === it.product_id);
        const product = pr ? pr.name : it.description;
        const category = pr ? pr.category : 'other';
        const key = `${product}\0${category}`;
        const rec = map.get(key) || { product, category, qty: 0, revenue: 0, parents: new Set() };
        rec.qty = round2(rec.qty + Number(it.qty));
        rec.revenue = round2(rec.revenue + Number(it.amount));
        rec.parents.add(i.parent_id);
        map.set(key, rec);
      }
      return { rows: [...map.values()].map((r) => ({ product: r.product, category: r.category, qty: r.qty, revenue: r.revenue, parents: r.parents.size })).sort((a, b) => b.revenue - a.revenue) };
    }
    // Reports: monthly status
    if (low.includes('from parents p left join (select parent_id, string_agg(number')) {
      const period = params[0];
      const rows = db.parents
        .filter((p) => p.active)
        .map((p) => {
          const invs = db.invoices.filter((i) => i.parent_id === p.id && i.period_month === period && i.status !== 'void');
          const studs = db.students.filter((s) => s.parent_id === p.id && s.status === 'active');
          if (!invs.length && !studs.length) return null;
          return {
            parent_id: p.id, parent_name: p.name, phone: p.phone,
            students: studs.map((s) => s.name).sort().join(', ') || null,
            numbers: invs.map((i) => i.number).sort().join(', ') || null,
            total: round2(invs.reduce((s, i) => s + Number(i.total), 0)),
            paid: round2(invs.reduce((s, i) => s + Number(i.amount_paid), 0)),
            balance: round2(invs.reduce((s, i) => s + Number(i.balance), 0)),
            cnt: invs.length || null,
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.parent_name.toLowerCase().localeCompare(b.parent_name.toLowerCase()));
      return { rows };
    }
    // Reports: statement
    if (low.includes('as opening')) {
      const [parentId, from] = params;
      const invSum = db.invoices.filter((i) => i.parent_id === Number(parentId) && i.status !== 'void' && i.issue_date < from).reduce((s, i) => s + Number(i.total), 0);
      const paySum = db.payments.filter((p) => p.parent_id === Number(parentId) && p.status === 'valid' && p.payment_date < from).reduce((s, p) => s + Number(p.amount), 0);
      return { rows: [{ opening: round2(invSum - paySum) }] };
    }
    if (low.includes("'invoice' as type, number as ref")) {
      const [parentId, from, to] = params;
      const rows = db.invoices
        .filter((i) => i.parent_id === Number(parentId) && i.status !== 'void' && i.issue_date >= from && i.issue_date <= to)
        .map((i) => ({ date: i.issue_date, type: 'Invoice', ref: i.number, description: i.period_month ? i.period_month.slice(0, 7) : '', debit: i.total, credit: 0, id: i.id }));
      return { rows };
    }
    if (low.includes("'payment' as type, receipt_no as ref")) {
      const [parentId, from, to] = params;
      const rows = db.payments
        .filter((p) => p.parent_id === Number(parentId) && p.status === 'valid' && p.payment_date >= from && p.payment_date <= to)
        .map((p) => ({ date: p.payment_date, type: 'Payment', ref: p.receipt_no, description: p.method, debit: 0, credit: p.amount, id: p.id }));
      return { rows };
    }
    // Reports: enrolments summary
    if (low.includes('from products pr join enrolments e on e.product_id=pr.id and e.active')) {
      const rows = db.products
        .filter((pr) => pr.recurring)
        .map((pr) => {
          const enrs = db.enrolments.filter((e) => e.product_id === pr.id && e.active && (db.students.find((s) => s.id === e.student_id) || {}).status === 'active');
          if (!enrs.length) return null;
          return {
            product_id: pr.id, product: pr.name, category: pr.category,
            students: new Set(enrs.map((e) => e.student_id)).size,
            monthly_revenue: round2(enrs.reduce((s, e) => s + (pr.billing_type === 'hourly' ? Number(e.monthly_fee) * Number(e.hours_per_month || 0) : Number(e.monthly_fee)), 0)),
          };
        })
        .filter(Boolean)
        .sort((a, b) => b.students - a.students || a.product.localeCompare(b.product));
      return { rows };
    }

    console.warn('[mock-db] Unhandled query:', sql.slice(0, 140));
    return { rows: [] };
  }

  return {
    isMock: true,
    query,
    connect: async () => ({ query, release: () => {} }),
    end: async () => {},
  };
}

module.exports = { createMockDb };
