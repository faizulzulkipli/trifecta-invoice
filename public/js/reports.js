/* =====================================================================
   Reports
   ===================================================================== */
'use strict';

const REPORT_TABS = [
  ['status', 'Monthly fee status'],
  ['sales', 'Sales & collections'],
  ['collections', 'Payments received'],
  ['outstanding', 'Outstanding (aging)'],
  ['products', 'Revenue by subject'],
  ['enrolments', 'Enrolment summary'],
  ['statement', 'Parent statement'],
];
const yearStart = () => todayStr().slice(0, 4) + '-01-01';
const dateField = (id, label, val) => `<div><label class="fld">${label}</label><input class="inp" type="date" id="${id}" value="${esc(val)}"></div>`;

const REPORTS = {
  status: {
    title: 'Monthly fee status',
    filters: (p) => `<div><label class="fld">Month</label><input class="inp" type="month" id="rp_month" value="${esc(p.month || thisMonth())}"></div>`,
    async run() {
      const month = $('#rp_month').value || thisMonth();
      const d = await get('/reports/monthly-status?month=' + month);
      const sm = d.summary;
      const html = `<div class="card-pad row" style="gap:10px">
          <span class="badge paid">Paid ${sm.paid}</span><span class="badge partial">Partial ${sm.partial}</span><span class="badge unpaid">Unpaid ${sm.unpaid}</span><span class="badge inactive">Not billed ${sm.not_billed}</span>
          <span class="muted">Billed <b>${rm(sm.billed)}</b> · Collected <b>${rm(sm.collected)}</b> · Outstanding <b>${rm(sm.outstanding)}</b></span></div>` +
        table([
          { h: 'Parent', f: (r) => `<a href="#/parents/${r.parent_id}">${esc(r.parent_name)}</a>` },
          { h: 'Phone', f: (r) => esc(r.phone) },
          { h: 'Students', f: (r) => esc(r.students) },
          { h: 'Invoice', f: (r) => esc(r.numbers) },
          { h: 'Billed', cls: 'r', f: (r) => money(r.total) },
          { h: 'Paid', cls: 'r', f: (r) => money(r.paid) },
          { h: 'Balance', cls: 'r', f: (r) => money(r.balance) },
          { h: 'Status', f: (r) => statusBadge(r.status) },
        ], d.rows, { empty: 'No active parents to show.' });
      return { html, period: monthLabel(month), csv: { name: `fee-status-${month}.csv`, headers: ['Parent', 'Phone', 'Students', 'Invoice', 'Billed', 'Paid', 'Balance', 'Status'], rows: d.rows.map((r) => [r.parent_name, r.phone, r.students, r.numbers, r.total, r.paid, r.balance, r.status]) } };
    },
  },
  sales: {
    title: 'Sales & collections',
    filters: (p) => dateField('rp_from', 'From', p.from || yearStart()) + dateField('rp_to', 'To', p.to || todayStr()) +
      `<div><label class="fld">Group by</label><select class="inp" id="rp_group"><option value="month">Month</option><option value="day">Day</option></select></div>`,
    async run() {
      const from = $('#rp_from').value, to = $('#rp_to').value, group = $('#rp_group').value;
      const d = await get('/reports/sales' + qs({ from, to, group }));
      const sum = (k) => d.rows.reduce((s, r) => s + r[k], 0);
      const label = (r) => (group === 'month' ? monthLabel(r.period) : fmtDate(r.period));
      const html = table([
        { h: group === 'month' ? 'Month' : 'Date', f: label },
        { h: 'Invoices', cls: 'r', f: (r) => r.invoices },
        { h: 'Billed', cls: 'r', f: (r) => money(r.billed) },
        { h: 'Payments', cls: 'r', f: (r) => r.payments },
        { h: 'Collected', cls: 'r', f: (r) => money(r.collected) },
      ], d.rows, {
        empty: 'No activity in this period.',
        foot: `<tr><td>Total</td><td class="r">${sum('invoices')}</td><td class="r">${money(sum('billed'))}</td><td class="r">${sum('payments')}</td><td class="r">${money(sum('collected'))}</td></tr>`,
      });
      return { html, period: `${fmtDate(from)} - ${fmtDate(to)}`, csv: { name: `sales-${from}-to-${to}.csv`, headers: ['Period', 'Invoices', 'Billed', 'Payments', 'Collected'], rows: d.rows.map((r) => [r.period, r.invoices, r.billed, r.payments, r.collected]) } };
    },
  },
  collections: {
    title: 'Payments received',
    filters: (p) => dateField('rp_from', 'From', p.from || firstOfMonth()) + dateField('rp_to', 'To', p.to || todayStr()),
    async run() {
      const from = $('#rp_from').value, to = $('#rp_to').value;
      const d = await get('/reports/collections' + qs({ from, to }));
      const html = `<div class="card-pad row" style="gap:8px"><b>Total ${rm(d.total)}</b>${d.by_method.map((m) => `<span class="tag">${esc(methodLabel(m.method))}: ${money(m.amount)}</span>`).join('')}</div>` +
        table([
          { h: 'Date', f: (r) => fmtDate(r.payment_date) },
          { h: 'Receipt', f: (r) => `<a href="#/payments/${r.id}">${esc(r.receipt_no)}</a>` },
          { h: 'Parent', f: (r) => esc(r.parent_name) },
          { h: 'Method', f: (r) => esc(methodLabel(r.method)) },
          { h: 'Reference', f: (r) => esc(r.reference) },
          { h: 'Invoices', f: (r) => esc(r.invoices || 'Advance') },
          { h: 'Amount', cls: 'r', f: (r) => money(r.amount) },
        ], d.rows, { empty: 'No payments in this period.', foot: `<tr><td colspan="6">Total</td><td class="r">${money(d.total)}</td></tr>` });
      return { html, period: `${fmtDate(from)} - ${fmtDate(to)}`, csv: { name: `payments-${from}-to-${to}.csv`, headers: ['Date', 'Receipt', 'Parent', 'Method', 'Reference', 'Invoices', 'Amount'], rows: d.rows.map((r) => [r.payment_date, r.receipt_no, r.parent_name, methodLabel(r.method), r.reference, r.invoices || 'Advance', r.amount]) } };
    },
  },
  outstanding: {
    title: 'Outstanding fees (aging)',
    filters: (p) => dateField('rp_asof', 'As of', p.as_of || todayStr()),
    async run() {
      const asOf = $('#rp_asof').value;
      const d = await get('/reports/outstanding' + qs({ as_of: asOf }));
      const t = d.totals;
      const html = table([
        { h: 'Parent', f: (r) => `<a href="#/parents/${r.parent_id}">${esc(r.parent_name)}</a>` },
        { h: 'Phone', f: (r) => esc(r.phone) },
        { h: 'Invoices', cls: 'r', f: (r) => r.invoices },
        { h: 'Not yet due', cls: 'r', f: (r) => money(r.current) },
        { h: '1-30 days', cls: 'r', f: (r) => money(r.d1_30) },
        { h: '31-60 days', cls: 'r', f: (r) => money(r.d31_60) },
        { h: '61-90 days', cls: 'r', f: (r) => money(r.d61_90) },
        { h: '90+ days', cls: 'r', f: (r) => money(r.d90_plus) },
        { h: 'Total', cls: 'r', f: (r) => `<b>${money(r.total)}</b>` },
      ], d.rows, {
        empty: 'No outstanding fees. 🎉',
        foot: `<tr><td colspan="3">Total</td><td class="r">${money(t.current)}</td><td class="r">${money(t.d1_30)}</td><td class="r">${money(t.d31_60)}</td><td class="r">${money(t.d61_90)}</td><td class="r">${money(t.d90_plus)}</td><td class="r">${money(t.total)}</td></tr>`,
      });
      return { html, period: 'As of ' + fmtDate(asOf), csv: { name: `outstanding-${asOf}.csv`, headers: ['Parent', 'Phone', 'Invoices', 'Not yet due', '1-30', '31-60', '61-90', '90+', 'Total'], rows: d.rows.map((r) => [r.parent_name, r.phone, r.invoices, r.current, r.d1_30, r.d31_60, r.d61_90, r.d90_plus, r.total]) } };
    },
  },
  products: {
    title: 'Revenue by subject / item',
    filters: (p) => dateField('rp_from', 'From', p.from || yearStart()) + dateField('rp_to', 'To', p.to || todayStr()),
    async run() {
      const from = $('#rp_from').value, to = $('#rp_to').value;
      const d = await get('/reports/by-product' + qs({ from, to }));
      const html = table([
        { h: 'Subject / item', f: (r) => esc(r.product) },
        { h: 'Category', f: (r) => esc(CATEGORY_LABEL[r.category] || r.category) },
        { h: 'Qty billed', cls: 'r', f: (r) => r.qty },
        { h: 'Parents', cls: 'r', f: (r) => r.parents },
        { h: 'Revenue (billed)', cls: 'r', f: (r) => money(r.revenue) },
      ], d.rows, { empty: 'No invoices in this period.', foot: `<tr><td colspan="4">Total (before discounts)</td><td class="r">${money(d.total)}</td></tr>` });
      return { html, period: `${fmtDate(from)} - ${fmtDate(to)}`, csv: { name: `revenue-by-subject-${from}-to-${to}.csv`, headers: ['Subject', 'Category', 'Qty', 'Parents', 'Revenue'], rows: d.rows.map((r) => [r.product, r.category, r.qty, r.parents, r.revenue]) } };
    },
  },
  enrolments: {
    title: 'Enrolment summary',
    filters: () => '',
    async run() {
      const d = await get('/reports/enrolments');
      const html = table([
        { h: 'Subject', f: (r) => esc(r.product) },
        { h: 'Active students', cls: 'r', f: (r) => r.students },
        { h: 'Monthly fees', cls: 'r', f: (r) => money(r.monthly_revenue) },
      ], d.rows, { empty: 'No active enrolments.', foot: `<tr><td>Total enrolments</td><td class="r">${d.total_students}</td><td class="r">${money(d.total_monthly)}</td></tr>` });
      return { html, period: 'Active students today', csv: { name: 'enrolment-summary.csv', headers: ['Subject', 'Active students', 'Monthly fees'], rows: d.rows.map((r) => [r.product, r.students, r.monthly_revenue]) } };
    },
  },
  statement: {
    title: 'Parent statement',
    needsParents: true,
    filters: (p, parents) => `<div style="min-width:280px"><label class="fld">Parent</label>${parentPicker('rp_parent', parents, p.parent)}</div>` +
      dateField('rp_from', 'From', p.from || yearStart()) + dateField('rp_to', 'To', p.to || todayStr()),
    async run(parents) {
      const pid = parentPickerValue($('#rp_parent'), parents);
      if (!pid) return { html: '<div class="empty">Choose a parent to see their statement.</div>', period: '' };
      const from = $('#rp_from').value, to = $('#rp_to').value;
      const d = await get('/reports/statement' + qs({ parent_id: pid, from, to }));
      const html = `<div class="card-pad"><b>${esc(d.parent.name)}</b>${d.parent.phone ? ' · ' + esc(d.parent.phone) : ''}<div class="muted">Statement ${fmtDate(from)} - ${fmtDate(to)}</div></div>` +
        table([
          { h: 'Date', f: (r) => fmtDate(r.date) },
          { h: 'Type', f: (r) => r.type },
          { h: 'Reference', f: (r) => `<a href="#/${r.type === 'Invoice' ? 'invoices' : 'payments'}/${r.id}">${esc(r.ref)}</a>` },
          { h: 'Details', f: (r) => esc(r.type === 'Payment' ? methodLabel(r.description) : r.description) },
          { h: 'Charges', cls: 'r', f: (r) => (r.debit ? money(r.debit) : '') },
          { h: 'Payments', cls: 'r', f: (r) => (r.credit ? money(r.credit) : '') },
          { h: 'Balance', cls: 'r', f: (r) => money(r.balance) },
        ], d.rows, {
          empty: 'No transactions in this period.',
          foot: `<tr><td colspan="6">Opening balance ${money(d.opening)} · Closing balance</td><td class="r">${money(d.closing)}</td></tr>`,
        });
      return { html, period: `${d.parent.name}, ${fmtDate(from)} - ${fmtDate(to)}`, csv: { name: `statement-${d.parent.code || d.parent.id}.csv`, headers: ['Date', 'Type', 'Reference', 'Details', 'Charges', 'Payments', 'Balance'], rows: [['', '', '', 'Opening balance', '', '', d.opening], ...d.rows.map((r) => [r.date, r.type, r.ref, r.description, r.debit || '', r.credit || '', r.balance])] } };
    },
  },
};

