/* =====================================================================
   Core: state, api, helpers, modal, router, layout, login
   ===================================================================== */
'use strict';

const state = { token: localStorage.getItem('tf_token') || '', user: null, settings: null };
const routes = [];
let navToken = 0;

// ---------------------------------------------------------------- helpers
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const money = (n) => Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cur = () => (state.settings && state.settings.currency) || 'RM';
const rm = (n) => `${cur()} ${money(n)}`;
const fmtDate = (d) => { if (!d) return ''; const s = String(d).slice(0, 10); const [y, m, dd] = s.split('-'); return `${dd}/${m}/${y}`; };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (ym) => { if (!ym) return ''; const [y, m] = String(ym).slice(0, 7).split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
const todayStr = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());
const thisMonth = () => todayStr().slice(0, 7);
const firstOfMonth = () => thisMonth() + '-01';
const METHOD_LABEL = { cash: 'Cash', bank_transfer: 'Bank transfer', duitnow: 'DuitNow QR', online_banking: 'Online banking / FPX', cheque: 'Cheque', card: 'Card', ewallet: 'E-wallet', other: 'Other' };
const methodLabel = (m) => METHOD_LABEL[m] || m;
const CATEGORY_LABEL = { subject: 'Subject', registration: 'Registration', material: 'Material', exam: 'Exam', other: 'Other' };

function statusText(s, overdue) {
  if (overdue && (s === 'unpaid' || s === 'partial')) return 'Overdue';
  return { unpaid: 'Unpaid', partial: 'Partial', paid: 'Paid', void: 'Void', valid: 'Valid', active: 'Active', inactive: 'Inactive', graduated: 'Graduated', not_billed: 'Not billed' }[s] || String(s || '');
}

function statusBadge(s, overdue) {
  if (overdue && (s === 'unpaid' || s === 'partial')) return '<span class="badge overdue">Overdue</span>';
  return `<span class="badge ${esc(s)}">${esc(statusText(s, overdue))}</span>`;
}

const icons = {
  dash: '<path d="M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>',
  inv: '<path d="M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h8"/>',
  pay: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
  bill: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 10h18M8 2v4M16 2v4"/>',
  parent: '<circle cx="9" cy="8" r="3.5"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M17 5a3.5 3.5 0 010 7M22 21c0-3-2-5-4-5.5"/>',
  student: '<path d="M2 9l10-5 10 5-10 5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5"/>',
  prod: '<path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>',
  rep: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  set: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 00-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 00-2-1.2L14 3h-4l-.6 2.6a7 7 0 00-2 1.2l-2.3-.9-2 3.4 2 1.5a7 7 0 000 2.4l-2 1.5 2 3.4 2.3-.9a7 7 0 002 1.2L10 21h4l.6-2.6a7 7 0 002-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  log: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  bell: '<path d="M18 8a6 6 0 10-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M13.7 21a2 2 0 01-3.4 0"/>',
  chev: '<path d="M6 9l6 6 6-6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  alert: '<path d="M12 3l10 17H2zM12 9v5M12 17h.01"/>',
  alertCirc: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>',
  checkCirc: '<circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  wallet: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M16 12h.01M2 10h20"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[k]}</svg>`;

// ---------------------------------------------------------------- api
async function api(method, url, body) {
  const navAtStart = navToken;
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (state.token) opts.headers.Authorization = 'Bearer ' + state.token;
  if (body !== undefined) opts.body = JSON.stringify(body);
  let r;
  try { r = await fetch('/api' + url, opts); } catch (e) { throw new Error('Cannot reach the server. Check your connection.'); }
  let data = null;
  try { data = await r.json(); } catch (e) { /* no body */ }
  if (r.status === 503 && data && data.setup_required && !url.startsWith('/setup/')) { setTimeout(boot, 0); throw new Error(data.error); }
  if (r.status === 401 && !url.startsWith('/auth/login')) { logout(true); throw new Error((data && data.error) || 'Please sign in again'); }
  // The user moved to another page while this read was loading: drop the late answer so it cannot overwrite the newer page.
  if (method === 'GET' && navAtStart !== navToken) return new Promise(() => {});
  if (!r.ok) throw new Error((data && data.error) || 'Request failed (' + r.status + ')');
  return data;
}
const get = (u) => api('GET', u);
const post = (u, b) => api('POST', u, b || {});
const put = (u, b) => api('PUT', u, b || {});
const del = (u) => api('DELETE', u);
const qs = (o) => { const p = new URLSearchParams(); Object.entries(o).forEach(([k, v]) => { if (v !== '' && v !== undefined && v !== null) p.set(k, v); }); const s = p.toString(); return s ? '?' + s : ''; };

// ---------------------------------------------------------------- ui: toast / modal / confirm
function toast(msg, isErr) {
  const el = document.createElement('div');
  el.className = 'toast' + (isErr ? ' err' : '');
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), isErr ? 5000 : 2800);
}

