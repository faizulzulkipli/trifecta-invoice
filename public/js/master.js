/* =====================================================================
   Master data: parents, students (+ enrolments), products, settings, users
   ===================================================================== */
'use strict';

const LEVELS = ['Pre-school', 'Standard 1', 'Standard 2', 'Standard 3', 'Standard 4', 'Standard 5', 'Standard 6', 'Form 1', 'Form 2', 'Form 3', 'Form 4', 'Form 5', 'Form 6'];
const fld = (label, inner, cls = '') => `<div class="${cls}"><label class="fld">${label}</label>${inner}</div>`;
const levelRank = (lv) => {
  const s = String(lv || '').trim();
  if (!s) return null;
  const i = LEVELS.findIndex((x) => x.toLowerCase() === s.toLowerCase());
  if (i >= 0) return i;
  const m = /^standard\s*(\d+)/i.exec(s);
  if (m) return 0.5 + Number(m[1]);
  const f = /^form\s*(\d+)/i.exec(s);
  if (f) return 6.5 + Number(f[1]);
  return 1000;
};

// ================================================================ parents
function parentModal(p, done) {
  const m = openModal({
    title: p ? 'Edit parent' : 'Add parent',
    body: `<div class="form-grid">
      ${fld('Parent / guardian name *', `<input class="inp" name="name" value="${esc(p && p.name)}">`, 'full')}
      ${fld('Phone (WhatsApp)', `<input class="inp" name="phone" placeholder="012-3456789" value="${esc(p && p.phone)}">`)}
      ${fld('Email', `<input class="inp" type="email" name="email" value="${esc(p && p.email)}">`)}
      ${fld('Address', `<textarea class="inp" name="address">${esc(p && p.address)}</textarea>`, 'full')}
      ${fld('IC no. (optional)', `<input class="inp" name="ic_no" value="${esc(p && p.ic_no)}">`)}
      ${fld('Status', `<select class="inp" name="active"><option value="true" ${!p || p.active ? 'selected' : ''}>Active</option><option value="false" ${p && !p.active ? 'selected' : ''}>Inactive</option></select>`)}
      ${fld('Notes', `<textarea class="inp" name="notes">${esc(p && p.notes)}</textarea>`, 'full')}
    </div>`,
    onSubmit: async (f) => {
      const body = { name: f.name.value, phone: f.phone.value, email: f.email.value, address: f.address.value, ic_no: f.ic_no.value, notes: f.notes.value, active: f.active.value === 'true' };
      const saved = p ? await put('/parents/' + p.id, body) : await post('/parents', body);
      toast(p ? 'Parent updated' : 'Parent added');
      done && done(saved);
    },
  });
  return m;
}

route('/parents', async () => {
  setView(`
    <div class="page-head"><div><h2>Parents</h2><div class="sub">Billing contacts. One parent can have several students.</div></div>
      <button class="btn primary" id="addBtn">+ Add parent</button></div>
    <div class="card"><div class="filters">
      <div class="search"><label class="fld">Search</label><input class="inp" id="fq" placeholder="Name, phone, email or code"></div>
      <div><label class="fld">Status</label><select class="inp" id="fa"><option value="">All</option><option value="true" selected>Active</option><option value="false">Inactive</option></select></div>
      <button class="btn" id="csv">Export CSV</button></div>
      <div id="list"><div class="empty">Loading…</div></div></div>`);
  let rows = [];
  const sort = { key: null, dir: 'asc' };
  const cols = [
    { h: 'Code', sort: 'code', f: (r) => esc(r.code) },
    { h: 'Name', sort: 'name', f: (r) => `<a href="#/parents/${r.id}">${esc(r.name)}</a>` },
    { h: 'Phone', sort: 'phone', f: (r) => esc(r.phone) },
    { h: 'Students', cls: 'r', sort: 'students_count', sortVal: (r) => num(r.students_count), f: (r) => r.students_count },
    { h: 'Outstanding', cls: 'r', sort: 'outstanding', sortVal: (r) => num(r.outstanding), f: (r) => (r.outstanding > 0 ? `<b style="color:var(--red)">${money(r.outstanding)}</b>` : money(0)) },
    { h: 'Status', sort: 'status', sortVal: (r) => statusText(r.active ? 'active' : 'inactive'), f: (r) => statusBadge(r.active ? 'active' : 'inactive') },
  ];
  let tbl = null;
  const load = async () => {
    rows = await get('/parents' + qs({ q: $('#fq').value, active: $('#fa').value }));
    tbl = sortableTable('#list', cols, rows, { state: sort, empty: 'No parents yet. Click “Add parent” to start.', href: (r) => `/parents/${r.id}` });
  };
  const run = () => load().catch((e) => { $('#list').innerHTML = `<div class="empty">${esc(e.message)}</div>`; });
  $('#fq').oninput = debounce(run); $('#fa').onchange = run;
  $('#addBtn').onclick = () => parentModal(null, (p) => { location.hash = '#/parents/' + p.id; });
  $('#csv').onclick = () => downloadCSV('parents.csv', ['Code', 'Name', 'Phone', 'Email', 'Address', 'Students', 'Outstanding', 'Status'],
    (tbl ? tbl.getSorted() : rows).map((r) => [r.code, r.name, r.phone, r.email, r.address, r.students_count, r.outstanding, r.active ? 'Active' : 'Inactive']));
  run();
});