route('/reports/(status|sales|collections|outstanding|products|enrolments|statement)', async ({ args, params, stale }) => {
  const key = args[0];
  const rep = REPORTS[key];
  const parents = rep.needsParents ? await get('/parents') : [];
  setView(`
    <div class="page-head no-print"><div><h2>Reports</h2><div class="sub">${esc(rep.title)}</div></div></div>
    <div class="tabs no-print">${REPORT_TABS.map(([k, l]) => `<a href="#/reports/${k}" class="${k === key ? 'active' : ''}">${l}</a>`).join('')}</div>
    <div class="card">
      <div class="filters no-print">${rep.filters(params, parents)}<div class="grow"></div>
        <button class="btn" id="rpCsv" disabled>Export CSV</button><button class="btn" id="rpPrint">Print</button></div>
      <div id="rout"><div class="empty">Loading…</div></div>
    </div>`);
  let csv = null;
  const go = async () => {
    try {
      const r = await rep.run(parents);
      if (stale()) return;
      $('#rout').innerHTML = `<div class="print-only" style="margin-bottom:8px"><b>${esc(state.settings.company_name)}</b> - ${esc(rep.title)}<br>${esc(r.period || '')}</div>${r.html}`;
      csv = r.csv || null;
      $('#rpCsv').disabled = !csv;
    } catch (e) { if (!stale()) $('#rout').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  };
  $$('.filters input, .filters select').forEach((el) => { el.addEventListener('change', go); });
  $('#rpCsv').onclick = () => csv && downloadCSV(csv.name, csv.headers, csv.rows);
  $('#rpPrint').onclick = () => window.print();
  go();
});