function openModal({ title, body, size = '', submitText = 'Save', onSubmit, hideFooter = false, cancelText = 'Cancel', danger = false }) {
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `<form class="modal ${size}" novalidate>
    <div class="modal-head"><h3>${esc(title)}</h3><button type="button" class="modal-x" aria-label="Close">&times;</button></div>
    <div class="modal-body"><div class="alert-err hidden" data-err></div>${body}</div>
    ${hideFooter ? '' : `<div class="modal-foot"><button type="button" class="btn" data-cancel>${esc(cancelText)}</button><button type="submit" class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(submitText)}</button></div>`}
  </form>`;
  document.body.appendChild(ov);
  const form = $('form', ov);
  const close = () => ov.remove();
  const showErr = (m) => { const e = $('[data-err]', ov); e.textContent = m; e.classList.remove('hidden'); e.scrollIntoView({ block: 'nearest' }); };
  $('.modal-x', ov).onclick = close;
  const cancel = $('[data-cancel]', ov); if (cancel) cancel.onclick = close;
  ov.addEventListener('mousedown', (e) => { if (e.target === ov && hideFooter) close(); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!onSubmit) return close();
    const ok = $('[data-ok]', ov);
    ok.disabled = true;
    try {
      const keep = await onSubmit(form, close);
      if (keep !== false) close();
    } catch (err) { showErr(err.message); ok.disabled = false; }
  });
  const first = $('input:not([type=hidden]):not([disabled]), select, textarea', form);
  if (first) setTimeout(() => first.focus(), 30);
  return { el: ov, form, close, showErr };
}

function confirmBox(message, { okText = 'Confirm', danger = false, title = 'Please confirm' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const m = openModal({
      title, size: 'sm', submitText: okText, danger, body: `<p style="margin:0">${esc(message)}</p>`,
      onSubmit: () => { done = true; resolve(true); },
    });
    const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { obs.disconnect(); if (!done) resolve(false); } });
    obs.observe(document.body, { childList: true });
  });
}

// ---------------------------------------------------------------- ui: tables / csv / pickers
function sortRows(rows, sort, cols) {
  if (!sort || !sort.key) return rows;
  const col = cols.find((c) => c.sort === sort.key);
  if (!col) return rows;
  const mul = sort.dir === 'desc' ? -1 : 1;
  const isEmpty = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (typeof v === 'number' && !Number.isFinite(v));
  const getVal = col.sortVal ? col.sortVal : (r) => r[col.sort];
  return rows.map((r, i) => ({ r, i, v: getVal(r) })).sort((a, b) => {
    const ea = isEmpty(a.v), eb = isEmpty(b.v);
    if (ea && eb) return a.i - b.i;
    if (ea) return 1;
    if (eb) return -1;
    let c;
    if (typeof a.v === 'number' && typeof b.v === 'number') c = a.v - b.v;
    else c = String(a.v).trim().localeCompare(String(b.v).trim(), undefined, { sensitivity: 'base', numeric: true });
    if (c !== 0) return c * mul;
    return a.i - b.i;
  }).map((x) => x.r);
}

