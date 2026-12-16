// Style Tracker: start-up, sign-in, password change, idle sign-out, live updates.
'use strict';

function view(name) {
  ['loginView', 'pwdView', 'appView'].forEach(function (v) { $(v).classList.toggle('hidden', v !== name); });
  $('bootMsg').classList.add('hidden');
}

async function boot() {
  var s = (await sb.auth.getSession()).data.session;
  if (!s) { view('loginView'); return; }
  if (idleTooLong()) { await signOut('You were signed out after a long time without use.'); return; }
  try {
    App.me = await rpc('session_start');
  } catch (e) {
    await sb.auth.signOut();
    view('loginView'); $('lgErr').textContent = errText(e); return;
  }
  if (App.me.must_change_password) { showPwd(true); return; }
  await startApp();
}

function fillSeasonSelect() {
  var sel = clear($('seasonSel'));
  App.lists.seasons.forEach(function (x) { sel.appendChild(h('option', { value: x.id, text: x.code + (x.status === 'closed' ? ' (closed)' : ''), selected: x.id === App.season })); });
}

async function startApp() {
  await loadLists();
  var seasons = App.lists.seasons;
  var saved = +localStorage.getItem('st-season');
  var def = seasons.find(function (x) { return x.id === saved; }) || seasons.find(function (x) { return x.is_default; }) || seasons[seasons.length - 1];
  App.season = def ? def.id : null;
  fillSeasonSelect();
  App.started = true;
  $('who').textContent = App.me.display_name + ' · ' + words(App.me.role) + (App.me.team_name ? ' · ' + App.me.team_name : '');
  view('appView');
  touch();
  showTab(localStorage.getItem('st-tab') || 'styles');
  Bell.load();
  Badges.load();
  live();
  Helper.init();
}

// ---------- sign-in ----------
$('loginForm').addEventListener('submit', async function (e) {
  e.preventDefault();
  var btn = $('lgBtn'); btn.disabled = true; $('lgErr').textContent = '';
  try {
    var d = await callFunction('login', { action: 'login', login: $('lgUser').value.trim(), password: $('lgPass').value });
    var r = await sb.auth.setSession({ access_token: d.access_token, refresh_token: d.refresh_token });
    if (r.error) throw r.error;
    $('lgPass').value = '';
    touch();
    await boot();
  } catch (err) {
    $('lgErr').textContent = errText(err);
  } finally { btn.disabled = false; }
});

function showPwd(forced) {
  view('pwdView');
  $('pwdWhy').textContent = forced ? 'Please choose your own password before you start.' : 'Choose a new password.';
  $('pwdCancel').classList.toggle('hidden', !!forced);
  $('pwErr').textContent = '';
  if (forced) $('pwdCancel').onclick = null;
}
$('pwdCancel').addEventListener('click', function () { view('appView'); });
$('btnPwd').addEventListener('click', function () { showPwd(false); });
$('pwdForm').addEventListener('submit', async function (e) {
  e.preventDefault();
  $('pwErr').textContent = '';
  if ($('pwNew').value !== $('pwNew2').value) { $('pwErr').textContent = 'The two new passwords are not the same.'; return; }
  try {
    await callFunction('login', { action: 'change_password', current: $('pwCur').value, new: $('pwNew').value }, true);
    ['pwCur', 'pwNew', 'pwNew2'].forEach(function (i) { $(i).value = ''; });
    toast('Password changed.');
    App.me = await rpc('session_start');
    if (App.started) view('appView'); else await startApp();
  } catch (err) { $('pwErr').textContent = errText(err); }
});

async function signOut(msg) {
  try { await sb.auth.signOut(); } catch (e) { /* already signed out */ }
  if (App.channel) { sb.removeChannel(App.channel); App.channel = null; }
  App.me = null;
  $('helpPanel').classList.add('hidden'); $('helpFab').classList.add('hidden');
  location.hash = '';
  view('loginView');
  $('lgErr').textContent = msg || '';
  setTimeout(function () { if (msg) location.reload(); }, msg ? 4000 : 0);
}
$('btnLogout').addEventListener('click', function () { signOut(); location.reload(); });

// ---------- idle sign-out (6 hours by default) ----------
function idleHours() { var v = App.lists.settings.idle_logout_hours; return v ? +v : 6; }
function touch() { localStorage.setItem('st-last-active', String(Date.now())); }
function idleTooLong() {
  var last = +localStorage.getItem('st-last-active');
  return last && Date.now() - last > idleHours() * 3600 * 1000;
}
['click', 'keydown'].forEach(function (ev) {
  document.addEventListener(ev, function () { if (App.me) touch(); }, { passive: true });
});
setInterval(function () { if (App.me && idleTooLong()) signOut('You were signed out after ' + idleHours() + ' hours without use.'); }, 60000);

// ---------- season and tabs ----------
$('seasonSel').addEventListener('change', function () {
  App.season = +this.value;
  localStorage.setItem('st-season', App.season);
  Object.keys(App.tabs).forEach(function (k) { if (App.tabs[k].seasonChanged) App.tabs[k].seasonChanged(); });
  showTab(App.current);
});
$('tabs').addEventListener('click', function (e) {
  var b = e.target.closest('button[data-tab]'); if (b) showTab(b.getAttribute('data-tab'));
});
$('btnBell').addEventListener('click', function () {
  var p = $('notifPanel'); p.classList.toggle('hidden');
  if (!p.classList.contains('hidden')) Bell.draw();
});
$('npClose').addEventListener('click', function () { $('notifPanel').classList.add('hidden'); });
$('npAll').addEventListener('click', async function () { await rpc('notifications_mark_read', { p_ids: null }).catch(function () {}); Bell.load(); });

// ---------- badges ----------
var Badges = {
  async load() {
    if (!App.me) return;
    try {
      var n = await Approvals.waitingCount();
      $('apprBadge').textContent = n; $('apprBadge').classList.toggle('hidden', !n);
    } catch (e) { /* ignore */ }
    try {
      var conv = await rpc('messages_overview');
      var u = conv.reduce(function (a, c) { return a + (+c.unread || 0); }, 0);
      $('msgBadge').textContent = u; $('msgBadge').classList.toggle('hidden', !u);
    } catch (e) { /* ignore */ }
  }
};

// ---------- live updates (bell, messages) ----------
function live() {
  if (App.channel) return;
  App.channel = sb.channel('tracker-live')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + App.me.id }, function () {
      Bell.load(); Badges.load();
      if (App.current === 'approvals' && App.tabs.approvals) App.tabs.approvals.refresh();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, function (p) {
      Badges.load();
      if (App.tabs.messages) App.tabs.messages.onLive(p);
    })
    .subscribe();
  setInterval(function () { if (App.me) { Bell.load(); Badges.load(); } }, 120000);   // safety net
}

boot().catch(function (e) { view('loginView'); $('lgErr').textContent = errText(e); });
