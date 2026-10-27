/* =====================================================================
   First-run setup page: setup code -> Supabase connection -> admin account
   ===================================================================== */
'use strict';

function showSetup(st) {
  const saved = st.db_configured && st.db_ok;            // a working connection is already saved/in the environment
  let adminNeeded = true;                                // turns false if the chosen database already has an admin

  $('#root').innerHTML = `
  <div class="login-wrap"><form class="login-card setup-card" id="setupForm" novalidate>
    <img class="brand-logo" src="/img/logo.png" alt="Trifecta Academy">
    <h1>Welcome to Trifecta Academy</h1>
    <p>First-time setup. This takes about two minutes.</p>
    <div class="alert-err hidden" id="setupErr"></div>

    <h2><span class="num">1</span> Setup code</h2>
    <p class="hint">Proves you own this server. Find it in the server log:
      on Render open your service → <b>Logs</b> and look for <b>FIRST-TIME SETUP REQUIRED</b>; running on your own computer, it is in the terminal.</p>
    <input class="inp code-in" name="code" autocomplete="off" spellcheck="false" placeholder="XXXX-XXXX-XXXX" required autofocus>

    <h2><span class="num">2</span> Supabase database</h2>
    ${st.db_error ? `<div class="alert-err">The saved connection did not work: ${esc(st.db_error)}</div>` : ''}
    ${saved ? `<div class="alert-ok" id="savedNote">A working database connection is already ${st.db_from_env ? 'set in the environment (DATABASE_URL)' : 'saved'}. <a href="#" id="changeDb">Use a different database</a></div>` : ''}
    <div id="dbBox" class="${saved ? 'hidden' : ''}">
      <ol class="hint">
        <li>In Supabase open your project and click <b>Connect</b> (top of the page).</li>
        <li>Choose <b>Session pooler</b> and copy the string. <i>Not</i> "Direct connection" (it does not work on Render).</li>
        <li>Replace <code>[YOUR-PASSWORD]</code> with your database password, then paste it here.</li>
      </ol>
      <input class="inp" type="password" name="database_url" autocomplete="off" spellcheck="false" placeholder="postgresql://postgres.xxxx:password@aws-0-…pooler.supabase.com:5432/postgres">
      <div class="inline mt" style="margin-top:8px"><button type="button" class="btn sm" id="testBtn">Test connection</button>
        <label class="muted" style="font-size:12.5px"><input type="checkbox" id="showUrl"> Show</label></div>
    </div>
    <div id="testRes"></div>

    <div id="adminBox">
      <h2><span class="num">3</span> Admin account</h2>
      <p class="hint">You will sign in with this. You can add more staff later under Users.</p>
      <div class="row2 mb"><div><label class="fld">Name</label><input class="inp" name="admin_name" autocomplete="name" placeholder="e.g. Puan Siti"></div>
        <div><label class="fld">Email</label><input class="inp" type="email" name="admin_email" autocomplete="username" placeholder="you@trifecta.my"></div></div>
      <div class="row2"><div><label class="fld">Password (min. 8 characters)</label><input class="inp" type="password" name="admin_password" autocomplete="new-password"></div>
        <div><label class="fld">Confirm password</label><input class="inp" type="password" name="admin_password2" autocomplete="new-password"></div></div>
    </div>

    <label class="muted" style="display:flex;gap:8px;align-items:flex-start;margin:18px 0 16px;font-size:13px">
      <input type="checkbox" name="sample_data" style="margin-top:3px"> <span>Also add sample data (2 parents, 3 students) so I can try the system. Leave this off for a real centre.</span></label>
    <button class="btn primary" style="width:100%;justify-content:center" type="submit" id="setupBtn">Set up system</button>
    <p class="hint" style="margin:12px 0 0">This creates the tables and default subjects in your database. Nothing is deleted if they already exist.</p>
  </form></div>`;

  const f = $('#setupForm');
  const err = (m) => { const e = $('#setupErr'); e.textContent = m || ''; e.classList.toggle('hidden', !m); if (m) e.scrollIntoView({ block: 'center' }); };
  const dbUrl = () => (saved && $('#dbBox').classList.contains('hidden') ? '' : f.database_url.value.trim());

  if (saved) $('#changeDb').onclick = (e) => { e.preventDefault(); $('#dbBox').classList.remove('hidden'); $('#savedNote').classList.add('hidden'); f.database_url.focus(); };
  $('#showUrl').onchange = (e) => { f.database_url.type = e.target.checked ? 'text' : 'password'; };

  async function testConnection() {
    err('');
    const out = $('#testRes'); const btn = $('#testBtn');
    if (!f.code.value.trim()) { f.code.focus(); return err('Enter the setup code first (step 1).'); }
    btn.disabled = true; out.innerHTML = '<p class="hint">Connecting…</p>';
    try {
      const r = await post('/setup/test', { code: f.code.value, database_url: dbUrl() });
      adminNeeded = r.user_count === 0;
      $('#adminBox').classList.toggle('hidden', !adminNeeded);
      out.innerHTML = `<div class="alert-ok">Connected to database “${esc(r.database)}”. ${!r.has_schema ? 'The tables will be created for you.' : adminNeeded ? 'Tables are already installed.' : 'Tables and an admin account already exist, so you can skip step 3.'}</div>`;
      return true;
    } catch (ex) { out.innerHTML = `<div class="alert-err">${esc(ex.message)}</div>`; return false; }
    finally { btn.disabled = false; }
  }
  $('#testBtn').onclick = testConnection;

  f.onsubmit = async (e) => {
    e.preventDefault(); err('');
    const url = dbUrl();
    if (!f.code.value.trim()) return err('Enter the setup code (step 1).');
    if (!url && !saved) return err('Paste the Supabase connection string (step 2).');
    if (adminNeeded) {
      if (!f.admin_name.value.trim()) return err('Enter the admin name (step 3).');
      if (!f.admin_email.value.trim()) return err('Enter the admin email (step 3).');
      if (f.admin_password.value.length < 8) return err('The admin password must be at least 8 characters.');
      if (f.admin_password.value !== f.admin_password2.value) return err('The two passwords do not match.');
    }
    const btn = $('#setupBtn'); btn.disabled = true; btn.textContent = 'Setting up… (creating tables)';
    try {
      const r = await post('/setup/complete', {
        code: f.code.value, database_url: url, sample_data: f.sample_data.checked,
        admin_name: f.admin_name.value, admin_email: f.admin_email.value, admin_password: f.admin_password.value,
      });
      setupDone(r, url, f.admin_email.value.trim(), st);
    } catch (ex) { err(ex.message); btn.disabled = false; btn.textContent = 'Set up system'; }
  };
}