function sortableTable(target, cols, rows, opts = {}) {
  const el = typeof target === 'string' ? $(target) : target;
  const sort = opts.state || (opts.defaultSort ? { ...opts.defaultSort } : { key: null, dir: 'asc' });
  let current = rows;
  const getSorted = () => sortRows(current, sort, cols);
  const render = () => {
    if (!el) return;
    const sorted = getSorted();
    if (opts.beforeRender) opts.beforeRender(sorted);
    const foot = typeof opts.foot === 'function' ? opts.foot(sorted) : opts.foot;
    el.innerHTML = table(cols, sorted, { ...opts, sort, foot });
    const toggle = (key) => {
      if (sort.key === key) sort.dir = sort.dir === 'asc' ? 'desc' : 'asc';
      else { sort.key = key; sort.dir = 'asc'; }
      render();
    };
    $$('th[data-sort]', el).forEach((th) => {
      th.onclick = () => toggle(th.dataset.sort);
      th.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(th.dataset.sort); } };
    });
    if (opts.onRender) opts.onRender(sorted, el);
  };
  render();
  return {
    getSorted,
    getSort: () => ({ ...sort }),
    setRows: (next) => { current = next; render(); },
    render,
  };
}

function table(cols, rows, opts = {}) {
  if (!rows.length) return `<div class="empty">${esc(opts.empty || 'Nothing to show yet.')}</div>`;
  const sort = opts.sort || null;
  const head = cols.map((c) => {
    if (!c.sort || !sort) return `<th class="${c.cls || ''}">${esc(c.h)}</th>`;
    const active = sort.key === c.sort;
    const aria = active ? (sort.dir === 'desc' ? 'descending' : 'ascending') : 'none';
    const arrow = active ? (sort.dir === 'desc' ? '▼' : '▲') : '↕';
    return `<th class="${c.cls || ''} sortable${active ? ' sorted' : ''}" data-sort="${esc(c.sort)}" aria-sort="${aria}" tabindex="0">${esc(c.h)}<span class="sort-ind" aria-hidden="true">${arrow}</span></th>`;
  }).join('');
  const body = rows.map((r) => {
    const href = opts.href ? opts.href(r) : '';
    return `<tr ${href ? `data-href="${esc(href)}"` : ''}>${cols.map((c) => `<td class="${c.cls || ''}">${c.f(r)}</td>`).join('')}</tr>`;
  }).join('');
  const foot = opts.foot ? `<tfoot>${opts.foot}</tfoot>` : '';
  return `<div class="table-wrap"><table class="t"><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table></div>`;
}

