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
  dash: '<path d="M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>',
  inv: '<path d="M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h8"/>',
  pay: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
  bill: '<path d="M4 4h16v16H4zM4 9h16M9 9v11"/>',
  parent: '<circle cx="9" cy="8" r="3.5"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M17 5a3.5 3.5 0 010 7M22 21c0-3-2-5-4-5.5"/>',
  student: '<path d="M2 9l10-5 10 5-10 5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5"/>',
  prod: '<path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>',
  rep: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  set: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 00-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 00-2-1.2L14 3h-4l-.6 2.6a7 7 0 00-2 1.2l-2.3-.9-2 3.4 2 1.5a7 7 0 000 2.4l-2 1.5 2 3.4 2.3-.9a7 7 0 002 1.2L10 21h4l.6-2.6a7 7 0 002-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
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
  const link = (href, ic, label) => `<a href="${href}">${icon(ic)}<span>${label}</span></a>`;
  $('#root').innerHTML = `
  <div class="app">
    <aside class="sidebar" id="sidebar">
      <div class="sb-brand"><img class="brand-logo" src="/img/logo.png" alt="Trifecta Academy"><div><b>${esc((state.settings && state.settings.company_name) || 'Trifecta Academy')}</b><small>Invoice System</small></div></div>
      <nav class="nav">
        ${link('#/dashboard', 'dash', 'Dashboard')}
        <h4>Sales</h4>
        ${link('#/invoices', 'inv', 'Invoices')}
        ${link('#/payments', 'pay', 'Payments &amp; Receipts')}
        ${link('#/billing', 'bill', 'Monthly Billing')}
        <h4>Contacts</h4>
        ${link('#/parents', 'parent', 'Parents')}
        ${link('#/students', 'student', 'Students')}
        <h4>Catalogue</h4>
        ${link('#/products', 'prod', 'Subjects &amp; Fees')}
        <h4>Insights</h4>
        ${link('#/reports/status', 'rep', 'Reports')}
        ${admin ? `<h4>Admin</h4>${link('#/settings', 'set', 'Company Settings')}${link('#/users', 'user', 'Users')}${link('#/activity', 'rep', 'Activity Log')}` : ''}
      </nav>
      <div class="sb-foot">Malaysia time · ${esc(cur())}</div>
    </aside>
    <div class="main">
      <header class="topbar">
        <button class="btn sm menu-btn" id="menuBtn" aria-label="Menu">&#9776;</button>
        <div class="muted" id="today"></div>
        <div class="user-box">
          <span class="nm">${esc(state.user.name)}</span><span class="avatar">${esc(state.user.name.slice(0, 1).toUpperCase())}</span>
          <button class="btn sm" id="pwBtn">Password</button><button class="btn sm" id="logoutBtn">Sign out</button>
        </div>
      </header>
      <main class="view" id="view"></main>
    </div>
  </div>`;
  $('#today').textContent = new Date().toLocaleDateString('en-MY', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });
  $('#menuBtn').onclick = () => $('#sidebar').classList.toggle('open');
  $('#logoutBtn').onclick = () => logout();
  $('#pwBtn').onclick = changePasswordModal;
  $('#view').addEventListener('click', (e) => {
    if (e.target.closest('a, button, input, select, label')) return;
    const tr = e.target.closest('tr[data-href]');
    if (tr) location.hash = tr.dataset.href;
  });
  $('#sidebar').addEventListener('click', (e) => { if (e.target.closest('a')) $('#sidebar').classList.remove('open'); });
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