route('/parents/(\\d+)', async ({ args }) => {
  const p = await get('/parents/' + args[0]);
  const wa = waLink(p.phone, `Hi ${p.name}, this is ${state.settings.company_name}.`);
  setView(`
    <div class="page-head"><div><div class="muted"><a href="#/parents">← Parents</a></div><h2>${esc(p.name)} ${statusBadge(p.active ? 'active' : 'inactive')}</h2>
      <div class="sub">${esc(p.code)}${p.phone ? ' · ' + esc(p.phone) : ''}${p.email ? ' · ' + esc(p.email) : ''}</div></div>
      <div class="row"><button class="btn" id="editBtn">Edit</button>
        ${wa ? `<a class="btn" href="${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
        <a class="btn" href="#/reports/statement?parent=${p.id}">Statement</a>
        <a class="btn" href="#/payments/new?parent=${p.id}">Record payment</a>
        <a class="btn primary" href="#/invoices/new?parent=${p.id}">New invoice</a></div></div>
    <div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">
      <div class="card kpi ${p.outstanding > 0 ? 'warn' : ''}"><div class="l">Outstanding</div><div class="v">${rm(p.outstanding)}</div></div>
      <div class="card kpi"><div class="l">Advance payment (unapplied)</div><div class="v">${rm(p.credit)}</div></div>
      <div class="card kpi"><div class="l">Students</div><div class="v">${p.students.filter((s) => s.status === 'active').length}</div><div class="s">active</div></div>
    </div>
    ${p.address || p.notes ? `<div class="card card-pad mb" style="white-space:pre-line">${p.address ? '<b>Address</b><br>' + esc(p.address) : ''}${p.notes ? '<br><br><b>Notes</b><br>' + esc(p.notes) : ''}</div>` : ''}
    <div class="card mb"><div class="card-head"><h3>Students &amp; subjects</h3><button class="btn sm primary" id="addStudent">+ Add student</button></div>
      <div id="parentStudents"></div></div>
    <div class="card"><div class="card-head"><h3>Recent invoices</h3></div>
      <div id="parentInvoices"></div></div>`);
  sortableTable('#parentStudents', [
    { h: 'Student', sort: 'name', f: (s) => esc(s.name) },
    { h: 'Level', sort: 'level', sortVal: (s) => levelRank(s.level), f: (s) => esc(s.level) },
    { h: 'Subjects', sort: 'subjects', sortVal: (s) => s.enrolments.map((e) => e.product_name).join(', '), f: (s) => (s.enrolments.length ? s.enrolments.map((e) => `<span class="tag">${esc(e.product_name)} · ${feeText(e)}</span>`).join('') : '<span class="muted">None</span>') },
    { h: 'Status', sort: 'status', sortVal: (s) => statusText(s.status), f: (s) => statusBadge(s.status) },
    { h: '', cls: 'r', f: (s) => `<button class="btn sm" data-subj="${s.id}">Subjects</button> <button class="btn sm" data-edit="${s.id}">Edit</button>` },
  ], p.students, {
    empty: 'No students yet.',
    onRender: (_rows, el) => {
      $$('[data-edit]', el).forEach((b) => { b.onclick = () => studentModal(p.students.find((s) => s.id === Number(b.dataset.edit)), p.id, () => navigate()); });
      $$('[data-subj]', el).forEach((b) => { b.onclick = () => enrolmentsModal(p.students.find((s) => s.id === Number(b.dataset.subj)), () => navigate()); });
    },
  });
  sortableTable('#parentInvoices', [
    { h: 'Invoice', sort: 'number', f: (r) => `<a href="#/invoices/${r.id}">${esc(r.number)}</a>` },
    { h: 'Period', sort: 'period_month', f: (r) => (r.period_month ? monthLabel(r.period_month) : '-') },
    { h: 'Due', sort: 'due_date', f: (r) => fmtDate(r.due_date) },
    { h: 'Total', cls: 'r', sort: 'total', sortVal: (r) => num(r.total), f: (r) => money(r.total) },
    { h: 'Balance', cls: 'r', sort: 'balance', sortVal: (r) => (r.status === 'void' ? null : num(r.balance)), f: (r) => money(r.balance) },
    { h: 'Status', sort: 'status', sortVal: (r) => statusText(r.status, r.status !== 'paid' && r.due_date < todayStr()), f: (r) => statusBadge(r.status, r.status !== 'paid' && r.due_date < todayStr()) },
  ], p.invoices, { empty: 'No invoices yet.', href: (r) => `/invoices/${r.id}` });
  $('#editBtn').onclick = () => parentModal(p, () => navigate());
  $('#addStudent').onclick = () => studentModal(null, p.id, () => navigate());
});

// ================================================================ students
async function studentModal(s, parentId, done) {
  const parents = await get('/parents' + qs({ active: 'true' }));
  const m = openModal({
    title: s ? 'Edit student' : 'Add student',
    body: `<div class="form-grid">
      ${fld('Parent *', parentPicker('stParent', parents, s ? s.parent_id : parentId), 'full')}
      ${fld('Student name *', `<input class="inp" name="name" value="${esc(s && s.name)}">`, 'full')}
      ${fld('School', `<input class="inp" name="school" value="${esc(s && s.school)}">`)}
      ${fld('Level', `<input class="inp" name="level" list="levels" value="${esc(s && s.level)}"><datalist id="levels">${LEVELS.map((l) => `<option value="${l}">`).join('')}</datalist>`)}
      ${fld('IC no. (optional)', `<input class="inp" name="ic_no" value="${esc(s && s.ic_no)}">`)}
      ${fld('Join date', `<input class="inp" type="date" name="join_date" value="${esc(s ? s.join_date : todayStr())}">`)}
      ${fld('Status', `<select class="inp" name="status">${['active', 'inactive', 'graduated'].map((x) => `<option value="${x}" ${s && s.status === x ? 'selected' : ''}>${x[0].toUpperCase() + x.slice(1)}</option>`).join('')}</select>`)}
      ${fld('Notes', `<textarea class="inp" name="notes">${esc(s && s.notes)}</textarea>`, 'full')}
    </div>`,
    onSubmit: async (f) => {
      const pid = parentPickerValue($('#stParent', f), parents);
      if (!pid) throw new Error('Please choose a parent from the list');
      const body = { parent_id: pid, name: f.name.value, school: f.school.value, level: f.level.value, ic_no: f.ic_no.value, join_date: f.join_date.value, status: f.status.value, notes: f.notes.value };
      const saved = s ? await put('/students/' + s.id, body) : await post('/students', body);
      toast(s ? 'Student updated' : 'Student added');
      done && done(saved);
    },
  });
  return m;
}

async function enrolmentsModal(student, done) {
  const products = (await get('/products?active=true')).filter((p) => p.recurring);
  const m = openModal({ title: `Subjects - ${student.name}`, size: 'wide', hideFooter: true, body: '<div id="enBody"><div class="empty">Loading…</div></div>' });
  const root = $('#enBody', m.el);
  const sort = { key: null, dir: 'asc' };
  const render = async () => {
    const rows = await get('/enrolments?student_id=' + student.id);
    root.innerHTML = `<div class="row between mb"><span class="muted">Monthly fees (and hourly rates x hours) are billed from active subjects.</span><button type="button" class="btn sm primary" id="enAdd">+ Add subject</button></div><div id="enTbl"></div>`;
    sortableTable($('#enTbl', root), [
      { h: 'Subject', sort: 'product_name', f: (r) => esc(r.product_name) },
      { h: 'Fee', cls: 'r', sort: 'monthly_fee', sortVal: (r) => num(r.monthly_fee), f: (r) => (r.billing_type === 'hourly' ? `${money(r.monthly_fee)} / hr${r.hours_per_month ? `<div class="muted" style="font-size:12.5px">usually ${Number(r.hours_per_month)} hrs/month</div>` : ''}` : money(r.monthly_fee)) },
      { h: 'Class time', sort: 'class_day', f: (r) => esc(r.class_day) },
      { h: 'Start', sort: 'start_date', f: (r) => fmtDate(r.start_date) },
      { h: 'End', sort: 'end_date', f: (r) => fmtDate(r.end_date) },
      { h: 'Status', sort: 'status', sortVal: (r) => statusText(r.active ? 'active' : 'inactive'), f: (r) => statusBadge(r.active ? 'active' : 'inactive') },
      { h: '', cls: 'r nowrap', f: (r) => `<button type="button" class="btn sm" data-e="${r.id}">Edit</button> <button type="button" class="btn sm danger" data-d="${r.id}">Remove</button>` },
    ], rows, {
      state: sort,
      empty: 'No subjects yet. Add the subjects this student attends.',
      onRender: (_r, el) => {
        $$('[data-e]', el).forEach((b) => { b.onclick = () => enrolForm(rows.find((r) => r.id === Number(b.dataset.e))); });
        $$('[data-d]', el).forEach((b) => {
          b.onclick = async () => {
            if (!(await confirmBox('Remove this subject from the student? Past invoices are not affected.', { okText: 'Remove', danger: true }))) return;
            try { await del('/enrolments/' + b.dataset.d); toast('Removed'); render(); } catch (e) { toast(e.message, true); }
          };
        });
      },
    });
    $('#enAdd', root).onclick = () => enrolForm(null);
  };
  function enrolForm(e) {
    const mm = openModal({
      title: e ? 'Edit subject' : 'Add subject',
      body: `<div class="form-grid">
        ${fld('Subject *', `<select class="inp" name="product_id" ${e ? 'disabled' : ''}>${products.map((p) => `<option value="${p.id}" data-price="${p.price}" data-type="${esc(p.billing_type)}" ${e && e.product_id === p.id ? 'selected' : ''}>${esc(p.name)}${p.billing_type === 'hourly' ? ' (by the hour)' : ''}</option>`).join('')}</select>`, 'full')}
        ${fld(`<span id="feeLbl">Monthly fee</span> (${esc(cur())}) *`, `<input class="inp" type="number" step="0.01" min="0" name="fee" value="${e ? e.monthly_fee : ''}">`)}
        <div class="fld-wrap" id="hrsWrap">${fld('Usual hours per month (optional)', `<input class="inp" type="number" step="0.5" min="0" max="744" name="hours" placeholder="e.g. 8" value="${e && e.hours_per_month != null ? Number(e.hours_per_month) : ''}">`)}</div>
        ${fld('Class day / time', `<input class="inp" name="class_day" placeholder="Sat 10:00-12:00" value="${esc(e && e.class_day)}">`)}
        ${fld('Start date', `<input class="inp" type="date" name="start_date" value="${esc(e ? e.start_date : todayStr())}">`)}
        ${fld('End date (optional)', `<input class="inp" type="date" name="end_date" value="${esc(e && e.end_date)}">`)}
        ${e ? fld('Status', `<select class="inp" name="active"><option value="true" ${e.active ? 'selected' : ''}>Active</option><option value="false" ${!e.active ? 'selected' : ''}>Inactive</option></select>`) : ''}
      </div>`,
      onSubmit: async (f) => {
        const body = { student_id: student.id, product_id: e ? e.product_id : Number(f.product_id.value), monthly_fee: num(f.fee.value), class_day: f.class_day.value, start_date: f.start_date.value, end_date: f.end_date.value || null, active: e ? f.active.value === 'true' : true, hours_per_month: f.hours.value === '' ? null : num(f.hours.value) };
        if (e) await put('/enrolments/' + e.id, body); else await post('/enrolments', body);
        toast('Saved'); render();
      },
    });
    const sel = mm.form.product_id;
    const isHourly = () => sel.selectedOptions[0] && sel.selectedOptions[0].dataset.type === 'hourly';
    const fill = () => {
      if (!e) mm.form.fee.value = Number(sel.selectedOptions[0].dataset.price).toFixed(2);
      document.getElementById('feeLbl').textContent = isHourly() ? 'Rate per hour' : 'Monthly fee';
      document.getElementById('hrsWrap').style.display = isHourly() ? '' : 'none';
    };
    sel.onchange = fill; fill();
  }
  const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { obs.disconnect(); done && done(); } });
  obs.observe(document.body, { childList: true });
  await render();
}

route('/students', async () => {
  setView(`
    <div class="page-head"><div><h2>Students</h2><div class="sub">Students, their parents and the subjects they attend</div></div>
      <button class="btn primary" id="addBtn">+ Add student</button></div>
    <div class="card"><div class="filters">
      <div class="search"><label class="fld">Search</label><input class="inp" id="fq" placeholder="Student, parent or school"></div>
      <div><label class="fld">Status</label><select class="inp" id="fs"><option value="">All</option><option value="active" selected>Active</option><option value="inactive">Inactive</option><option value="graduated">Graduated</option></select></div>
      <button class="btn" id="csv">Export CSV</button></div>
      <div id="list"><div class="empty">Loading…</div></div></div>`);
  let rows = [];
  const sort = { key: 'name', dir: 'asc' };
  const cols = [
    { h: 'Student', sort: 'name', f: (r) => esc(r.name) },
    { h: 'Parent', sort: 'parent_name', f: (r) => `<a href="#/parents/${r.parent_id}">${esc(r.parent_name)}</a>` },
    { h: 'Level', sort: 'level', sortVal: (r) => levelRank(r.level), f: (r) => esc(r.level) },
    { h: 'Subjects', sort: 'subjects', f: (r) => (r.subjects ? esc(r.subjects) : '<span class="muted">None</span>') },
    { h: 'Monthly fee', cls: 'r', sort: 'monthly_total', sortVal: (r) => num(r.monthly_total), f: (r) => money(r.monthly_total) },
    { h: 'Status', sort: 'status', sortVal: (r) => statusText(r.status), f: (r) => statusBadge(r.status) },
    { h: '', cls: 'r nowrap', f: (r) => `<button class="btn sm" data-subj="${r.id}">Subjects</button> <button class="btn sm" data-edit="${r.id}">Edit</button>` },
  ];
  let tbl = null;
  const load = async () => {
    rows = await get('/students' + qs({ q: $('#fq').value, status: $('#fs').value }));
    tbl = sortableTable('#list', cols, rows, {
      state: sort,
      empty: 'No students found.',
      onRender: (_r, el) => {
        $$('[data-edit]', el).forEach((b) => { b.onclick = () => studentModal(rows.find((s) => s.id === Number(b.dataset.edit)), null, load); });
        $$('[data-subj]', el).forEach((b) => { b.onclick = () => enrolmentsModal(rows.find((s) => s.id === Number(b.dataset.subj)), load); });
      },
    });
  };
  const run = () => load().catch((e) => { $('#list').innerHTML = `<div class="empty">${esc(e.message)}</div>`; });
  $('#fq').oninput = debounce(run); $('#fs').onchange = run;
  $('#addBtn').onclick = () => studentModal(null, null, run);
  $('#csv').onclick = () => downloadCSV('students.csv', ['Student', 'Parent', 'Parent phone', 'Level', 'School', 'Subjects', 'Monthly fee', 'Status'],
    (tbl ? tbl.getSorted() : rows).map((r) => [r.name, r.parent_name, r.parent_phone, r.level, r.school, r.subjects, r.monthly_total, r.status]));
  run();
});

// ================================================================ products
const feeText = (e) => (e.billing_type === 'hourly' ? `${money(e.monthly_fee)}/hr` : money(e.monthly_fee));
function productModal(p, done) {
  openModal({
    title: p ? 'Edit subject / fee' : 'Add subject / fee',
    body: `<div class="form-grid">
      ${fld('Name *', `<input class="inp" name="name" value="${esc(p && p.name)}" placeholder="e.g. Mathematics (Form 4)">`, 'full')}
      ${fld('Code', `<input class="inp" name="code" value="${esc(p && p.code)}" placeholder="MTH-4">`)}
      ${fld('Category', `<select class="inp" name="category">${Object.entries(CATEGORY_LABEL).map(([k, v]) => `<option value="${k}" ${p && p.category === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}
      ${fld(`<span id="priceLbl">Default price</span> (${esc(cur())})`, `<input class="inp" type="number" step="0.01" min="0" name="price" value="${p ? p.price : ''}">`)}
      ${fld('Billing', `<select class="inp" name="billing"><option value="monthly" ${!p || (p.recurring && p.billing_type !== 'hourly') ? 'selected' : ''}>Monthly fee (can be enrolled)</option><option value="hourly" ${p && p.billing_type === 'hourly' ? 'selected' : ''}>By the hour (can be enrolled)</option><option value="once" ${p && !p.recurring ? 'selected' : ''}>One-time item</option></select>`)}
      ${fld('Description', `<input class="inp" name="description" value="${esc(p && p.description)}">`, 'full')}
      ${fld('Status', `<select class="inp" name="active"><option value="true" ${!p || p.active ? 'selected' : ''}>Active</option><option value="false" ${p && !p.active ? 'selected' : ''}>Inactive</option></select>`)}
      ${p ? `<label class="check full"><input type="checkbox" name="applyAll" checked><span>If the price changes, also update students currently paying the old price (${esc(rm(p.price))}). Students with a different or discounted fee are not changed.</span></label>` : ''}
    </div>`,
    onSubmit: async (f) => {
      const body = { name: f.name.value, code: f.code.value, category: f.category.value, price: num(f.price.value), recurring: f.billing.value !== 'once', billing_type: f.billing.value === 'hourly' ? 'hourly' : 'monthly', description: f.description.value, active: f.active.value === 'true' };
      if (p) body.apply_to_enrolments = f.applyAll.checked;
      const saved = p ? await put('/products/' + p.id, body) : await post('/products', body);
      toast(saved && saved.enrolments_updated > 0 ? `Saved. ${saved.enrolments_updated} student fee(s) updated` : 'Saved'); done && done();
    },
  });
  const pm = document.querySelector('.modal select[name="billing"]');
  const setLbl = () => { const l = document.getElementById('priceLbl'); if (l && pm) l.textContent = pm.value === 'hourly' ? 'Rate per hour' : 'Default price'; };
  if (pm) { pm.onchange = setLbl; setLbl(); }
}

route('/products', async () => {
  setView(`
    <div class="page-head"><div><h2>Subjects &amp; Fees</h2><div class="sub">Products you bill for: monthly subject fees, registration, materials, exams</div></div>
      <button class="btn primary" id="addBtn">+ Add subject / fee</button></div>
    <div class="card"><div class="filters">
      <div class="search"><label class="fld">Search</label><input class="inp" id="fq" placeholder="Name or code"></div>
      <div><label class="fld">Category</label><select class="inp" id="fc"><option value="">All</option>${Object.entries(CATEGORY_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div></div>
      <div id="list"><div class="empty">Loading…</div></div></div>`);
  let rows = [];
  const sort = { key: null, dir: 'asc' };
  const billingLabel = (r) => (!r.recurring ? 'One-time' : r.billing_type === 'hourly' ? 'By the hour' : 'Monthly');
  const cols = [
    { h: 'Code', sort: 'code', f: (r) => esc(r.code) },
    { h: 'Name', sort: 'name', f: (r) => `<b>${esc(r.name)}</b>${r.description ? `<div class="muted" style="font-size:12.5px">${esc(r.description)}</div>` : ''}` },
    { h: 'Category', sort: 'category', sortVal: (r) => CATEGORY_LABEL[r.category] || r.category, f: (r) => esc(CATEGORY_LABEL[r.category]) },
    { h: 'Billing', sort: 'billing', sortVal: billingLabel, f: billingLabel },
    { h: 'Price', cls: 'r', sort: 'price', sortVal: (r) => num(r.price), f: (r) => (r.billing_type === 'hourly' ? `${money(r.price)} / hr` : money(r.price)) },
    { h: 'Status', sort: 'status', sortVal: (r) => statusText(r.active ? 'active' : 'inactive'), f: (r) => statusBadge(r.active ? 'active' : 'inactive') },
    { h: '', cls: 'r nowrap', f: (r) => `<button class="btn sm" data-e="${r.id}">Edit</button> <button class="btn sm danger" data-d="${r.id}">Delete</button>` },
  ];
  const load = async () => {
    rows = await get('/products' + qs({ q: $('#fq').value, category: $('#fc').value }));
    sortableTable('#list', cols, rows, {
      state: sort,
      empty: 'No products yet.',
      onRender: (_r, el) => {
        $$('[data-e]', el).forEach((b) => { b.onclick = () => productModal(rows.find((r) => r.id === Number(b.dataset.e)), load); });
        $$('[data-d]', el).forEach((b) => {
          b.onclick = async () => {
            if (!(await confirmBox('Delete this item?', { okText: 'Delete', danger: true }))) return;
            try { await del('/products/' + b.dataset.d); toast('Deleted'); load(); } catch (e) { toast(e.message, true); }
          };
        });
      },
    });
  };
  const run = () => load().catch((e) => { $('#list').innerHTML = `<div class="empty">${esc(e.message)}</div>`; });
  $('#fq').oninput = debounce(run); $('#fc').onchange = run;
  $('#addBtn').onclick = () => productModal(null, run);
  run();
});

// ================================================================ settings (admin)
route('/settings', async () => {
  const s = await get('/settings');
  const t = (name, label, extra = '') => fld(label, `<input class="inp" name="${name}" value="${esc(s[name])}" ${extra}>`);
  setView(`
    <div class="page-head"><div><h2>Company Settings</h2><div class="sub">Shown on invoices and receipts</div></div></div>
    <form class="card" id="setForm" novalidate><div class="card-pad">
      <div id="formErr" class="alert-err hidden"></div>
      <h3 class="mb">Centre details</h3>
      <div class="form-grid">
        ${t('company_name', 'Centre name *')}${t('reg_no', 'Registration no. (SSM)')}
        ${fld('Address', `<textarea class="inp" name="address">${esc(s.address)}</textarea>`, 'full')}
        ${t('phone', 'Phone')}${t('email', 'Email')}${t('website', 'Website')}${t('currency', 'Currency label')}
      </div>
      <h3 class="mt mb">Bank details (printed on unpaid invoices)</h3>
      <div class="form-grid three">${t('bank_name', 'Bank')}${t('bank_account_no', 'Account no.')}${t('bank_account_name', 'Account name')}</div>
      <h3 class="mt mb">Numbering &amp; terms</h3>
      <div class="form-grid three">
        ${t('invoice_prefix', 'Invoice prefix')}${t('receipt_prefix', 'Receipt prefix')}
        ${fld('Print size', `<select class="inp" name="print_size"><option value="A5" ${s.print_size === 'A5' ? 'selected' : ''}>A5 (half page)</option><option value="A4" ${s.print_size === 'A4' ? 'selected' : ''}>A4</option></select>`)}
        ${fld('Next invoice number', `<input class="inp" type="number" min="1" name="next_invoice_no" value="${s.next_invoice_no}">`)}
        ${fld('Next receipt number', `<input class="inp" type="number" min="1" name="next_receipt_no" value="${s.next_receipt_no}">`)}
        ${fld('Default payment terms (days)', `<input class="inp" type="number" min="1" name="payment_terms_days" value="${s.payment_terms_days}">`)}
        ${fld('Monthly invoices due on day', `<input class="inp" type="number" min="1" max="28" name="default_due_day" value="${s.default_due_day}">`)}
      </div>
      <h3 class="mt mb">Payment QR (printed on unpaid invoices)</h3>
      <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">
        <img id="qrPrev" src="${esc(s.payment_qr || '/img/payment-qr.jpg')}" alt="QR" style="width:110px;border:1px solid var(--line);border-radius:6px">
        <div><input type="file" id="qrFile" accept="image/png,image/jpeg"><div class="sub" style="margin-top:4px">Upload your DuitNow / bank QR (PNG or JPG). It is shrunk automatically.</div>
        <button class="btn" type="button" id="qrReset" style="margin-top:6px">Use default QR</button></div>
      </div>
      ${fld('Invoice footer text', `<textarea class="inp" name="invoice_footer">${esc(s.invoice_footer)}</textarea>`, 'mt')}
    </div>
    <div class="modal-foot" style="border-radius:0 0 10px 10px"><button class="btn primary" type="submit" id="saveBtn">Save settings</button></div></form>`);
  let qrData = null; // null = unchanged
  $('#qrFile').onchange = (ev) => {
    const file = ev.target.files[0]; if (!file) return;
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 420 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      qrData = c.toDataURL('image/jpeg', 0.9); $('#qrPrev').src = qrData; URL.revokeObjectURL(url);
    };
    img.onerror = () => { toast('That file is not a readable image'); };
    img.src = url;
  };
  $('#qrReset').onclick = () => { qrData = ''; $('#qrPrev').src = '/img/payment-qr.jpg'; $('#qrFile').value = ''; };
  $('#setForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target; const err = $('#formErr'); err.classList.add('hidden');
    const btn = $('#saveBtn'); btn.disabled = true;
    try {
      const body = {};
      ['company_name', 'reg_no', 'address', 'phone', 'email', 'website', 'currency', 'bank_name', 'bank_account_no', 'bank_account_name', 'invoice_prefix', 'receipt_prefix', 'print_size', 'next_invoice_no', 'next_receipt_no', 'payment_terms_days', 'default_due_day', 'invoice_footer']
        .forEach((k) => { body[k] = f[k].value; });
      if (qrData !== null) body.payment_qr = qrData;
      state.settings = await put('/settings', body);
      applyPageStyle();
      document.title = `${state.settings.company_name} - Invoice System`;
      $('.sb-brand b').textContent = state.settings.company_name;
      toast('Settings saved');
    } catch (ex) { err.textContent = ex.message; err.classList.remove('hidden'); }
    btn.disabled = false;
  };
}, { admin: true });

// ================================================================ users (admin)
function userModal(u, done) {
  openModal({
    title: u ? 'Edit user' : 'Add user',
    body: `<div class="form-grid">
      ${fld('Name *', `<input class="inp" name="name" value="${esc(u && u.name)}">`, 'full')}
      ${fld('Email *', `<input class="inp" type="email" name="email" value="${esc(u && u.email)}" ${u ? 'disabled' : ''}>`, 'full')}
      ${fld('Role', `<select class="inp" name="role"><option value="staff" ${u && u.role === 'staff' ? 'selected' : ''}>Staff (front desk)</option><option value="admin" ${u && u.role === 'admin' ? 'selected' : ''}>Admin</option></select>`)}
      ${u ? fld('Status', `<select class="inp" name="active"><option value="true" ${u.active ? 'selected' : ''}>Active</option><option value="false" ${!u.active ? 'selected' : ''}>Disabled</option></select>`) : '<div></div>'}
      ${fld(u ? 'New password (leave blank to keep)' : 'Password * (min 8 characters)', '<input class="inp" type="password" name="password" autocomplete="new-password">', 'full')}
    </div>`,
    onSubmit: async (f) => {
      if (u) {
        const body = { name: f.name.value, role: f.role.value, active: f.active.value === 'true' };
        if (f.password.value) body.password = f.password.value;
        await put('/users/' + u.id, body);
      } else {
        await post('/users', { name: f.name.value, email: f.email.value, role: f.role.value, password: f.password.value });
      }
      toast('Saved'); done && done();
    },
  });
}
route('/users', async () => {
  setView(`<div class="page-head"><div><h2>Users</h2><div class="sub">Staff who can sign in</div></div><button class="btn primary" id="addBtn">+ Add user</button></div>
    <div class="card"><div id="list"><div class="empty">Loading…</div></div></div>`);
  const sort = { key: null, dir: 'asc' };
  const load = async () => {
    const rows = await get('/users');
    sortableTable('#list', [
      { h: 'Name', sort: 'name', f: (r) => esc(r.name) },
      { h: 'Email', sort: 'email', f: (r) => esc(r.email) },
      { h: 'Role', sort: 'role', sortVal: (r) => (r.role === 'admin' ? 'Admin' : 'Staff'), f: (r) => (r.role === 'admin' ? 'Admin' : 'Staff') },
      { h: 'Status', sort: 'status', sortVal: (r) => statusText(r.active ? 'active' : 'inactive'), f: (r) => statusBadge(r.active ? 'active' : 'inactive') },
      { h: '', cls: 'r', f: (r) => `<button class="btn sm" data-e="${r.id}">Edit</button>` },
    ], rows, {
      state: sort,
      onRender: (_r, el) => {
        $$('[data-e]', el).forEach((b) => { b.onclick = () => userModal(rows.find((r) => r.id === Number(b.dataset.e)), load); });
      },
    });
  };
  $('#addBtn').onclick = () => userModal(null, load);
  load().catch((e) => { $('#list').innerHTML = `<div class="empty">${esc(e.message)}</div>`; });
}, { admin: true });

// ================================================================ activity log (admin)
route('/activity', async () => {
  setView(`<div class="page-head"><div><h2>Activity Log</h2><div class="sub">Every change and sign-in, with who did it. Latest 300.</div></div></div>
    <div class="card"><div id="list"><div class="empty">Loading…</div></div></div>`);
  try {
    const rows = await get('/audit?limit=300');
    const whatText = (r) => {
      const m = { POST: 'Created / action', PUT: 'Changed', DELETE: 'Deleted' }[r.action];
      return (m || r.action || '') + (r.path ? ' ' + r.path.replace('/api/', '') : '');
    };
    const what = (r) => {
      const m = { POST: 'Created / action', PUT: 'Changed', DELETE: 'Deleted' }[r.action];
      return esc(m || r.action) + (r.path ? ` <span class="muted">${esc(r.path.replace('/api/', ''))}</span>` : '');
    };
    sortableTable('#list', [
      { h: 'When', sort: 'at', sortVal: (r) => Date.parse(r.at) || 0, f: (r) => esc(new Date(r.at).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' })) },
      { h: 'User', sort: 'user_email', f: (r) => esc(r.user_email) },
      { h: 'What', sort: 'what', sortVal: whatText, f: what },
      { h: 'Result', sort: 'status', sortVal: (r) => (r.status == null || r.status === '' ? null : num(r.status)), f: (r) => (r.status >= 400 ? `<span style="color:var(--red)">${esc(r.status)}</span>` : esc(r.status || '')) },
      { h: 'IP', sort: 'ip', f: (r) => esc(r.ip) },
    ], rows, { empty: 'Nothing recorded yet.' });
  } catch (e) { $('#list').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
}, { admin: true });