function downloadCSV(filename, headers, rows) {
  const cell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const csv = '﻿' + [headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const parentLabel = (p) => `${p.code ? p.code + ' · ' : ''}${p.name}`;
function parentPicker(id, parents, selectedId, disabled) {
  const sel = parents.find((p) => String(p.id) === String(selectedId));
  return `<input id="${id}" class="inp" list="${id}-dl" autocomplete="off" placeholder="Type name or code to search…" value="${esc(sel ? parentLabel(sel) : '')}" ${disabled ? 'disabled' : ''}>
    <datalist id="${id}-dl">${parents.map((p) => `<option value="${esc(parentLabel(p))}"></option>`).join('')}</datalist>`;
}
function parentPickerValue(input, parents) {
  const v = input.value.trim().toLowerCase();
  const p = parents.find((x) => parentLabel(x).toLowerCase() === v) || parents.filter((x) => x.name.toLowerCase() === v).length === 1 && parents.find((x) => x.name.toLowerCase() === v);
  return p ? p.id : null;
}

function waLink(phone, text) {
  let d = String(phone || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('0')) d = '60' + d.slice(1);
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}

function daysBetween(from, to) {
  if (!from || !to) return 0;
  const [y1, m1, d1] = String(from).slice(0, 10).split('-').map(Number);
  const [y2, m2, d2] = String(to).slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

function invoiceMessage(inv, settings) {
  const s = settings || state.settings || {};
  const currency = s.currency || 'RM';
  const amt = (n) => `${currency} ${money(n)}`;
  const days = (inv.status === 'unpaid' || inv.status === 'partial') ? daysBetween(inv.due_date, todayStr()) : 0;
  const month = inv.period_month ? ` (${monthLabel(inv.period_month)} tuition)` : '';
  const bank = s.bank_account_no ? `${s.bank_name} ${s.bank_account_no} (${s.bank_account_name})` : '';
  const due = fmtDate(inv.due_date);
  const dayText = `${days} ${days === 1 ? 'day' : 'days'}`;

  if (days <= 0) {
    return `Hi ${inv.parent_name}, this is ${s.company_name}. Invoice ${inv.number}${month}: total ${amt(inv.total)}, balance ${amt(inv.balance)}, due ${due}.${bank ? ` Payment to ${bank}.` : ''} Thank you.`;
  }
  if (days <= 7) {
    return `Hi ${inv.parent_name}, this is ${s.company_name}. This is a friendly reminder that invoice ${inv.number}${month} of ${amt(inv.balance)} was due on ${due} and is now ${dayText} overdue. Kindly make payment${bank ? ` to: ${bank}` : ''} at your earliest convenience. If you have already paid, please send us the proof of payment. Thank you.`;
  }
  if (days <= 21) {
    return `Dear ${inv.parent_name}, our records show invoice ${inv.number}${month} for ${amt(inv.balance)} is now ${days} days overdue (due ${due}). Please settle the payment within 3 days${bank ? ` to: ${bank}` : ''}. Please contact us if there is a problem with payment. - ${s.company_name}`;
  }
  return `FINAL NOTICE - Dear ${inv.parent_name}, invoice ${inv.number}${month} for ${amt(inv.balance)} has been overdue for ${days} days (due ${due}). Payment must be received within 3 days${bank ? ` to: ${bank}` : ''}. Please contact us immediately if you need to discuss this. - ${s.company_name}`;
}

function applyPageStyle() {
  const size = (state.settings && state.settings.print_size) || 'A5';
  $('#pagestyle').textContent = `@page { size: ${size}; margin: 8mm; }`;
}

// ---------------------------------------------------------------- router
function route(pattern, handler, { admin = false } = {}) { routes.push({ re: new RegExp('^' + pattern + '$'), handler, admin }); }

function setView(html) { $('#view').innerHTML = html; window.scrollTo(0, 0); }

async function navigate() {
  if (!state.token) return showLogin();
  const my = ++navToken;
  const hash = (location.hash || '#/dashboard').slice(1);
  const [pathRaw, query] = hash.split('?');
  const path = pathRaw.replace(/\/+$/, '') || '/dashboard';
  const params = Object.fromEntries(new URLSearchParams(query || ''));
  $$('.nav a').forEach((a) => {
    const base = a.getAttribute('href').slice(1).split('?')[0];
    a.classList.toggle('active', path === base || (base !== '/dashboard' && path.startsWith(base + '/')) || (base === '/reports/status' && path.startsWith('/reports')));
  });
  $('#sidebar').classList.remove('open');
  for (const r of routes) {
    const m = path.match(r.re);
    if (!m) continue;
    if (r.admin && state.user.role !== 'admin') { setView('<div class="card card-pad">Admin access required.</div>'); return; }
    setView('<div class="empty">Loading…</div>');
    try { await r.handler({ args: m.slice(1), params, stale: () => my !== navToken }); }
    catch (e) { if (my === navToken) setView(`<div class="card card-pad"><div class="alert-err">${esc(e.message)}</div><a class="btn" href="#/dashboard">Back to dashboard</a></div>`); }
    return;
  }
  setView('<div class="card card-pad">Page not found. <a href="#/dashboard">Go to dashboard</a></div>');
}

// ---------------------------------------------------------------- layout
let shellBound = false;
let shellAlerts = { open_count: 0, overdue_count: 0, unbilled_parents: 0, month: '' };

function updateShellBadges(d) {
  if (d) {
    shellAlerts = {
      open_count: Number(d.open_count || 0),
      overdue_count: Number(d.overdue_count || 0),
      unbilled_parents: Number(d.unbilled_parents || 0),
      month: d.month || thisMonth(),
    };
  }
  const invCount = $('#navInvCount');
  if (invCount) {
    invCount.textContent = shellAlerts.open_count;
    invCount.classList.toggle('hidden', shellAlerts.open_count <= 0);
  }
  const billDot = $('#navBillDot');
  if (billDot) billDot.classList.toggle('hidden', shellAlerts.unbilled_parents <= 0);
  const bellDot = $('#bellDot');
  if (bellDot) bellDot.classList.toggle('hidden', (shellAlerts.overdue_count + shellAlerts.unbilled_parents) <= 0);
  const bellPop = $('#bellPopBody');
  if (bellPop) {
    const items = [];
    if (shellAlerts.unbilled_parents > 0) {
      items.push(`<a class="pop-item" href="#/billing?month=${esc(shellAlerts.month)}"><span>${shellAlerts.unbilled_parents} parent${shellAlerts.unbilled_parents === 1 ? '' : 's'} unbilled</span><span class="kpi-pill neutral">${esc(monthLabel(shellAlerts.month))}</span></a>`);
    }
    if (shellAlerts.overdue_count > 0) {
      items.push(`<a class="pop-item" href="#/invoices?status=overdue"><span>${shellAlerts.overdue_count} overdue invoice${shellAlerts.overdue_count === 1 ? '' : 's'}</span><span class="kpi-pill rose">Action</span></a>`);
    }
    bellPop.innerHTML = items.length ? items.join('') : '<div class="pop-empty">All caught up. No billing alerts.</div>';
  }
}

async function fetchShellMeta() {
  try {
    const d = await get('/reports/dashboard');
    updateShellBadges(d);
  } catch (e) { /* quiet background sync */ }
}

function shell() {
  const admin = state.user.role === 'admin';
  const roleLabel = admin ? 'Administrator' : 'Staff';
  const link = (href, ic, label, extra = '') => `<a href="${href}">${icon(ic)}<span class="nav-label">${label}</span>${extra}</a>`;
  $('#root').innerHTML = `
  <div class="app">
    <aside class="sidebar" id="sidebar">
      <div class="sb-brand">
        <img class="brand-logo" src="/img/logo.png" alt="Trifecta Academy">
        <div class="grow"><b>${esc((state.settings && state.settings.company_name) || 'Trifecta Academy')}</b><small>Invoice System</small></div>
      </div>
      <nav class="nav">
        ${link('#/dashboard', 'dash', 'Dashboard')}
        <h4>Sales</h4>
        ${link('#/invoices', 'inv', 'Invoices', '<span class="nav-count hidden" id="navInvCount"></span>')}
        ${link('#/payments', 'pay', 'Payments &amp; Receipts')}
        ${link('#/billing', 'bill', 'Monthly Billing', '<span class="nav-dot hidden" id="navBillDot" title="Unbilled parents"></span>')}
        <h4>Contacts</h4>
        ${link('#/parents', 'parent', 'Parents')}
        ${link('#/students', 'student', 'Students')}
        <h4>Catalogue</h4>
        ${link('#/products', 'prod', 'Subjects &amp; Fees')}
        <h4>Insights</h4>
        ${link('#/reports/status', 'rep', 'Reports')}
        ${admin ? `<h4>Admin</h4>${link('#/settings', 'set', 'Company Settings')}${link('#/users', 'user', 'Users')}${link('#/activity', 'log', 'Activity Log')}` : ''}
      </nav>
      <div class="sb-foot">Malaysia time · ${esc(cur())}</div>
    </aside>
    <div class="main">
      <header class="topbar">
        <div class="topbar-left">
          <button class="btn sm menu-btn" id="menuBtn" aria-label="Menu">${icon('menu')}</button>
          <div class="global-search">
            <span class="gs-ic">${icon('search')}</span>
            <input id="globalSearch" type="search" autocomplete="off" placeholder="Search invoices, parents, students…" aria-label="Search invoices, parents, students">
            <span class="gs-kbd">⌘K</span>
            <div class="gs-menu hidden" id="gsMenu"></div>
          </div>
        </div>
        <div class="topbar-right">
          <div class="date-pill">${icon('cal')}<span id="today"></span></div>
          <div class="pop-wrap">
            <button type="button" class="icon-btn" id="bellBtn" aria-label="Billing alerts" aria-expanded="false">
              ${icon('bell')}<span class="bell-dot hidden" id="bellDot"></span>
            </button>
            <div class="popover hidden" id="bellPop">
              <div class="pop-head">Billing alerts</div>
              <div id="bellPopBody"><div class="pop-empty">Checking…</div></div>
            </div>
          </div>
          <div class="pop-wrap">
            <button type="button" class="user-trigger" id="userBtn" aria-expanded="false">
              <span class="avatar">${esc(state.user.name.slice(0, 1).toUpperCase())}</span>
              <span class="user-meta"><span class="nm">${esc(state.user.name)}</span><span class="rl">${esc(roleLabel)}</span></span>
              <span class="user-chev">${icon('chev')}</span>
            </button>
            <div class="popover hidden" id="userPop" style="width:210px">
              <button type="button" class="pop-item" id="pwBtn"><span>Change password</span></button>
              <div class="pop-sep"></div>
              <button type="button" class="pop-item danger" id="logoutBtn"><span>Sign out</span></button>
            </div>
          </div>
        </div>
      </header>
      <main class="view" id="view"></main>
    </div>
  </div>`;
  $('#today').textContent = new Date().toLocaleDateString('en-MY', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });
  $('#menuBtn').onclick = () => $('#sidebar').classList.toggle('open');
  $('#logoutBtn').onclick = () => logout();
  $('#pwBtn').onclick = () => { $('#userPop').classList.add('hidden'); changePasswordModal(); };

  // Bell & user popovers
  const closePops = () => {
    $('#bellPop') && $('#bellPop').classList.add('hidden');
    $('#userPop') && $('#userPop').classList.add('hidden');
    $('#gsMenu') && $('#gsMenu').classList.add('hidden');
    $('#bellBtn') && $('#bellBtn').setAttribute('aria-expanded', 'false');
    $('#userBtn') && $('#userBtn').setAttribute('aria-expanded', 'false');
  };
  $('#bellBtn').onclick = (e) => {
    e.stopPropagation();
    const open = $('#bellPop').classList.contains('hidden');
    closePops();
    if (open) { $('#bellPop').classList.remove('hidden'); $('#bellBtn').setAttribute('aria-expanded', 'true'); }
  };
  $('#userBtn').onclick = (e) => {
    e.stopPropagation();
    const open = $('#userPop').classList.contains('hidden');
    closePops();
    if (open) { $('#userPop').classList.remove('hidden'); $('#userBtn').setAttribute('aria-expanded', 'true'); }
  };
  $('#bellPop').addEventListener('click', (e) => { if (e.target.closest('a')) closePops(); });

  // Global quick search
  const gs = $('#globalSearch');
  const gsMenu = $('#gsMenu');
  const renderGs = () => {
    const q = gs.value.trim();
    if (!q) { gsMenu.classList.add('hidden'); return; }
    const enc = encodeURIComponent(q);
    gsMenu.innerHTML = `
      <a class="gs-item" href="#/invoices?q=${enc}"><span>Search invoices for <b>${esc(q)}</b></span><small>Invoices</small></a>
      <a class="gs-item" href="#/parents?q=${enc}"><span>Search parents for <b>${esc(q)}</b></span><small>Parents</small></a>
      <a class="gs-item" href="#/students?q=${enc}"><span>Search students for <b>${esc(q)}</b></span><small>Students</small></a>`;
    gsMenu.classList.remove('hidden');
  };
  gs.addEventListener('input', renderGs);
  gs.addEventListener('focus', renderGs);
  gs.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && gs.value.trim()) {
      e.preventDefault();
      const q = gs.value.trim();
      gsMenu.classList.add('hidden');
      gs.blur();
      location.hash = '#/invoices?q=' + encodeURIComponent(q);
    } else if (e.key === 'Escape') {
      gsMenu.classList.add('hidden');
      gs.blur();
    }
  });
  gsMenu.addEventListener('click', () => { gsMenu.classList.add('hidden'); });

  if (!shellBound) {
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.pop-wrap') && !e.target.closest('.global-search')) {
        const bp = $('#bellPop'), up = $('#userPop'), gm = $('#gsMenu');
        if (bp) bp.classList.add('hidden');
        if (up) up.classList.add('hidden');
        if (gm) gm.classList.add('hidden');
      }
    });
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        const input = $('#globalSearch');
        if (input) { e.preventDefault(); input.focus(); input.select(); }
      }
    });
    shellBound = true;
  }

  $('#view').addEventListener('click', (e) => {
    if (e.target.closest('a, button, input, select, label')) return;
    const tr = e.target.closest('tr[data-href]');
    if (tr) location.hash = tr.dataset.href;
  });
  $('#sidebar').addEventListener('click', (e) => { if (e.target.closest('a')) $('#sidebar').classList.remove('open'); });
  updateShellBadges();
}

