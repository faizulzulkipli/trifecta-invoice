/* =====================================================================
   Sales: dashboard, invoices, payments / receipts, monthly billing
   ===================================================================== */
'use strict';

const debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

// ================================================================ dashboard
function roundedBarPath(x, y, w, h, r) {
  if (h <= 0.5) return '';
  const rad = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rad}Q${x},${y} ${x + rad},${y}H${x + w - rad}Q${x + w},${y} ${x + w},${y + rad}V${y + h}Z`;
}

function barChart(series) {
  const W = 740, H = 250, L = 52, B = 32, T = 16, R = 12;
  const max = Math.max(1, ...series.map((s) => Math.max(Number(s.billed) || 0, Number(s.collected) || 0)));
  const step = niceStep(max / 4);
  const top = Math.ceil(max / step) * step;
  const iw = W - L - R, ih = H - T - B;
  const gw = iw / Math.max(1, series.length);
  const bw = Math.min(series.length <= 6 ? 26 : 16, gw / 2.7);
  const gap = series.length <= 6 ? 4 : 3;
  let g = '';
  for (let v = 0; v <= top + 0.001; v += step) {
    const y = T + ih - (v / top) * ih;
    const isBase = v === 0;
    const lbl = v >= 1000 ? `${Number((v / 1000).toFixed(1))}k` : String(Math.round(v));
    g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="${isBase ? '#cbd5e1' : '#e2e8f0'}" ${isBase ? '' : 'stroke-dasharray="4 4"'}/>`;
    g += `<text x="${L - 10}" y="${y + 4}" text-anchor="end" font-size="11" fill="#64748b" style="font-variant-numeric:tabular-nums">${lbl}</text>`;
  }
  series.forEach((s, i) => {
    const billed = Number(s.billed) || 0;
    const collected = Number(s.collected) || 0;
    const cx = L + gw * i + gw / 2;
    const hb = (billed / top) * ih, hc = (collected / top) * ih;
    const bx = cx - bw - gap / 2, kx = cx + gap / 2;
    const pad = Math.min(gw * 0.44, bw + gap + 12);
    g += `<g class="chart-col" data-idx="${i}" tabindex="0" aria-label="${esc(monthLabel(s.month))}: billed ${rm(billed)}, collected ${rm(collected)}">
      <rect class="col-hl" x="${cx - pad}" y="${T - 4}" width="${pad * 2}" height="${ih + 4}" rx="8" fill="#f1f5f9"/>
      <rect x="${L + gw * i}" y="${T - 4}" width="${gw}" height="${ih + B + 4}" fill="transparent"/>
      ${hb > 0 ? `<path class="bar-b" d="${roundedBarPath(bx, T + ih - hb, bw, hb, 5)}" fill="#93c5fd"/>` : ''}
      ${hc > 0 ? `<path class="bar-c" d="${roundedBarPath(kx, T + ih - hc, bw, hc, 5)}" fill="#2563eb"/>` : ''}
      <text x="${cx}" y="${H - 10}" text-anchor="middle" font-size="11" font-weight="500" fill="#64748b">${MONTHS[Number(s.month.slice(5)) - 1]}</text>
    </g>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;height:auto;max-height:270px" role="img" aria-label="Billed and collected per month">${g}</svg>`;
}

function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

route('/dashboard', async () => {
  const d = await get('/reports/dashboard');
  const billed = Number(d.month_billed) || 0;
  const collected = Number(d.month_collected) || 0;
  const rate = billed > 0 ? Math.round((collected / billed) * 100) : 0;
  const series = Array.isArray(d.series) ? d.series : [];
  const prev = series.length >= 2 ? Number(series[series.length - 2].billed) || 0 : 0;
  const momPct = prev > 0 && billed > 0 ? Math.round(((billed - prev) / prev) * 100) : null;
  const hasOverdue = Number(d.overdue_count) > 0;

  setView(`
    <div class="page-head">
      <div>
        <h2 class="text-2xl font-bold tracking-tight text-slate-900">Dashboard</h2>
        <div class="sub text-sm text-slate-500 mt-0.5">${monthLabel(d.month)} overview</div>
      </div>
      <div class="flex items-center gap-2.5 flex-wrap">
        <a class="btn bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl shadow-sm" href="#/payments/new">${icon('plus', 'w-4 h-4 text-slate-500')}<span>Record payment</span></a>
        <a class="btn primary rounded-xl" href="#/invoices/new">${icon('plus', 'w-4 h-4')}<span>New invoice</span></a>
      </div>
    </div>

    ${d.unbilled_parents > 0 ? `
    <div class="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200/70 rounded-2xl p-4 sm:p-5 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
      <div class="flex items-start sm:items-center gap-3.5">
        <div class="w-10 h-10 rounded-xl bg-white border border-blue-200/80 text-blue-600 flex items-center justify-center shrink-0 shadow-sm">
          ${icon('bill', 'w-5 h-5')}
        </div>
        <div>
          <div class="text-sm font-semibold text-slate-900">
            <span class="text-blue-700 tabular-nums">${d.unbilled_parents} parent${d.unbilled_parents > 1 ? 's' : ''}</span> with active enrolments have not been billed for ${monthLabel(d.month)} yet.
          </div>
          <div class="text-[13px] text-slate-600 mt-0.5">Generate monthly invoices in a single batch based on current active enrolments.</div>
        </div>
      </div>
      <a class="btn primary rounded-xl shrink-0 self-start sm:self-center" href="#/billing?month=${d.month}">
        ${icon('zap', 'w-4 h-4')}<span>Generate monthly invoices</span>
      </a>
    </div>` : ''}

    <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
      <!-- Billed this month -->
      <div class="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
        <div class="flex items-start justify-between gap-2">
          <span class="text-[13px] font-medium text-slate-500">Billed this month</span>
          <span class="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">${icon('inv', 'w-[18px] h-[18px]')}</span>
        </div>
        <div class="text-[26px] font-bold tracking-tight text-slate-900 mt-3 tabular-nums leading-tight">${rm(d.month_billed)}</div>
        <div class="mt-3 flex items-center gap-2 flex-wrap text-xs">
          ${momPct !== null ? `<span class="inline-flex items-center px-2 py-0.5 rounded-full font-semibold tabular-nums ${momPct >= 0 ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-600'}">${momPct >= 0 ? '+' : ''}${momPct}% vs prev</span>` : ''}
          <span class="text-slate-500">Invoices issued in ${monthLabel(d.month)}</span>
        </div>
      </div>

      <!-- Collected this month -->
      <div class="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
        <div class="flex items-start justify-between gap-2">
          <span class="text-[13px] font-medium text-slate-500">Collected this month</span>
          <span class="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">${icon('checkCircle', 'w-[18px] h-[18px]')}</span>
        </div>
        <div class="text-[26px] font-bold tracking-tight text-emerald-600 mt-3 tabular-nums leading-tight">${rm(d.month_collected)}</div>
        <div class="mt-3">
          <div class="flex items-center justify-between gap-2 text-xs mb-1.5">
            <span class="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold tabular-nums">${rate}% collected</span>
            <span class="text-slate-500">of billed</span>
          </div>
          <div class="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div class="h-full rounded-full bg-emerald-500" style="width:${Math.min(rate, 100)}%"></div>
          </div>
        </div>
      </div>

      <!-- Total outstanding -->
      <div class="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
        <div class="flex items-start justify-between gap-2">
          <span class="text-[13px] font-medium text-slate-500">Total outstanding</span>
          <span class="w-9 h-9 rounded-xl bg-amber-50 border border-amber-100 text-amber-600 flex items-center justify-center shrink-0">${icon('clock', 'w-[18px] h-[18px]')}</span>
        </div>
        <div class="text-[26px] font-bold tracking-tight text-slate-900 mt-3 tabular-nums leading-tight">${rm(d.total_outstanding)}</div>
        <div class="mt-3 flex items-center gap-2 text-xs">
          <span class="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-semibold tabular-nums">${d.open_count} open</span>
          <span class="text-slate-500">invoice${d.open_count === 1 ? '' : 's'} awaiting payment</span>
        </div>
      </div>

      <!-- Overdue -->
      <div class="bg-white border ${hasOverdue ? 'border-rose-200/90' : 'border-slate-200/80'} rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
        <div class="flex items-start justify-between gap-2">
          <span class="text-[13px] font-medium ${hasOverdue ? 'text-rose-700' : 'text-slate-500'}">Overdue</span>
          <span class="w-9 h-9 rounded-xl ${hasOverdue ? 'bg-rose-50 border-rose-100 text-rose-600' : 'bg-slate-100 border-slate-200 text-slate-500'} border flex items-center justify-center shrink-0">${icon(hasOverdue ? 'alert' : 'checkCircle', 'w-[18px] h-[18px]')}</span>
        </div>
        <div class="text-[26px] font-bold tracking-tight ${hasOverdue ? 'text-rose-600' : 'text-slate-900'} mt-3 tabular-nums leading-tight">${rm(d.overdue_amount)}</div>
        <div class="mt-3 flex items-center gap-2 flex-wrap text-xs">
          ${hasOverdue
            ? `<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-semibold tabular-nums">${d.overdue_count} invoice${d.overdue_count === 1 ? '' : 's'} past due</span>`
            : `<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">All caught up</span>`}
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 xl:grid-cols-12 gap-5">
      <!-- Last 12 months chart -->
      <div class="xl:col-span-8 bg-white border border-slate-200/80 rounded-2xl shadow-sm hover:shadow-md transition-shadow flex flex-col">
        <div class="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 class="text-[15px] font-semibold text-slate-900" id="chartTitle">Last 12 months</h3>
            <div class="text-xs text-slate-500 mt-0.5">Monthly billed vs. collected revenue (${esc(cur())})</div>
          </div>
          <div class="flex items-center gap-4 flex-wrap">
            <div class="flex items-center gap-3 text-xs font-medium text-slate-600">
              <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-blue-300 inline-block"></span>Billed</span>
              <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block"></span>Collected</span>
            </div>
            <div class="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 border border-slate-200/80" role="group" aria-label="Chart range">
              <button type="button" data-range="6" class="chart-rng border-0 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-all bg-transparent text-slate-600 hover:text-slate-900">6M</button>
              <button type="button" data-range="12" class="chart-rng border-0 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-all bg-white text-slate-900 shadow-sm">12M</button>
            </div>
          </div>
        </div>
        <div class="p-5 flex-1 flex flex-col justify-center">
          <div class="chart-wrap" id="dashChartWrap">
            <div id="dashChart">${barChart(series)}</div>
            <div class="chart-tip" id="dashChartTip" role="status" aria-live="polite"></div>
          </div>
        </div>
      </div>

      <!-- At a glance -->
      <div class="xl:col-span-4 bg-white border border-slate-200/80 rounded-2xl shadow-sm hover:shadow-md transition-shadow flex flex-col">
        <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <h3 class="text-[15px] font-semibold text-slate-900">At a glance</h3>
          <span class="text-xs font-medium text-slate-500">${monthLabel(d.month)}</span>
        </div>
        <div class="p-5 flex flex-col gap-3 flex-1">
          <div class="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/70 hover:bg-slate-50 transition-colors">
            <div class="flex items-center gap-3 min-w-0">
              <span class="w-9 h-9 rounded-lg bg-white border border-slate-200/80 text-blue-600 flex items-center justify-center shrink-0">${icon('student', 'w-[18px] h-[18px]')}</span>
              <span class="text-[13.5px] font-medium text-slate-700 truncate">Active students</span>
            </div>
            <b class="text-lg font-bold text-slate-900 tabular-nums shrink-0">${d.active_students}</b>
          </div>

          <div class="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/70 hover:bg-slate-50 transition-colors">
            <div class="flex items-center gap-3 min-w-0">
              <span class="w-9 h-9 rounded-lg bg-white border border-slate-200/80 text-indigo-600 flex items-center justify-center shrink-0">${icon('parent', 'w-[18px] h-[18px]')}</span>
              <span class="text-[13.5px] font-medium text-slate-700 truncate">Active parents</span>
            </div>
            <b class="text-lg font-bold text-slate-900 tabular-nums shrink-0">${d.active_parents}</b>
          </div>

          <div class="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/70 hover:bg-slate-50 transition-colors">
            <div class="flex items-center gap-3 min-w-0">
              <span class="w-9 h-9 rounded-lg bg-white border border-slate-200/80 text-emerald-600 flex items-center justify-center shrink-0">${icon('wallet', 'w-[18px] h-[18px]')}</span>
              <span class="text-[13px] font-medium text-slate-700 leading-snug">Advance payments not yet applied</span>
            </div>
            <b class="text-[15px] font-bold text-slate-900 tabular-nums whitespace-nowrap shrink-0">${rm(d.unallocated_credit)}</b>
          </div>

          <div class="mt-auto pt-2">
            <a class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-[13.5px] font-semibold text-slate-700 hover:text-slate-900 no-underline hover:no-underline transition-colors" href="#/reports/status">
              <span>Monthly fee status</span>
              ${icon('arrowRight', 'w-4 h-4 text-slate-500')}
            </a>
          </div>
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-5">
      <!-- Recent payments -->
      <div class="bg-white border border-slate-200/80 rounded-2xl shadow-sm hover:shadow-md transition-shadow overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5">
            <span class="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">${icon('pay', 'w-4 h-4')}</span>
            <h3 class="text-[15px] font-semibold text-slate-900">Recent payments</h3>
          </div>
          <a href="#/payments" class="text-[13px] font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap">View all &rarr;</a>
        </div>
        ${table([
    { h: 'Receipt', f: (r) => `<a class="font-semibold text-blue-600 hover:text-blue-700 tabular-nums" href="#/payments/${r.id}">${esc(r.receipt_no)}</a>` },
    { h: 'Parent', f: (r) => `<span class="text-slate-800 font-medium">${esc(r.parent_name)}</span>` },
    { h: 'Date', f: (r) => `<span class="text-slate-500 tabular-nums whitespace-nowrap">${fmtDate(r.payment_date)}</span>` },
    { h: 'Status', f: () => `<span class="badge paid">Paid</span>` },
    { h: 'Amount', cls: 'r', f: (r) => `<span class="font-semibold text-slate-900 tabular-nums">${money(r.amount)}</span>` },
  ], d.recent_payments, { empty: 'No payments recorded yet.', href: (r) => `#/payments/${r.id}` })}
      </div>

      <!-- Overdue invoices -->
      <div class="bg-white border border-slate-200/80 rounded-2xl shadow-sm hover:shadow-md transition-shadow overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5">
            <span class="w-8 h-8 rounded-lg bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center shrink-0">${icon('alert', 'w-4 h-4')}</span>
            <h3 class="text-[15px] font-semibold text-slate-900">Overdue invoices</h3>
          </div>
          <a href="#/invoices?status=overdue" class="text-[13px] font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap">View all &rarr;</a>
        </div>
        ${table([
    { h: 'Invoice', f: (r) => `<a class="font-semibold text-blue-600 hover:text-blue-700 tabular-nums" href="#/invoices/${r.id}">${esc(r.number)}</a>` },
    { h: 'Parent', f: (r) => `<span class="text-slate-800 font-medium">${esc(r.parent_name)}</span>` },
    { h: 'Status', f: (r) => `<span class="badge overdue tabular-nums">${r.days_overdue}d overdue</span>` },
    { h: 'Balance', cls: 'r', f: (r) => `<span class="font-semibold text-rose-600 tabular-nums">${money(r.balance)}</span>` },
  ], d.overdue_invoices, { empty: 'Nothing overdue. All invoices are up to date.', href: (r) => `#/invoices/${r.id}` })}
      </div>
    </div>`);

  // Wire interactive chart tooltip & 6M / 12M toggle
  let activeSeries = series;
  const chartEl = $('#dashChart');
  const wrapEl = $('#dashChartWrap');
  const tipEl = $('#dashChartTip');
  const titleEl = $('#chartTitle');

  const showTip = (col) => {
    const item = activeSeries[Number(col.dataset.idx)];
    if (!item || !wrapEl || !tipEl) return;
    const b = Number(item.billed) || 0;
    const c = Number(item.collected) || 0;
    const pct = b > 0 ? Math.round((c / b) * 100) : 0;
    tipEl.innerHTML = `
      <div style="font-weight:700;font-size:12.5px;margin-bottom:6px;color:#fff">${esc(monthLabel(item.month))}</div>
      <div style="display:flex;justify-content:space-between;gap:16px;margin-bottom:3px;font-variant-numeric:tabular-nums">
        <span style="color:#93c5fd">Billed</span><b style="color:#fff">${rm(b)}</b>
      </div>
      <div style="display:flex;justify-content:space-between;gap:16px;margin-bottom:4px;font-variant-numeric:tabular-nums">
        <span style="color:#60a5fa">Collected</span><b style="color:#fff">${rm(c)}</b>
      </div>
      <div style="border-top:1px solid rgba(148,163,184,.2);padding-top:4px;display:flex;justify-content:space-between;gap:16px;color:#cbd5e1;font-size:11px;font-variant-numeric:tabular-nums">
        <span>Collection rate</span><span>${pct}%</span>
      </div>`;
    const wr = wrapEl.getBoundingClientRect();
    const cr = col.getBoundingClientRect();
    const rawX = cr.left - wr.left + cr.width / 2;
    const clampedX = Math.max(92, Math.min(wr.width - 92, rawX));
    tipEl.style.left = `${clampedX}px`;
    tipEl.style.top = `${Math.max(8, cr.top - wr.top + 8)}px`;
    tipEl.classList.add('show');
  };
  const hideTip = () => tipEl && tipEl.classList.remove('show');

  const bindChart = () => {
    $$('.chart-col', chartEl).forEach((col) => {
      col.addEventListener('mouseenter', () => showTip(col));
      col.addEventListener('focus', () => showTip(col));
      col.addEventListener('mouseleave', hideTip);
      col.addEventListener('blur', hideTip);
    });
  };
  bindChart();

  $$('.chart-rng').forEach((btn) => {
    btn.onclick = () => {
      const r = Number(btn.dataset.range);
      activeSeries = r === 6 ? series.slice(-6) : series;
      titleEl.textContent = r === 6 ? 'Last 6 months' : 'Last 12 months';
      $$('.chart-rng').forEach((b) => {
        const on = b === btn;
        b.className = `chart-rng border-0 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-all ${on ? 'bg-white text-slate-900 shadow-sm' : 'bg-transparent text-slate-600 hover:text-slate-900'}`;
      });
      hideTip();
      chartEl.innerHTML = barChart(activeSeries);
      bindChart();
    };
  });
});

// ================================================================ sheets (printable)
function companyBlock(s) {
  return `<div class="cobox"><div><div class="co">${esc(s.company_name)}</div>
    ${s.reg_no ? `<div>Reg. No: ${esc(s.reg_no)}</div>` : ''}
    ${s.address ? `<div style="white-space:pre-line">${esc(s.address)}</div>` : ''}
    ${s.phone || s.email ? `<div>${[s.phone && 'Tel: ' + esc(s.phone), s.email && esc(s.email)].filter(Boolean).join(' · ')}</div>` : ''}</div></div>`;
}
const wideLogo = (s) => `<div class="logo-top"><img src="/img/logo-wide.png" alt="${esc(s.company_name)}"></div>`;
function bankBlock(s) {
  if (!s.bank_account_no && !s.payment_qr) return '';
  const qr = s.payment_qr || '/img/payment-qr.jpg';
  return `<div class="note paybox"><b>PAYMENT METHOD</b>
    <div class="payrow"><div><div>1. Online transfer</div><div>Bank: ${esc(s.bank_name)}</div><div>Account no.: ${esc(s.bank_account_no)}</div><div>Account name: ${esc(s.bank_account_name)}</div></div>
    ${qr ? `<div class="qrcol"><div>2. Scan DuitNow QR</div><img class="payqr" src="${qr.replace(/"/g, '')}" alt="QR"></div>` : ''}</div></div>`;
}
const sheetClass = () => 'sheet ' + (((state.settings && state.settings.print_size) || 'A5') === 'A4' ? 'a4' : 'a5');

function invoiceSheet(inv) {
  const s = state.settings;
  const stamp = inv.status === 'void' ? '<div class="stamp void">VOID</div>' : inv.status === 'paid' ? '<div class="stamp paid">PAID</div>' : '';
  const validPays = inv.payments.filter((p) => p.status === 'valid');
  return `<div class="${sheetClass()}" id="sheet">
    ${stamp}
    ${wideLogo(s)}
    <div class="hd">${companyBlock(s)}<div class="meta"><h1>INVOICE</h1>
      <div><b>${esc(inv.number)}</b></div><div>Date: ${fmtDate(inv.issue_date)}</div><div>Due: ${fmtDate(inv.due_date)}</div>
      ${inv.period_month ? `<div>Period: ${monthLabel(inv.period_month)}</div>` : ''}</div></div>
    <div class="two"><div><div class="lbl">Bill to</div><b>${esc(inv.parent_name)}</b>
      ${inv.parent_phone ? `<div>${esc(inv.parent_phone)}</div>` : ''}${inv.parent_address ? `<div style="white-space:pre-line">${esc(inv.parent_address)}</div>` : ''}</div></div>
    <table><thead><tr><th style="width:5%">#</th><th>Description</th><th class="r" style="width:8%">Qty</th><th class="r" style="width:17%">Price (${esc(s.currency)})</th><th class="r" style="width:17%">Amount (${esc(s.currency)})</th></tr></thead>
      <tbody>${inv.items.map((it, i) => `<tr><td>${i + 1}</td><td>${esc(it.description)}</td><td class="r">${it.qty}</td><td class="r">${money(it.unit_price)}</td><td class="r">${money(it.amount)}</td></tr>`).join('')}</tbody></table>
    <div class="tot">
      <div><span>Subtotal</span><span>${money(inv.subtotal)}</span></div>
      ${inv.discount > 0 ? `<div><span>Discount</span><span>- ${money(inv.discount)}</span></div>` : ''}
      ${inv.ref_commission > 0 ? `<div><span>Ref Commission</span><span>- ${money(inv.ref_commission)}</span></div>` : ''}
      <div class="gt"><span>Total</span><span>${esc(s.currency)} ${money(inv.total)}</span></div>
      ${validPays.length ? `<div><span>Paid</span><span>${money(inv.amount_paid)}</span></div><div class="gt" style="border-top:1px solid #111"><span>Balance due</span><span>${esc(s.currency)} ${money(inv.balance)}</span></div>` : ''}
    </div>
    ${validPays.length ? `<div class="note"><b>Payments received</b><br>${validPays.map((p) => `${fmtDate(p.payment_date)} · ${esc(p.receipt_no)} · ${esc(methodLabel(p.method))} · ${esc(s.currency)} ${money(p.amount)}`).join('<br>')}</div>` : ''}
    ${inv.notes ? `<div class="note"><b>Notes</b><br><span style="white-space:pre-line">${esc(inv.notes)}</span></div>` : ''}
    ${inv.status !== 'paid' && inv.status !== 'void' ? bankBlock(s) : ''}
    <div class="foot">${esc(s.invoice_footer)}</div>
  </div>`;
}

function receiptSheet(p) {
  const s = state.settings;
  const stamp = p.status === 'void' ? '<div class="stamp void">VOID</div>' : '';
  return `<div class="${sheetClass()}" id="sheet">
    ${stamp}
    ${wideLogo(s)}
    <div class="hd">${companyBlock(s)}<div class="meta"><h1>RECEIPT</h1><div><b>${esc(p.receipt_no)}</b></div><div>Date: ${fmtDate(p.payment_date)}</div></div></div>
    <div class="two"><div><div class="lbl">Received from</div><b>${esc(p.parent_name)}</b>${p.parent_phone ? `<div>${esc(p.parent_phone)}</div>` : ''}</div>
      <div class="meta"><div class="lbl">Payment method</div><div>${esc(methodLabel(p.method))}</div>${p.reference ? `<div>Ref: ${esc(p.reference)}</div>` : ''}</div></div>
    <div class="amount-box">${esc(s.currency)} ${money(p.amount)}</div>
    ${p.allocations.length ? `<table style="margin-top:8px"><thead><tr><th>Payment for invoice</th><th>Period</th><th class="r">Amount (${esc(s.currency)})</th></tr></thead>
      <tbody>${p.allocations.map((a) => `<tr><td>${esc(a.number)}</td><td>${a.period_month ? monthLabel(a.period_month) : '-'}</td><td class="r">${money(a.amount)}</td></tr>`).join('')}</tbody></table>` : ''}
    ${p.unallocated > 0 && p.status === 'valid' ? `<div class="note">Advance payment carried forward: <b>${esc(s.currency)} ${money(p.unallocated)}</b></div>` : ''}
    ${p.notes ? `<div class="note"><b>Notes</b><br>${esc(p.notes)}</div>` : ''}
    <div class="sign"><div><span class="sname">${esc(s.company_name)}</span>Received by</div><div><span class="sname">${esc(p.parent_name)}</span>Parent / Guardian</div></div>
    <div class="foot">This is a computer generated receipt.</div>
  </div>`;
}

// ================================================================ invoices: list
route('/invoices', async ({ params }) => {
  const f = { q: params.q || '', status: params.status || '', month: params.month || '', from: params.from || '', to: params.to || '' };
  setView(`
    <div class="page-head"><div><h2>Invoices</h2><div class="sub">Tuition and fee invoices issued to parents</div></div>
      <div class="row"><a class="btn" href="#/billing">Monthly billing</a><a class="btn primary" href="#/invoices/new">+ New invoice</a></div></div>
    <div class="card">
      <div class="filters">
        <div class="search"><label class="fld">Search</label><input class="inp" id="fq" placeholder="Invoice no. or parent name" value="${esc(f.q)}"></div>
        <div><label class="fld">Status</label><select class="inp" id="fs">
          ${[['', 'All'], ['open', 'Open (unpaid + partial)'], ['overdue', 'Overdue'], ['unpaid', 'Unpaid'], ['partial', 'Partially paid'], ['paid', 'Paid'], ['void', 'Void']].map(([v, l]) => `<option value="${v}" ${f.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div><label class="fld">Billing month</label><input class="inp" type="month" id="fm" value="${esc(f.month)}"></div>
        <div><label class="fld">Issued from</label><input class="inp" type="date" id="ff" value="${esc(f.from)}"></div>
        <div><label class="fld">Issued to</label><input class="inp" type="date" id="ft" value="${esc(f.to)}"></div>
      </div>
      <div id="list"><div class="empty">Loading…</div></div>
    </div>`);
  const load = async () => {
    const rows = await get('/invoices' + qs({ q: $('#fq').value, status: $('#fs').value, month: $('#fm').value, from: $('#ff').value, to: $('#ft').value }));
    const live = rows.filter((r) => r.status !== 'void');
    $('#list').innerHTML = table([
      { h: 'Invoice no.', f: (r) => `<a href="#/invoices/${r.id}">${esc(r.number)}</a>` },
      { h: 'Parent', f: (r) => esc(r.parent_name) },
      { h: 'Period', f: (r) => (r.period_month ? monthLabel(r.period_month) : '<span class="muted">-</span>') },
      { h: 'Issued', f: (r) => fmtDate(r.issue_date) },
      { h: 'Due', f: (r) => fmtDate(r.due_date) },
      { h: 'Total', cls: 'r', f: (r) => money(r.total) },
      { h: 'Paid', cls: 'r', f: (r) => money(r.amount_paid) },
      { h: 'Balance', cls: 'r', f: (r) => (r.status === 'void' ? '-' : money(r.balance)) },
      { h: 'Status', f: (r) => statusBadge(r.status, r.overdue) },
    ], rows, {
      empty: 'No invoices match these filters.', href: (r) => `/invoices/${r.id}`,
      foot: `<tr><td colspan="5">${live.length} invoice${live.length === 1 ? '' : 's'} (excluding void)</td><td class="r">${money(live.reduce((s, r) => s + r.total, 0))}</td><td class="r">${money(live.reduce((s, r) => s + r.amount_paid, 0))}</td><td class="r">${money(live.reduce((s, r) => s + r.balance, 0))}</td><td></td></tr>`,
    });
  };
  const run = () => load().catch((e) => { $('#list').innerHTML = `<div class="empty">${esc(e.message)}</div>`; });
  $('#fq').oninput = debounce(run);
  ['fs', 'fm', 'ff', 'ft'].forEach((id) => { $('#' + id).onchange = run; });
  run();
});

// ================================================================ invoices: view
route('/invoices/(\\d+)', async ({ args }) => {
  const inv = await get('/invoices/' + args[0]);
  const s = state.settings;
  const overdue = (inv.status === 'unpaid' || inv.status === 'partial') && inv.due_date < todayStr();
  const msg = `Hi ${inv.parent_name}, this is ${s.company_name}. Invoice ${inv.number}${inv.period_month ? ' (' + monthLabel(inv.period_month) + ' tuition)' : ''}: total ${s.currency} ${money(inv.total)}, balance ${s.currency} ${money(inv.balance)}, due ${fmtDate(inv.due_date)}.` +
    (s.bank_account_no ? ` Payment to ${s.bank_name} ${s.bank_account_no} (${s.bank_account_name}).` : '') + ' Thank you.';
  const wa = waLink(inv.parent_phone, msg);
  setView(`
    <div class="page-head no-print"><div><div class="muted"><a href="#/invoices">← Invoices</a></div><h2>${esc(inv.number)} ${statusBadge(inv.status, overdue)}</h2>
      <div class="sub">${esc(inv.parent_name)} · ${rm(inv.total)}${inv.status !== 'void' ? ` · balance ${rm(inv.balance)}` : ''}</div></div>
      <div class="row">
        ${inv.status !== 'void' ? '<a class="btn" href="#/invoices/' + inv.id + '/edit">Edit</a>' : ''}
        ${inv.status === 'unpaid' || inv.status === 'partial' ? `<a class="btn primary" href="#/payments/new?parent=${inv.parent_id}&invoice=${inv.id}">Record payment</a>` : ''}
        ${wa && inv.status !== 'void' ? `<a class="btn" href="${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
        <button class="btn" id="printBtn">Print / Save PDF</button>
        ${inv.status !== 'void' ? '<button class="btn danger" id="voidBtn">Void</button>' : ''}
        ${inv.status === 'void' && state.user && state.user.role === 'admin' ? '<button class="btn danger" id="delBtn">Delete</button>' : ''}
      </div></div>
    ${invoiceSheet(inv)}`);
  const dl = $('#delBtn');
  if (dl) dl.onclick = async () => {
    if (!(await confirmBox(`Permanently delete void invoice ${inv.number}? It will be removed from the system and cannot be recovered.`, { okText: 'Delete invoice', danger: true }))) return;
    try { await del(`/invoices/${inv.id}`); toast('Invoice deleted'); location.hash = '#/invoices'; } catch (e) { toast(e.message, true); }
  };
  $('#printBtn').onclick = () => window.print();
  const v = $('#voidBtn');
  if (v) v.onclick = async () => {
    if (!(await confirmBox(`Void invoice ${inv.number}? This cannot be undone.`, { okText: 'Void invoice', danger: true }))) return;
    try { await post(`/invoices/${inv.id}/void`); toast('Invoice voided'); navigate(); } catch (e) { toast(e.message, true); }
  };
});

// ================================================================ invoices: create / edit
async function invoiceFormPage({ args, params }) {
  const id = args[0];
  const [parents, products] = await Promise.all([get('/parents?active=true'), get('/products?active=true')]);
  let inv = null;
  if (id) {
    inv = await get('/invoices/' + id);
    if (inv.status === 'void') throw new Error('A void invoice cannot be edited.');
  }
  const t = todayStr();
  const terms = state.settings.payment_terms_days;
  const dueDefault = (() => { const d = new Date(t + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + terms); return d.toISOString().slice(0, 10); })();
  let parentId = inv ? inv.parent_id : (params.parent ? Number(params.parent) : null);
  let parentData = null;
  let items = inv ? inv.items.map((i) => ({ product_id: i.product_id || '', student_id: i.student_id || '', description: i.description, qty: i.qty, unit_price: i.unit_price }))
    : [{ product_id: '', student_id: '', description: '', qty: 1, unit_price: 0 }];

  const isAdmin = !!(state.user && state.user.role === 'admin');
  setView(`
    <div class="page-head"><div><div class="muted"><a href="#/invoices">← Invoices</a></div><h2>${inv ? 'Edit ' + esc(inv.number) : 'New invoice'}</h2></div></div>
    <form class="card" id="invForm" novalidate>
      <div class="card-pad"><div id="formErr" class="alert-err hidden"></div>
        <div class="form-grid three">
          <div class="full" style="grid-column:span 3"><label class="fld">Parent *</label>${parentPicker('parentIn', parents, parentId, !!inv)}</div>
          <div><label class="fld">Issue date</label><input class="inp" type="date" id="issue" value="${inv ? inv.issue_date : t}"></div>
          <div><label class="fld">Due date</label><input class="inp" type="date" id="due" value="${inv ? inv.due_date : dueDefault}"></div>
          <div><label class="fld">Billing month (optional)</label><input class="inp" type="month" id="period" value="${inv ? (inv.period_month ? inv.period_month.slice(0, 7) : '') : thisMonth()}" ${inv && !isAdmin ? 'disabled' : ''}></div>
        </div>
        <div class="row between mt mb"><h3>Items</h3><button type="button" class="btn sm" id="fillBtn">Fill monthly fees from enrolments</button></div>
        <div class="table-wrap"><table class="items"><thead><tr><th style="width:19%">Subject / product</th><th style="width:17%">Student</th><th>Description *</th><th style="width:7%">Qty</th><th style="width:12%">Unit price</th><th class="right" style="width:11%">Amount</th><th style="width:3%"></th></tr></thead><tbody id="itemRows"></tbody></table></div>
        <button type="button" class="btn sm mt" id="addRow">+ Add line</button>
        <div class="row between mt" style="align-items:flex-start">
          <div class="grow" style="max-width:520px"><label class="fld">Notes (shown on invoice)</label><textarea class="inp" id="notes">${esc(inv ? inv.notes : '')}</textarea></div>
          <div class="totals"><div><span>Subtotal</span><b id="tSub">0.00</b></div>
            <div><span>Discount (${esc(cur())})</span><input class="inp" id="disc" type="number" min="0" step="0.01" style="width:120px;text-align:right" value="${inv ? inv.discount : 0}"></div>
            <div><span>Ref Commission (${esc(cur())})</span><input class="inp" id="refComm" type="number" min="0" step="0.01" style="width:120px;text-align:right" value="${inv ? (inv.ref_commission || 0) : 0}"></div>
            <div class="grand"><span>Total</span><span id="tTot">0.00</span></div></div>
        </div>
      </div>
      <div class="modal-foot" style="border-radius:0 0 10px 10px"><a class="btn" href="#/invoices">Cancel</a><button class="btn primary" type="submit" id="saveBtn">${inv ? 'Save changes' : 'Create invoice'}</button></div>
    </form>`);

  const rowsEl = $('#itemRows');
  const studentOpts = (sel) => `<option value="">-</option>` + (parentData ? parentData.students.map((s) => `<option value="${s.id}" ${String(s.id) === String(sel) ? 'selected' : ''}>${esc(s.name)}</option>`).join('') : '');
  const productOpts = (sel) => `<option value="">Custom</option>` + products.map((p) => `<option value="${p.id}" ${String(p.id) === String(sel) ? 'selected' : ''}>${esc(p.name)}</option>`).join('');

  function recalc() {
    const sub = round2(items.reduce((s, it) => s + num(it.qty) * num(it.unit_price), 0));
    const disc = Math.max(num($('#disc').value), 0);
    const refComm = Math.max(num($('#refComm').value), 0);
    $('#tSub').textContent = money(sub);
    $('#tTot').textContent = money(Math.max(sub - disc - refComm, 0));
    $$('[data-amt]', rowsEl).forEach((el) => { const it = items[el.dataset.amt]; el.textContent = money(num(it.qty) * num(it.unit_price)); });
  }
  function renderRows() {
    rowsEl.innerHTML = items.map((it, i) => `<tr data-i="${i}">
      <td><select class="inp" data-f="product_id">${productOpts(it.product_id)}</select></td>
      <td><select class="inp" data-f="student_id">${studentOpts(it.student_id)}</select></td>
      <td><input class="inp" data-f="description" value="${esc(it.description)}" placeholder="e.g. Mathematics - Aisyah (Oct 2026)"></td>
      <td><input class="inp" data-f="qty" type="number" min="0.01" step="0.01" value="${it.qty}"></td>
      <td><input class="inp" data-f="unit_price" type="number" step="0.01" value="${it.unit_price}"></td>
      <td class="right"><b data-amt="${i}">0.00</b></td>
      <td><button type="button" class="btn sm danger" data-del="${i}" title="Remove">×</button></td></tr>`).join('');
    recalc();
  }
  rowsEl.addEventListener('input', (e) => {
    const tr = e.target.closest('tr'); if (!tr || !e.target.dataset.f) return;
    const it = items[tr.dataset.i]; const f = e.target.dataset.f;
    if (f === 'product_id' || f === 'student_id') return;
    it[f] = e.target.value; recalc();
  });
  rowsEl.addEventListener('change', (e) => {
    const tr = e.target.closest('tr'); if (!tr || !e.target.dataset.f) return;
    const it = items[tr.dataset.i]; const f = e.target.dataset.f;
    if (f === 'product_id') {
      it.product_id = e.target.value;
      const p = products.find((x) => String(x.id) === String(e.target.value));
      if (p) {
        it.unit_price = p.price;
        if (!it.description.trim() || it.autoDesc) { it.description = p.name; it.autoDesc = true; }
      }
      renderRows();
    } else if (f === 'student_id') {
      it.student_id = e.target.value;
      const s = parentData && parentData.students.find((x) => String(x.id) === String(e.target.value));
      const p = products.find((x) => String(x.id) === String(it.product_id));
      if (s && p && it.autoDesc) { it.description = `${p.name} - ${s.name}`; renderRows(); }
    }
  });
  rowsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    items.splice(Number(b.dataset.del), 1);
    if (!items.length) items.push({ product_id: '', student_id: '', description: '', qty: 1, unit_price: 0 });
    renderRows();
  });
  $('#addRow').onclick = () => { items.push({ product_id: '', student_id: '', description: '', qty: 1, unit_price: 0 }); renderRows(); };
  $('#disc').oninput = recalc;
  $('#refComm').oninput = recalc;

  async function loadParent() {
    parentId = parentPickerValue($('#parentIn'), parents);
    parentData = parentId ? await get('/parents/' + parentId) : null;
    renderRows();
  }
  if (parentId) { parentData = await get('/parents/' + parentId); }
  $('#parentIn').addEventListener('change', () => loadParent().catch((e) => toast(e.message, true)));
  renderRows();

  $('#fillBtn').onclick = async () => {
    if (!parentData) return toast('Choose a parent first', true);
    const month = $('#period').value || thisMonth();
    const fresh = [];
    parentData.students.filter((s) => s.status === 'active').forEach((s) => {
      s.enrolments.forEach((e) => fresh.push({ product_id: e.product_id, student_id: s.id, description: `${e.product_name} - ${s.name} (${monthLabel(month)})`, qty: e.billing_type === 'hourly' ? (Number(e.hours_per_month) || 1) : 1, unit_price: e.monthly_fee }));
    });
    if (!fresh.length) return toast('This parent has no active enrolments', true);
    const hasData = items.some((it) => it.description.trim());
    if (hasData && !(await confirmBox('Replace the current lines with monthly fees from enrolments?', { okText: 'Replace' }))) return;
    items = fresh; renderRows();
  };

  $('#invForm').onsubmit = async (e) => {
    e.preventDefault();
    const err = $('#formErr'); err.classList.add('hidden');
    const btn = $('#saveBtn'); btn.disabled = true;
    try {
      if (!parentId) throw new Error('Please choose a parent from the list');
      const payload = {
        parent_id: parentId, issue_date: $('#issue').value, due_date: $('#due').value,
        period_month: (!inv || isAdmin) ? ($('#period').value || null) : undefined, discount: num($('#disc').value), ref_commission: num($('#refComm').value), notes: $('#notes').value,
        items: items.filter((it) => it.description.trim() || num(it.unit_price) !== 0).map((it) => ({
          product_id: it.product_id || null, student_id: it.student_id || null, description: it.description, qty: num(it.qty) || 1, unit_price: num(it.unit_price),
        })),
      };
      const saved = inv ? await put('/invoices/' + inv.id, payload) : await post('/invoices', payload);
      toast(inv ? 'Invoice updated' : 'Invoice ' + saved.number + ' created');
      location.hash = '#/invoices/' + saved.id;
    } catch (ex) { err.textContent = ex.message; err.classList.remove('hidden'); err.scrollIntoView({ block: 'center' }); btn.disabled = false; }
  };
}
route('/invoices/new', invoiceFormPage);
route('/invoices/(\\d+)/edit', invoiceFormPage);

// ================================================================ payments: list
route('/payments', async ({ params }) => {
  setView(`
    <div class="page-head"><div><h2>Payments &amp; Receipts</h2><div class="sub">Fees received from parents</div></div>
      <a class="btn primary" href="#/payments/new">+ Record payment</a></div>
    <div class="card">
      <div class="filters">
        <div class="search"><label class="fld">Search</label><input class="inp" id="fq" placeholder="Receipt no., parent or reference" value="${esc(params.q || '')}"></div>
        <div><label class="fld">Method</label><select class="inp" id="fmth"><option value="">All</option>${Object.entries(METHOD_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div><label class="fld">From</label><input class="inp" type="date" id="ff" value="${esc(params.from || '')}"></div>
        <div><label class="fld">To</label><input class="inp" type="date" id="ft" value="${esc(params.to || '')}"></div>
        <div><label class="fld">Status</label><select class="inp" id="fst"><option value="">All</option><option value="valid">Valid</option><option value="void">Void</option></select></div>
      </div>
      <div id="list"><div class="empty">Loading…</div></div>
    </div>`);
  const load = async () => {
    const rows = await get('/payments' + qs({ q: $('#fq').value, method: $('#fmth').value, from: $('#ff').value, to: $('#ft').value, status: $('#fst').value }));
    const valid = rows.filter((r) => r.status === 'valid');
    $('#list').innerHTML = table([
      { h: 'Receipt no.', f: (r) => `<a href="#/payments/${r.id}">${esc(r.receipt_no)}</a>` },
      { h: 'Date', f: (r) => fmtDate(r.payment_date) },
      { h: 'Parent', f: (r) => esc(r.parent_name) },
      { h: 'Method', f: (r) => esc(methodLabel(r.method)) },
      { h: 'Reference', f: (r) => esc(r.reference) },
      { h: 'Applied to', f: (r) => (r.invoices ? esc(r.invoices) : '<span class="muted">Advance</span>') },
      { h: 'Amount', cls: 'r', f: (r) => money(r.amount) },
      { h: 'Status', f: (r) => statusBadge(r.status) },
    ], rows, {
      empty: 'No payments found.', href: (r) => `/payments/${r.id}`,
      foot: `<tr><td colspan="6">${valid.length} valid payment${valid.length === 1 ? '' : 's'}</td><td class="r">${money(valid.reduce((s, r) => s + r.amount, 0))}</td><td></td></tr>`,
    });
  };
  const run = () => load().catch((e) => { $('#list').innerHTML = `<div class="empty">${esc(e.message)}</div>`; });
  $('#fq').oninput = debounce(run);
  ['fmth', 'ff', 'ft', 'fst'].forEach((id) => { $('#' + id).onchange = run; });
  run();
});

// ================================================================ payments: record
route('/payments/new', async ({ params }) => {
  const parents = await get('/parents?active=true');
  let parentId = params.parent ? Number(params.parent) : null;
  const preferInvoice = params.invoice ? Number(params.invoice) : null;
  let open = [];
  let manual = false;

  setView(`
    <div class="page-head"><div><div class="muted"><a href="#/payments">← Payments</a></div><h2>Record payment</h2></div></div>
    <form class="card" id="payForm" novalidate><div class="card-pad">
      <div id="formErr" class="alert-err hidden"></div>
      <div class="form-grid three">
        <div style="grid-column:span 3"><label class="fld">Parent *</label>${parentPicker('parentIn', parents, parentId)}</div>
        <div><label class="fld">Payment date</label><input class="inp" type="date" id="pdate" value="${todayStr()}"></div>
        <div><label class="fld">Method</label><select class="inp" id="pmethod">${Object.entries(METHOD_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div><label class="fld">Reference / cheque no.</label><input class="inp" id="pref" placeholder="Bank ref, DuitNow ref…"></div>
        <div><label class="fld">Amount received (${esc(cur())}) *</label><input class="inp" type="number" min="0.01" step="0.01" id="pamt"></div>
        <div style="grid-column:span 2"><label class="fld">Notes</label><input class="inp" id="pnotes"></div>
      </div>
      <h3 class="mt mb">Apply to invoices</h3>
      <div id="openBox" class="muted">Choose a parent to see their open invoices.</div>
      <div class="row between mt"><div id="allocSummary" class="muted"></div><button type="button" class="btn sm hidden" id="autoBtn">Apply oldest first</button></div>
    </div>
    <div class="modal-foot" style="border-radius:0 0 10px 10px"><a class="btn" href="#/payments">Cancel</a><button class="btn primary" type="submit" id="saveBtn">Save payment</button></div></form>`);

  const amountEl = $('#pamt');
  function inputs() { return $$('.alloc'); }
  function summary() {
    const amt = round2(num(amountEl.value));
    const alloc = round2(inputs().reduce((s, i) => s + num(i.value), 0));
    const left = round2(amt - alloc);
    const box = $('#allocSummary');
    if (!open.length) { box.innerHTML = amt > 0 ? `No open invoices: the full ${rm(amt)} will be saved as an advance payment.` : ''; return; }
    box.innerHTML = `Applied: <b>${rm(alloc)}</b> · ` + (left < 0 ? `<span style="color:var(--red)">Over-applied by ${rm(-left)}</span>` : `Advance / unapplied: <b>${rm(left)}</b>`);
  }
  function distribute() {
    let left = round2(num(amountEl.value));
    inputs().forEach((i) => {
      const bal = num(i.dataset.bal);
      const take = Math.max(Math.min(bal, left), 0);
      i.value = take > 0 ? take.toFixed(2) : '';
      left = round2(left - take);
    });
    summary();
  }
  async function loadOpen() {
    parentId = parentPickerValue($('#parentIn'), parents);
    const box = $('#openBox');
    if (!parentId) { open = []; box.innerHTML = 'Choose a parent to see their open invoices.'; $('#autoBtn').classList.add('hidden'); summary(); return; }
    open = await get(`/parents/${parentId}/open-invoices`);
    if (preferInvoice) open.sort((a, b) => (b.id === preferInvoice) - (a.id === preferInvoice));
    if (!open.length) { box.innerHTML = '<div class="empty">This parent has no open invoices. The payment will be kept as an advance.</div>'; $('#autoBtn').classList.add('hidden'); summary(); return; }
    $('#autoBtn').classList.remove('hidden');
    box.innerHTML = table([
      { h: 'Invoice', f: (r) => `<a href="#/invoices/${r.id}" target="_blank">${esc(r.number)}</a>` },
      { h: 'Period', f: (r) => (r.period_month ? monthLabel(r.period_month) : '-') },
      { h: 'Due', f: (r) => fmtDate(r.due_date) + (r.due_date < todayStr() ? ' <span class="badge overdue">Overdue</span>' : '') },
      { h: 'Balance', cls: 'r', f: (r) => money(r.balance) },
      { h: 'Pay now', cls: 'r', f: (r) => `<input class="inp alloc" style="width:120px;text-align:right" type="number" min="0" step="0.01" max="${r.balance}" data-id="${r.id}" data-bal="${r.balance}">` },
    ], open);
    if (preferInvoice && !amountEl.value) { const inv = open.find((o) => o.id === preferInvoice); if (inv) amountEl.value = inv.balance.toFixed(2); }
    manual = false; distribute();
  }
  amountEl.oninput = () => { if (!manual) distribute(); else summary(); };
  $('#autoBtn').onclick = () => { manual = false; distribute(); };
  $('#openBox').addEventListener('input', (e) => { if (e.target.classList.contains('alloc')) { manual = true; summary(); } });
  $('#parentIn').addEventListener('change', () => loadOpen().catch((e) => toast(e.message, true)));
  if (parentId) await loadOpen();

  $('#payForm').onsubmit = async (e) => {
    e.preventDefault();
    const err = $('#formErr'); err.classList.add('hidden');
    const btn = $('#saveBtn'); btn.disabled = true;
    try {
      if (!parentId) throw new Error('Please choose a parent from the list');
      const amount = round2(num(amountEl.value));
      if (!(amount > 0)) throw new Error('Enter the amount received');
      const allocations = inputs().filter((i) => num(i.value) > 0).map((i) => ({ invoice_id: Number(i.dataset.id), amount: num(i.value) }));
      if (round2(allocations.reduce((s, a) => s + a.amount, 0)) > amount + 0.004) throw new Error('Applied amount is more than the amount received');
      const saved = await post('/payments', { parent_id: parentId, payment_date: $('#pdate').value, method: $('#pmethod').value, reference: $('#pref').value, amount, notes: $('#pnotes').value, allocations });
      toast('Receipt ' + saved.receipt_no + ' saved');
      location.hash = '#/payments/' + saved.id;
    } catch (ex) { err.textContent = ex.message; err.classList.remove('hidden'); err.scrollIntoView({ block: 'center' }); btn.disabled = false; }
  };
});

// ================================================================ payments: view / receipt
route('/payments/(\\d+)', async ({ args }) => {
  const p = await get('/payments/' + args[0]);
  const s = state.settings;
  const parent = await get('/parents/' + p.parent_id);
  const msg = `Hi ${p.parent_name}, we have received ${s.currency} ${money(p.amount)} on ${fmtDate(p.payment_date)} (${methodLabel(p.method)}). Receipt ${p.receipt_no}. Thank you! - ${s.company_name}`;
  const wa = waLink(parent.phone, msg);
  setView(`
    <div class="page-head no-print"><div><div class="muted"><a href="#/payments">← Payments</a></div><h2>${esc(p.receipt_no)} ${statusBadge(p.status)}</h2>
      <div class="sub">${esc(p.parent_name)} · ${rm(p.amount)}${p.unallocated > 0 && p.status === 'valid' ? ` · ${rm(p.unallocated)} not yet applied` : ''}</div></div>
      <div class="row">
        ${p.status === 'valid' && p.unallocated > 0 ? '<button class="btn primary" id="allocBtn">Apply advance to invoices</button>' : ''}
        ${wa && p.status === 'valid' ? `<a class="btn" href="${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
        <button class="btn" id="printBtn">Print / Save PDF</button>
        ${p.status === 'valid' ? '<button class="btn danger" id="voidBtn">Void</button>' : ''}
      </div></div>
    ${receiptSheet(p)}`);
  $('#printBtn').onclick = () => window.print();
  const a = $('#allocBtn');
  if (a) a.onclick = async () => {
    if (!(await confirmBox(`Apply ${rm(p.unallocated)} to this parent's open invoices, oldest first?`, { okText: 'Apply' }))) return;
    try { await post(`/payments/${p.id}/allocate`, { auto_allocate: true }); toast('Applied'); navigate(); } catch (e) { toast(e.message, true); }
  };
  const v = $('#voidBtn');
  if (v) v.onclick = async () => {
    if (!(await confirmBox(`Void receipt ${p.receipt_no}? Linked invoices will become unpaid again.`, { okText: 'Void payment', danger: true }))) return;
    try { await post(`/payments/${p.id}/void`); toast('Payment voided'); navigate(); } catch (e) { toast(e.message, true); }
  };
});

// ================================================================ monthly billing
route('/billing', async ({ params }) => {
  const month = /^\d{4}-\d{2}$/.test(params.month || '') ? params.month : thisMonth();
  setView(`
    <div class="page-head"><div><h2>Monthly Billing</h2><div class="sub">Create one invoice per parent from active student enrolments</div></div></div>
    <div class="card">
      <div class="filters">
        <div><label class="fld">Billing month</label><input class="inp" type="month" id="bm" value="${month}"></div>
        <div><label class="fld">Issue date</label><input class="inp" type="date" id="bi" value="${todayStr()}"></div>
        <div><label class="fld">Due date (optional)</label><input class="inp" type="date" id="bd"></div>
        <div class="grow"></div>
        <button class="btn primary" id="genBtn" disabled>Generate invoices</button>
      </div>
      <div id="list"><div class="empty">Loading…</div></div>
    </div>
    <p class="muted mt">For subjects billed <b>by the hour</b>, type the hours attended this month next to each one (the student's usual hours are filled in if you saved them). Subjects left at 0 hours are not invoiced. Parents already billed for the month are skipped, so it is safe to run this again after adding new enrolments. Due date defaults to day ${state.settings.default_due_day} of the billing month (see Company Settings).</p>`);
  let data = null;
  const load = async () => {
    const m = $('#bm').value;
    if (!m) return;
    data = await get('/invoices/monthly-preview?month=' + m);
    const pending = data.parents.filter((p) => !p.already_billed);
    $('#list').innerHTML = table([
      { h: '', f: (r) => (r.already_billed ? '' : `<input type="checkbox" class="pick" data-id="${r.parent_id}" checked>`) },
      { h: 'Parent', f: (r) => `<a href="#/parents/${r.parent_id}">${esc(r.parent_name)}</a>` },
      { h: 'Fees', f: (r) => r.items.map((i) => (i.billing_type === 'hourly'
          ? `<div class="muted" style="font-size:12.5px;margin:3px 0">${esc(i.description.replace(/ - [\d.]+ hrs? @.*$/, ''))} — <input class="inp hrs" type="number" step="0.5" min="0" max="744" style="width:84px;padding:3px 6px" data-enr="${i.enrolment_id}" data-rate="${i.unit_price}" data-p="${r.parent_id}" value="${i.hours || ''}" placeholder="hours" ${r.already_billed ? 'disabled' : ''}> hrs × ${money(i.unit_price)}</div>`
          : `<div class="muted" style="font-size:12.5px">${esc(i.description)} — ${money(i.unit_price)}</div>`)).join('') },
      { h: 'Total', cls: 'r', f: (r) => `<b data-tot="${r.parent_id}">${money(r.total)}</b>` },
      { h: 'Status', f: (r) => (r.already_billed ? '<span class="badge paid">Already billed</span>' : '<span class="badge unpaid">To bill</span>') },
    ], data.parents, {
      empty: 'No active enrolments for this month. Add subjects to students first.',
      foot: data.parents.length ? `<tr><td></td><td colspan="2">${pending.length} to bill · ${data.parents.length - pending.length} already billed</td><td class="r" id="grandTot">${money(pending.reduce((s, r) => s + r.total, 0))}</td><td></td></tr>` : '',
    });
    // hourly subjects: typing the hours updates that parent's total and the grand total straight away
    const recalc = () => {
      let grand = 0;
      data.parents.forEach((p) => {
        const t = p.items.reduce((s, i) => s + (i.billing_type === 'hourly'
          ? (Number(($('.hrs[data-enr="' + i.enrolment_id + '"]') || {}).value) || 0) * i.unit_price : i.unit_price), 0);
        const el = $('[data-tot="' + p.parent_id + '"]'); if (el) el.textContent = money(t);
        if (!p.already_billed) grand += t;
      });
      const g = $('#grandTot'); if (g) g.textContent = money(grand);
    };
    $$('.hrs').forEach((i) => { i.oninput = recalc; });
    recalc();
    $('#genBtn').disabled = !pending.length;
    $('#genBtn').textContent = pending.length ? `Generate ${pending.length} invoice${pending.length > 1 ? 's' : ''}` : 'Nothing to generate';
  };
  const run = () => load().catch((e) => { $('#list').innerHTML = `<div class="empty">${esc(e.message)}</div>`; });
  $('#bm').onchange = run;
  $('#genBtn').onclick = async () => {
    const ids = $$('.pick').filter((c) => c.checked).map((c) => Number(c.dataset.id));
    if (!ids.length) return toast('Select at least one parent', true);
    if (!(await confirmBox(`Create ${ids.length} invoice${ids.length > 1 ? 's' : ''} for ${monthLabel($('#bm').value)}?`, { okText: 'Generate' }))) return;
    $('#genBtn').disabled = true;
    try {
      const hours = {};
      $$('.hrs').forEach((i) => { if (!i.disabled) hours[i.dataset.enr] = i.value === '' ? 0 : Number(i.value); });
      const r = await post('/invoices/generate-monthly', { month: $('#bm').value, parent_ids: ids, hours, issue_date: $('#bi').value || undefined, due_date: $('#bd').value || undefined });
      toast(`${r.created.length} invoice${r.created.length === 1 ? '' : 's'} created`);
      location.hash = '#/invoices?month=' + $('#bm').value;
    } catch (e) { toast(e.message, true); $('#genBtn').disabled = false; }
  };
  run();
});
