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

function statusBadge(s, overdue) {
  if (overdue && (s === 'unpaid' || s === 'partial')) return '<span class="badge overdue">Overdue</span>';
  const label = { unpaid: 'Unpaid', partial: 'Partial', paid: 'Paid', void: 'Void', valid: 'Valid', active: 'Active', inactive: 'Inactive', graduated: 'Graduated', not_billed: 'Not billed' }[s] || s;
  return `<span class="badge ${esc(s)}">${esc(label)}</span>`;
}

const icons = {
  dash: '<path d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1h-5.5v-6.5h-5V21H4a1 1 0 01-1-1z"/>',
  inv: '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  pay: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
  bill: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 14h2M14 14h2M8 18h2"/>',
  parent: '<path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/>',
  student: '<path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12v5c0 1.66 2.69 3 6 3s6-1.34 6-3v-5"/>',
  prod: '<path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/><path d="M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12"/>',
  rep: '<path d="M18 20V10M12 20V4M6 20v-6M3 20h18"/>',
  act: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  set: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/>',
  user: '<path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.3 2.3 4.7-4.8"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 7l-10 6L2 7"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24"/><path d="M1 1l22 22"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  zap: '<path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>',
  wallet: '<path d="M21 12V7H5a2 2 0 010-4h14v4"/><path d="M3 5v14a2 2 0 002 2h16v-5"/><path d="M18 12a2 2 0 000 4h4v-4z"/>',
  menu: '<path d="M3 12h18M3 6h18M3 18h18"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.85 12.15L21 2M17 6l3 3M14 9l3 3"/>',
  logOut: '<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/>',
};
const icon = (k, cls = '') => `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[k] || ''}</svg>`;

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
  const bd = $('#sbBackdrop'); if (bd) bd.classList.remove('open');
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
function shell() {
  const admin = state.user.role === 'admin';
  const roleLabel = admin ? 'Admin' : 'Staff';
  const link = (href, ic, label) => `<a href="${href}">${icon(ic)}<span>${label}</span></a>`;
  $('#root').innerHTML = `
  <div class="app bg-slate-50 min-h-screen">
    <div class="sb-backdrop" id="sbBackdrop" aria-hidden="true"></div>
    <aside class="sidebar" id="sidebar">
      <div class="sb-brand">
        <img class="brand-logo" src="/img/logo.png" alt="Trifecta Academy">
        <div class="min-w-0">
          <b class="truncate text-white tracking-wide">${esc((state.settings && state.settings.company_name) || 'Trifecta Academy')}</b>
          <small class="text-slate-400">Invoice System</small>
        </div>
      </div>
      <nav class="nav" aria-label="Main navigation">
        ${link('#/dashboard', 'dash', 'Dashboard')}
        <h4 class="text-[11px] font-semibold tracking-wider text-slate-400">Sales</h4>
        ${link('#/invoices', 'inv', 'Invoices')}
        ${link('#/payments', 'pay', 'Payments &amp; Receipts')}
        ${link('#/billing', 'bill', 'Monthly Billing')}
        <h4 class="text-[11px] font-semibold tracking-wider text-slate-400">Contacts</h4>
        ${link('#/parents', 'parent', 'Parents')}
        ${link('#/students', 'student', 'Students')}
        <h4 class="text-[11px] font-semibold tracking-wider text-slate-400">Catalogue</h4>
        ${link('#/products', 'prod', 'Subjects &amp; Fees')}
        <h4 class="text-[11px] font-semibold tracking-wider text-slate-400">Insights</h4>
        ${link('#/reports/status', 'rep', 'Reports')}
        ${admin ? `<h4 class="text-[11px] font-semibold tracking-wider text-slate-400">Admin</h4>${link('#/settings', 'set', 'Company Settings')}${link('#/users', 'user', 'Users')}${link('#/activity', 'act', 'Activity Log')}` : ''}
      </nav>
      <div class="sb-foot">
        <span class="sb-dot" aria-hidden="true"></span>
        <span>Malaysia time &middot; ${esc(cur())}</span>
      </div>
    </aside>
    <div class="main min-w-0">
      <header class="topbar">
        <div class="flex items-center gap-3 min-w-0">
          <button class="btn sm menu-btn" id="menuBtn" aria-label="Menu">${icon('menu', 'w-4 h-4')}</button>
          <div class="inline-flex items-center gap-2 text-[13px] font-medium text-slate-600 whitespace-nowrap truncate">
            ${icon('calendar', 'w-4 h-4 text-slate-400 shrink-0')}
            <span id="today"></span>
          </div>
        </div>
        <div class="user-box shrink-0">
          <div class="flex items-center gap-2.5 pl-1 pr-3 py-1 rounded-full bg-slate-100/80 border border-slate-200/80">
            <span class="avatar">${esc(state.user.name.slice(0, 1).toUpperCase())}</span>
            <span class="nm flex items-center gap-2 leading-none">
              <span class="text-[13px] font-semibold text-slate-800 whitespace-nowrap">${esc(state.user.name)}</span>
              <span class="text-[10.5px] font-semibold px-2 py-0.5 rounded-full ${admin ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-600'}">${roleLabel}</span>
            </span>
          </div>
          <button class="btn sm" id="pwBtn">${icon('key', 'w-3.5 h-3.5 text-slate-500')}<span>Password</span></button>
          <button class="btn sm" id="logoutBtn">${icon('logOut', 'w-3.5 h-3.5 text-slate-500')}<span>Sign out</span></button>
        </div>
      </header>
      <main class="view" id="view"></main>
    </div>
  </div>`;
  $('#today').textContent = new Date().toLocaleDateString('en-MY', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });
  const closeDrawer = () => { $('#sidebar').classList.remove('open'); $('#sbBackdrop').classList.remove('open'); };
  $('#menuBtn').onclick = () => { $('#sidebar').classList.toggle('open'); $('#sbBackdrop').classList.toggle('open'); };
  $('#sbBackdrop').onclick = closeDrawer;
  $('#logoutBtn').onclick = () => logout();
  $('#pwBtn').onclick = changePasswordModal;
  $('#view').addEventListener('click', (e) => {
    if (e.target.closest('a, button, input, select, label')) return;
    const tr = e.target.closest('tr[data-href]');
    if (tr) location.hash = tr.dataset.href;
  });
  $('#sidebar').addEventListener('click', (e) => { if (e.target.closest('a')) closeDrawer(); });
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
  const yr = new Date().getFullYear();
  $('#root').innerHTML = `
  <div class="min-h-screen w-full relative overflow-hidden flex flex-col items-center justify-center px-5 py-10 bg-gradient-to-br from-slate-950 via-[#0f2544] to-blue-950">
    <div class="absolute inset-0 login-grid-pattern pointer-events-none" aria-hidden="true"></div>
    <div class="absolute -top-32 left-1/2 -translate-x-1/2 w-[36rem] h-[22rem] rounded-full bg-blue-600/20 blur-3xl pointer-events-none" aria-hidden="true"></div>
    <div class="absolute bottom-0 right-0 w-[26rem] h-[26rem] rounded-full bg-indigo-500/15 blur-3xl pointer-events-none" aria-hidden="true"></div>
    <svg class="absolute -left-20 -bottom-20 w-[420px] h-[420px] text-white/[0.04] pointer-events-none" viewBox="0 0 200 200" fill="none" aria-hidden="true">
      <polygon points="100,15 190,175 10,175" stroke="currentColor" stroke-width="1.5"/>
      <polygon points="100,45 162,158 38,158" stroke="currentColor" stroke-width="1.5"/>
      <polygon points="100,75 135,140 65,140" stroke="currentColor" stroke-width="1.5"/>
    </svg>

    <div class="relative z-10 w-full max-w-[420px] flex flex-col items-center">
      <!-- Original Trifecta Academy Logo - Top Middle -->
      <div class="flex flex-col items-center text-center mb-7">
        <div class="w-20 h-20 rounded-2xl bg-white p-2.5 shadow-xl shadow-slate-950/40 ring-1 ring-white/20 flex items-center justify-center">
          <img class="w-full h-full object-contain" src="/img/logo.png" alt="Trifecta Academy">
        </div>
        <h1 class="mt-4 text-xl font-bold tracking-wide text-white leading-tight">TRIFECTA ACADEMY</h1>
        <p class="mt-1 text-[13px] font-medium text-blue-200/80">Invoice &amp; Billing System</p>
      </div>

      <!-- Centered Login Card -->
      <form id="loginForm" class="w-full bg-white rounded-2xl border border-slate-200/80 shadow-2xl shadow-slate-950/40 p-7 sm:p-8">
        <div class="mb-6 text-center">
          <h2 class="text-xl font-bold tracking-tight text-slate-900">Sign in</h2>
          <p class="mt-1 text-sm text-slate-500">Enter your credentials to access your account.</p>
        </div>

        <div class="alert-err ${msg ? '' : 'hidden'}" id="loginErr">${esc(msg || '')}</div>

        <div class="mb-4">
          <label for="loginEmail" class="block text-[13px] font-semibold text-slate-700 mb-1.5">Email address</label>
          <div class="relative">
            <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none flex">${icon('mail', 'w-[17px] h-[17px]')}</span>
            <input id="loginEmail" type="email" name="email" autocomplete="username" required autofocus placeholder="you@trifecta.my"
              class="w-full h-11 pl-10 pr-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600">
          </div>
        </div>

        <div class="mb-6">
          <label for="loginPassword" class="block text-[13px] font-semibold text-slate-700 mb-1.5">Password</label>
          <div class="relative">
            <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none flex">${icon('lock', 'w-[17px] h-[17px]')}</span>
            <input id="loginPassword" type="password" name="password" autocomplete="current-password" required placeholder="Enter your password"
              class="w-full h-11 pl-10 pr-11 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600">
            <button type="button" id="togglePw" aria-label="Show password" title="Show password"
              class="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg border-0 bg-transparent text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer flex items-center justify-center transition-colors">
              ${icon('eye', 'w-[17px] h-[17px]')}
            </button>
          </div>
        </div>

        <button type="submit" id="loginSubmit"
          class="w-full h-11 rounded-xl border-0 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-sm hover:shadow-md shadow-blue-600/20 cursor-pointer inline-flex items-center justify-center gap-2 transition-all">
          <span id="loginBtnText">Sign in</span>
          ${icon('arrowRight', 'w-4 h-4')}
        </button>
      </form>

      <div class="mt-6 flex items-center justify-center gap-2 text-xs text-slate-300/75">
        <span>&copy; ${yr} Trifecta Academy</span>
        <span aria-hidden="true">&middot;</span>
        <span class="inline-flex items-center gap-1">${icon('clock', 'w-3.5 h-3.5')}<span>Malaysia time (GMT+8) &middot; MYR</span></span>
      </div>
    </div>
  </div>`;

  const pwInput = $('#loginPassword');
  const togglePw = $('#togglePw');
  togglePw.onclick = () => {
    const show = pwInput.type === 'password';
    pwInput.type = show ? 'text' : 'password';
    togglePw.innerHTML = icon(show ? 'eyeOff' : 'eye', 'w-[17px] h-[17px]');
    togglePw.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    togglePw.setAttribute('title', show ? 'Hide password' : 'Show password');
    pwInput.focus();
  };

  $('#loginForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target; const btn = $('#loginSubmit'); const lbl = $('#loginBtnText');
    btn.disabled = true; lbl.textContent = 'Signing in…';
    try {
      const r = await post('/auth/login', { email: f.email.value, password: f.password.value });
      state.token = r.token; state.user = r.user;
      localStorage.setItem('tf_token', r.token);
      await start();
    } catch (err) {
      const box = $('#loginErr'); box.textContent = err.message; box.classList.remove('hidden');
      btn.disabled = false; lbl.textContent = 'Sign in';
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