function changePasswordModal() {
  openModal({
    title: 'Change password',
    body: `<div class="form-grid"><div class="full"><label class="fld">Current password</label><input class="inp" type="password" name="cur" autocomplete="current-password"></div>
    <div class="full"><label class="fld">New password (min 8 characters)</label><input class="inp" type="password" name="nw" autocomplete="new-password"></div></div>`,
    onSubmit: async (f) => {
      const r = await post('/auth/change-password', { current_password: f.cur.value, new_password: f.nw.value });
      if (r && r.token) { state.token = r.token; localStorage.setItem('tf_token', r.token); } // other devices are signed out
      toast('Password changed');
    },
  });
}

// ---------------------------------------------------------------- auth
function showLogin(msg) {
  $('#root').innerHTML = `
  <div class="login-wrap"><form class="login-card" id="loginForm">
    <img class="brand-logo" src="/img/logo.png" alt="Trifecta Academy">
    <h1>Trifecta Academy</h1><p>Sign in to the invoice system</p>
    <div class="alert-err ${msg ? '' : 'hidden'}" id="loginErr">${esc(msg || '')}</div>
    <div class="mb"><label class="fld">Email</label><input class="inp" type="email" name="email" autocomplete="username" required autofocus></div>
    <div class="mb"><label class="fld">Password</label><input class="inp" type="password" name="password" autocomplete="current-password" required></div>
    <button class="btn primary" style="width:100%;justify-content:center" type="submit">Sign in</button>
  </form></div>`;
  $('#loginForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target; const btn = $('button', f); btn.disabled = true;
    try {
      const r = await post('/auth/login', { email: f.email.value, password: f.password.value });
      state.token = r.token; state.user = r.user;
      localStorage.setItem('tf_token', r.token);
      await start();
    } catch (err) {
      const box = $('#loginErr'); box.textContent = err.message; box.classList.remove('hidden'); btn.disabled = false;
    }
  };
}

function logout(expired) {
  state.token = ''; state.user = null;
  localStorage.removeItem('tf_token');
  showLogin(expired ? 'Your session expired. Please sign in again.' : '');
}

async function start() {
  const [me, settings] = await Promise.all([get('/auth/me'), get('/settings')]);
  state.user = me.user; state.settings = settings;
  applyPageStyle();
  document.title = `${settings.company_name} - Invoice System`;
  shell();
  const h = (location.hash || '#/dashboard').slice(1).split('?')[0];
  if (h && h !== '/' && h !== '/dashboard') fetchShellMeta();
  navigate();
}

let bootBound = false;
async function boot() {
  if (!bootBound) { window.addEventListener('hashchange', navigate); bootBound = true; }
  // First run (no admin account yet)? Show the setup page instead of the login.
  try {
    const r = await fetch('/api/setup/status');
    const st = r.ok ? await r.json() : null;
    if (st && st.needs_setup) return showSetup(st);
  } catch (e) { /* server unreachable: fall through to login */ }
  if (!state.token) return showLogin();
  start().catch(() => showLogin());
}