function setupDone(r, url, email, st) {
  const needEnv = !st.db_from_env && (r.is_render || !r.persisted);
  $('#root').innerHTML = `
  <div class="login-wrap"><div class="login-card setup-card">
    <img class="brand-logo" src="/img/logo.png" alt="Trifecta Academy">
    <h1>Setup complete</h1>
    <p>${r.admin_created ? `Your admin account <b>${esc(email)}</b> is ready.` : 'The database already had an admin account, so no new one was created.'}</p>
    ${needEnv ? `<div class="alert-warn"><b>One more step so the connection is remembered.</b><br>
      ${r.is_render ? 'Render’s free plan forgets files whenever the app restarts or wakes from sleep, so the saved connection would be lost.' : 'The connection could not be saved to a file on this server.'}
      Add it as a permanent setting:
      <ol class="hint" style="margin-top:6px"><li>Render dashboard → your service → <b>Environment</b></li>
      <li>Add variable <code>DATABASE_URL</code> and paste the connection string</li><li>Save (Render restarts the app)</li></ol>
      <button type="button" class="btn sm" id="copyUrl">Copy connection string</button> <span class="muted" id="copied"></span>
      ${r.is_render ? '<br><span class="muted" style="font-size:12.5px">Your admin account lives in Supabase, so it is safe. Only the connection string needs this.</span>' : ''}</div>` : ''}
    <button class="btn primary" style="width:100%;justify-content:center" id="goLogin">Go to sign in</button>
  </div></div>`;
  const c = $('#copyUrl');
  if (c) c.onclick = async () => {
    try { await navigator.clipboard.writeText(url || ''); $('#copied').textContent = 'Copied'; }
    catch (e) { $('#copied').textContent = 'Copy failed: select the text in the setup form instead'; }
  };
  $('#goLogin').onclick = () => { location.hash = ''; location.reload(); };
}
