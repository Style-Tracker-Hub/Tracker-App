// Style Tracker: the screens of the old Apps Script tracker (Index.html), unchanged except where marked 'Supabase'.
// The data comes from js/bridge.js.
(function () {
  'use strict';

  // ---------- state ----------
  var S = { token: null, boot: null, rows: [], requests: [], logs: [], users: [],
            filters: { q: '', team: '', status: '', launch: '', merch: '', origin: '', kpi: '' },
            sort: { key: 'sr', dir: 1 } };

  var LABEL = { style: 'Updated Final Style', gender: 'Gender', origin: 'Origin', category: 'Category',
    subcat: 'Sub-Category', qty: 'PO Qty', merch: 'Merchandiser', factory: 'Updated Factory',
    status: 'Process flow status', theme: 'Theme', launch: 'Launch Month', delivery: 'Delivery Date',
    remarks: 'Remarks', fabric: 'Fabric Type', project: 'Project Number', recQty: 'Rec Qty' };

  // ---------- helpers ----------
  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'text') e.textContent = v;
      else if (k === 'cls') e.className = v;
      else if (k.indexOf('on') === 0 && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, '');
      else e.setAttribute(k, v);
    });
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function fmtN(n) { return Number(n || 0).toLocaleString('en-US'); }
  function fmtDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return s || '';
    var m = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    var p = s.split('-'); return p[2] + '-' + m[+p[1] - 1] + '-' + p[0];
  }
  function store(k, v) { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) {} }
  function recall(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  // Speed: the last data of this browser tab is shown at once, then replaced by fresh data from the server.
  // It lives only in this tab (sessionStorage) and is wiped on sign out or when the session ends.
  function cachePut(k, v) { try { sessionStorage.setItem('c:' + k, JSON.stringify(v)); } catch (e) { try { sessionStorage.removeItem('c:' + k); } catch (e2) {} } }
  function cacheGet(k) { try { var v = sessionStorage.getItem('c:' + k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function cacheClear() {
    try { Object.keys(sessionStorage).forEach(function (k) { if (k.indexOf('c:') === 0) sessionStorage.removeItem(k); }); } catch (e) {}
  }
  function updatingNote(id, on) { var n = $(id); if (n) n.classList.toggle('updating', !!on); }
  var toastTimer;
  function toast(msg, bad) {
    var t = $('toast'); t.textContent = msg; t.className = bad ? 'bad' : ''; clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = 'hidden'; }, bad ? 7000 : 4500);
  }
  function isAdmin() { return S.boot && S.boot.user.role === 'Admin'; }
  function acting() { return !!(S.boot && S.boot.user.actor); }

  // Supabase: every call goes to bridge.js, which answers in the old server's shapes.
  function api(fn) {
    var args = Array.prototype.slice.call(arguments, 1);
    if (fn !== 'login') args = args.slice(1);   // the old session token is not needed: Supabase keeps the sign-in
    return Bridge.call(fn, args).catch(function (err) {
      var m = String((err && err.message) || err).replace(/^(Exception|Error):\s*/i, '');
      if (m.indexOf('SESSION_EXPIRED') >= 0) { toLogin('Your session has ended. Please sign in again.'); }
      else if (m.indexOf('PASSWORD_CHANGE_REQUIRED') >= 0) { showPwd(true); }
      throw new Error(m);
    });
  }

  function fadeIn(n) { if (!n || REDUCE) return; n.classList.remove('fadein'); void n.offsetWidth; n.classList.add('fadein'); }
  function showView(v) {
    ['login', 'pwd', 'app'].forEach(function (x) {
      var n = $('v-' + x), was = n.classList.contains('hidden');
      n.classList.toggle('hidden', x !== v); if (x === v && was) fadeIn(n);
    });
  }
  function toLogin(msg) {
    S.token = null; store('tok', null); store('mw', null); store('season', null); S.season = ''; cacheClear(); if (typeof MW !== 'undefined') MW.log = {}; closeModal();
    $('helpFab').classList.add('hidden'); $('helpPanel').classList.add('hidden'); H.history = []; H.built = false; clear($('helpPanel'));
    if (typeof stopNotif === 'function') stopNotif();
    $('loginErr').textContent = msg || ''; $('lp').value = '';
    showView('login'); $('lu').focus();
  }
  function showPwd(forced) {
    $('pwdForm').reset(); $('pwdErr').textContent = '';
    $('pwdMsg').textContent = forced ? 'This is your first sign-in (or your password was reset). Choose a new password before you continue.' : 'Choose a new password.';
    $('pwdCancel').classList.toggle('hidden', !!forced);
    showView('pwd');
  }

  // ---------- login / password ----------
  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var b = $('loginBtn'); b.disabled = true; $('loginErr').textContent = '';
    api('login', $('lu').value, $('lp').value).then(function (res) {
      S.token = res.token; store('tok', res.token);
      if (res.mustChange) showPwd(true); else loadApp();
    }).catch(function (err) { $('loginErr').textContent = err.message; })
      .then(function () { b.disabled = false; });
  });

  $('pwdForm').addEventListener('submit', function (e) {
    e.preventDefault();
    $('pwdErr').textContent = '';
    if ($('p1').value !== $('p2').value) { $('pwdErr').textContent = 'The new passwords do not match.'; return; }
    api('changePassword', S.token, $('p0').value, $('p1').value).then(function (res) {
      toast('Password changed.');
      var p = loadApp();
      if (res && res.welcomed) p.then(function () {   // first sign-in: show the welcome note
        setTimeout(function () { if (openTab('messages')) toast('Welcome! Please read your welcome note first. It stays pinned in Messages.'); }, 300);
      });
    }).catch(function (err) { $('pwdErr').textContent = err.message; });
  });
  $('pwdCancel').addEventListener('click', function () { showView('app'); });
  $('btnPwd').addEventListener('click', function () { showPwd(false); });
  $('btnLogout').addEventListener('click', function () { api('logout', S.token).catch(function () {}); toLogin(''); });

  // ---------- app ----------
  function loadApp() {
    showView('app');
    var key = 'boot:' + (S.season || 'current');
    var cached = cacheGet(key);
    if (cached) { try { applyBoot(cached, true); } catch (e) { cached = null; } }
    if (!cached) { clear($('tbody')); $('tbody').appendChild(el('tr', null, [el('td', { cls: 'loading', colspan: '14', text: 'Loading…' })])); }
    return api('getBootstrap', S.token, S.season || '').then(function (b) {
      cachePut(key, b); cachePut('boot:' + b.season.code, b);
      applyBoot(b, false);
    }).catch(function (err) {
      updatingNote('asof', false);
      if (/does not exist/.test(err.message) && S.season) { S.season = ''; store('season', null); return loadApp(); }   // a season that was removed
      if (!/SESSION|PASSWORD/.test(err.message)) toast(err.message, true);
    });
  }
  function applyBoot(b, fromCache) {
    {
      S.boot = b; S.rows = b.rows;
      showSeason(b);
      $('who').textContent = b.user.name + ' · ' + (b.user.roleLabel || b.user.role) + (b.user.team && b.user.team !== 'All' ? ' (' + b.user.team + ')' : '');
      // Act as: the Admin works as another user; the bar says so and has Stop
      var ac = b.user.actor; $('actBar').classList.toggle('hidden', !ac); $('btnPwd').classList.toggle('hidden', !!ac);
      if (ac) { clear($('actText')); $('actText').appendChild(el('span', null, ['You (' + ac.name + ') are acting as ', el('b', { text: b.user.name }),
        ' · ' + (b.user.roleLabel || b.user.role) + (b.user.team && b.user.team !== 'All' ? ', ' + b.user.team : '') + '. Changes are real and logged under your name. Messages can be read but not sent.'])); }
      document.querySelectorAll('.adminOnly').forEach(function (n) { n.classList.toggle('hidden', !isAdmin()); });
      setStyleCharts(isAdmin() && !!VZ.open.styles); setPayCharts(isAdmin() && !!VZ.open.pay);   // charts start closed until the Admin opens them
      $('fmerchWrap').classList.toggle('hidden', b.user.role === 'Merchandiser' && b.options.merch.length <= 1);
      var stylesOn = isAdmin() || b.user.stylesAccess !== 'Off', stylesEdit = isAdmin() || b.user.stylesAccess === 'Edit';
      var payOn = isAdmin() || b.user.paymentsAccess !== 'Off';
      $('tabs').querySelector('[data-tab=styles]').classList.toggle('hidden', !stylesOn);
      $('tabs').querySelector('[data-tab=payments]').classList.toggle('hidden', !payOn);
      $('tabs').querySelector('[data-tab=approvals]').classList.toggle('hidden', b.user.role === 'QC' || b.user.role === 'Audit');
      $('tabs').querySelector('[data-tab=messages]').classList.toggle('hidden', b.user.role === 'Audit');   // Audit: no Messages
      var seasonShut = b.season && b.season.status === 'Closed' && !isAdmin();
      $('btnBulk').classList.toggle('hidden', ['Head', 'Admin'].indexOf(b.user.role) < 0 || !stylesEdit || seasonShut);
      $('btnAdd').classList.toggle('hidden', !stylesEdit || seasonShut);
      if (!stylesOn) setTimeout(function () { $('tabs').querySelector('[data-tab=payments]').click(); }, 0);
      else { var at = $('tabs').querySelector('button.active'); if (at && at.classList.contains('hidden')) setTimeout(function () { $('tabs').querySelector('[data-tab=styles]').click(); }, 0); }
      $('asof').textContent = fromCache ? 'Showing your last data · updating…' : 'Data as of ' + b.asOf + ' (Pakistan time)';
      updatingNote('asof', fromCache);
      setBadge(b.pendingForMe);
      $('helpFab').classList.toggle('hidden', !b.helper || !$('helpPanel').classList.contains('hidden'));
      if (!fromCache) startNotif();
      buildFilters(); buildHead(); renderStyles(); setTimeout(fitTable, 50);
    }
  }

  function setBadge(n) {
    var bd = $('apprBadge'); bd.textContent = n; bd.classList.toggle('hidden', !n);
  }

  // tabs
  $('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-tab]'); if (!b) return;
    document.querySelectorAll('#tabs button').forEach(function (x) { x.classList.toggle('active', x === b); });
    var tab = b.getAttribute('data-tab');
    ['styles', 'payments', 'approvals', 'messages', 'users', 'settings', 'logs', 'aiact'].forEach(function (t) { $('t-' + t).classList.toggle('hidden', t !== tab); });
    fadeIn($('t-' + tab));
    if (tab === 'payments') loadPayments();
    if (tab === 'styles') setTimeout(fitTable, 30);
    if (tab === 'approvals') loadRequests();
    if (tab === 'users') loadUsers();
    if (tab === 'logs') loadLogs();
    if (tab === 'messages') loadThreads();
    if (tab === 'aiact') loadAiAct();
    if (tab === 'settings') Settings.show($('t-settings'));   // Supabase: the Admin's settings
  });

  // ---------- styles: filters, tiles, table ----------
  function fillSelect(sel, allLabel, values) {
    var cur = sel.value; clear(sel);
    sel.appendChild(el('option', { value: '', text: allLabel }));
    values.forEach(function (v) { sel.appendChild(el('option', { value: v, text: v })); });
    sel.value = values.indexOf(cur) >= 0 ? cur : '';
  }
  function uniq(arr) { var s = {}; return arr.filter(function (v) { if (!v || s[v]) return false; s[v] = 1; return true; }); }

  var NO_TEAM = 'Not linked to a team';
  function teamOfRow(r) { return (S.boot.merchTeams || {})[r.merch] || NO_TEAM; }
  function buildFilters() {   // the Team filter narrows the choices of the other filters
    var b = S.boot;
    var teams = uniq(S.rows.map(teamOfRow)).sort(function (x, y) { return (x === NO_TEAM) - (y === NO_TEAM) || x.localeCompare(y); });
    fillSelect($('fteam'), 'All teams', teams);
    $('fteamWrap').classList.toggle('hidden', teams.length < 2);
    S.filters.team = $('fteam').value;
    var base = S.filters.team ? S.rows.filter(function (r) { return teamOfRow(r) === S.filters.team; }) : S.rows;
    fillSelect($('fstatus'), 'All statuses', b.steps);
    fillSelect($('flaunch'), 'All months', b.options.launch.filter(function (m) { return base.some(function (r) { return r.launch === m; }); }));
    fillSelect($('fmerch'), 'All merchandisers', uniq(base.map(function (r) { return r.merch; })).sort());
    fillSelect($('forigin'), 'All origins', uniq(base.map(function (r) { return r.origin; })).sort());
    S.filters.launch = $('flaunch').value; S.filters.merch = $('fmerch').value; S.filters.origin = $('forigin').value;
    var k = $('fkpi'); clear(k);
    [['', 'All KPIs'], ['Overdue', 'Overdue'], ['DUE14', 'Due in 14 days or less'], ['Due', 'Due'],
     ['Delivery Schedule Pending', 'Delivery Schedule Pending'], ['Completed', 'Completed'], ['Cancelled', 'Cancelled']]
      .forEach(function (o) { k.appendChild(el('option', { value: o[0], text: o[1] })); });
    k.value = S.filters.kpi;
  }

  ['fq', 'fteam', 'fstatus', 'flaunch', 'fmerch', 'forigin', 'fkpi'].forEach(function (id) {
    $(id).addEventListener(id === 'fq' ? 'input' : 'change', function () {
      S.filters = { q: $('fq').value.trim().toLowerCase(), team: $('fteam').value, status: $('fstatus').value, launch: $('flaunch').value,
        merch: $('fmerch').value, origin: $('forigin').value, kpi: $('fkpi').value };
      if (id === 'fteam') buildFilters();   // other lists show only this team's choices
      renderStyles();
    });
  });
  $('btnClear').addEventListener('click', function () {
    ['fq', 'fteam', 'fstatus', 'flaunch', 'fmerch', 'forigin', 'fkpi'].forEach(function (id) { $(id).value = ''; });
    S.filters = { q: '', team: '', status: '', launch: '', merch: '', origin: '', kpi: '' }; buildFilters(); renderStyles();
  });
  function setFilter(key, val) {
    var map = { status: 'fstatus', kpi: 'fkpi' };
    S.filters[key] = S.filters[key] === val ? '' : val;
    $(map[key]).value = S.filters[key]; renderStyles();
  }

  function filtered(skip) {   // skip: a filter to leave out (e.g. 'status' for the status chips)
    var f = Object.assign({}, S.filters); if (skip) f[skip] = '';
    return S.rows.filter(function (r) {
      if (f.q && (r.style + ' ' + r.factory + ' ' + (r.project || '')).toLowerCase().indexOf(f.q) < 0) return false;
      if (f.team && teamOfRow(r) !== f.team) return false;
      if (f.status && r.status !== f.status) return false;
      if (f.launch && r.launch !== f.launch) return false;
      if (f.merch && r.merch !== f.merch) return false;
      if (f.origin && r.origin !== f.origin) return false;
      if (f.due7) {   // from the delivery reminder: delivery date within the next 7 days
        if (!/^\d{4}-\d{2}-\d{2}$/.test(r.delivery || '') || r.status === 'Cancel') return false;
        var dd = (new Date(r.delivery + 'T00:00:00') - new Date(new Date().toDateString())) / 86400000;
        if (dd < 0 || dd > 7) return false;
      }
      if (f.kpi) {
        if (f.kpi === 'DUE14') { if (!((r.kpi === 'Due' || r.kpi === 'Due Today') && r.due <= 14)) return false; }
        else if (f.kpi === 'Due') { if (r.kpi !== 'Due' && r.kpi !== 'Due Today') return false; }
        else if (r.kpi !== f.kpi) return false;
      }
      return true;
    });
  }

  function columns() {
    var c = [['sr', 'SR#', 'num'], ['project', 'Project #'], ['projStatus', 'Project status'], ['style', 'Style'], ['merch', 'Merchandiser'], ['factory', 'Factory'],
      ['category', 'Category'], ['subcat', 'Sub-Category'], ['qty', 'PO Qty', 'num'], ['recQty', 'Rec Qty', 'num'], ['excess', 'Excess / Short', 'num'], ['launch', 'Launch'],
      ['status', 'Process flow status'], ['delivery', 'Delivery Date']];
    if (isAdmin()) c.push(['kpi', 'KPI'], ['due', 'Due/Overdue days', 'num']);
    c.push(['remarks', 'Remarks'], ['updBy', 'Last updated by']);
    return c;
  }
  function sortArrow(on, dir) {
    return el('span', { cls: 'sarr' + (on ? ' on' : ''), text: on ? (dir > 0 ? '▲' : '▼') : '▲▼' });
  }
  function buildHead() {
    var tr = $('thead'); clear(tr);
    columns().forEach(function (c) {
      var on = S.sort.key === c[0];
      tr.appendChild(el('th', { cls: c[2] || null, title: 'Click to sort', onclick: function () { S.sort = { key: c[0], dir: on ? -S.sort.dir : 1 }; buildHead(); renderStyles(); } },
        [c[1], sortArrow(on, S.sort.dir)]));
    });
  }

  function renderStyles() {
    var rows = filtered();
    var k = S.sort.key, d = S.sort.dir;
    var monthIdx = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
    rows.sort(function (a, b) {
      var x = a[k], y = b[k];
      if (k === 'launch') { x = monthIdx[x] || 99; y = monthIdx[y] || 99; }
      if (k === 'status') { x = S.boot.steps.indexOf(x); y = S.boot.steps.indexOf(y); }
      if (k === 'projStatus') { x = projInfo(a).text; y = projInfo(b).text; }
      if (x === '' || x == null) return 1; if (y === '' || y == null) return -1;
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * d;
    });
    renderTiles(rows); renderChips(); renderStyleCharts();
    var qty = rows.reduce(function (s, r) { return s + (r.qty || 0); }, 0);
    $('count').textContent = 'Showing ' + fmtN(rows.length) + ' of ' + fmtN(S.rows.length) + ' styles · ' + fmtN(qty) + ' pcs';
    var tb = $('tbody'); clear(tb);
    var cols = columns();
    var frag = document.createDocumentFragment();
    rows.forEach(function (r) {
      var tr = el('tr', { onclick: function () { openStyle(r.sr); } });
      cols.forEach(function (c) {
        var v = r[c[0]], td;
        if (c[0] === 'kpi') td = el('td', null, [el('span', { cls: 'pill ' + kpiCls(v), text: v || '' })]);
        else if (c[0] === 'style') td = el('td', null, [v, r.pending ? el('span', { cls: 'flag', title: 'Waiting for approval', text: ' ⏳' }) : null]);
        else if (c[0] === 'delivery') td = el('td', { text: fmtDate(v) });
        else if (c[0] === 'remarks') { var ls = String(v || '').split('\n'); td = el('td', { cls: 'rmk', title: v || null, text: ls[ls.length - 1] + (ls.length > 1 ? '  (+' + (ls.length - 1) + ' earlier)' : '') }); }
        else if (c[0] === 'qty') td = el('td', { cls: 'num', text: fmtN(v) });
        else if (c[0] === 'recQty') td = el('td', { cls: 'num', text: v === '' || v == null ? '' : fmtN(v) });
        else if (c[0] === 'excess') td = el('td', { cls: 'num' }, [excessEl(v)]);
        else if (c[0] === 'project') td = el('td', null, [v ? v : el('span', { cls: 'pmiss', text: 'Project missing' })]);
        else if (c[0] === 'projStatus') { var pi = projInfo(r); td = el('td', null, pi.text ? [el('span', { cls: 'pill ' + pi.cls, text: pi.text })] : []); }
        else td = el('td', { cls: c[2] || null, text: v == null ? '' : String(v) });
        tr.appendChild(td);
      });
      frag.appendChild(tr);
    });
    if (!rows.length) frag.appendChild(el('tr', null, [el('td', { cls: 'loading', colspan: String(cols.length),
      text: S.rows.length ? 'No styles match these filters.' : 'No styles in season ' + (S.boot && S.boot.season ? S.boot.season.code : '') + ' yet. Add them with "+ Add style" or "Bulk import".' })]));
    tb.appendChild(frag);
  }
  // Excess / Short = Rec Qty - PO Qty: green when more came, red when less
  function excessEl(v) {
    if (v === '' || v == null) return document.createTextNode('');
    if (v === 0) return el('span', { cls: 'exs zero', text: '0' });
    return el('span', { cls: 'exs ' + (v > 0 ? 'up' : 'down'), text: (v > 0 ? '+' + fmtN(v) + ' Excess' : '−' + fmtN(-v) + ' Short') });
  }
  function projByNumber(n) { var k = String(n || '').toLowerCase(); return (S.boot.projects || []).find(function (p) { return p.number.toLowerCase() === k; }); }
  function projInfo(r) {   // the style's project: Approved · date / Pending / Rejected
    if (!r.project) return { text: '', cls: '' };
    var p = projByNumber(r.project);
    if (!p) return { text: 'Not in list', cls: 'PRejected' };
    if (p.status === 'Approved') return { text: 'Approved' + (p.decidedOn ? ' · ' + p.decidedOn : ''), cls: 'PApproved' };
    return { text: p.status, cls: p.status === 'Rejected' ? 'PRejected' : 'PPending' };
  }
  function projectsOfTeam(team) {
    return (S.boot.projects || []).filter(function (p) { return !team || p.team === team; });
  }
  function kpiCls(k) {
    return { 'Overdue': 'Overdue', 'Due': 'Due', 'Due Today': 'DueToday', 'Completed': 'Completed',
      'Cancelled': 'Cancelled', 'Delivery Schedule Pending': 'Schedule' }[k] || '';
  }

  // numbers in the tiles glide to their new value
  var CU = {};
  function countUp(node, key) {
    var txt0 = node.textContent;
    if (!/^-?[\d,]+$/.test(txt0)) return;
    var to = Number(txt0.replace(/,/g, '')), from = CU.hasOwnProperty(key) ? CU[key] : 0;
    CU[key] = to;
    if (REDUCE || from === to) return;
    var t0 = null, dur = Math.abs(to - from) > 50 ? 700 : 450;
    node.textContent = fmtN(from);
    function step(t) {
      if (t0 === null) t0 = t;
      var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      node.textContent = fmtN(Math.round(from + (to - from) * e));
      if (p < 1 && document.body.contains(node)) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  // tiles follow the filters below them; the line above them says which filters are on
  function renderTiles(rows) {
    var t = $('tiles'); clear(t);
    rows = rows || filtered();
    var f = S.filters, kpiName = { DUE14: 'Due in ≤ 14 days', Due: 'Due' };
    var on = [f.due7 ? 'delivery in the next 7 days' : '', f.q ? 'search "' + f.q + '"' : '', f.team ? (f.team === NO_TEAM ? f.team : f.team + ' team') : '', f.status, f.launch ? 'launch ' + f.launch : '', f.merch, f.origin,
      f.kpi ? (kpiName[f.kpi] || f.kpi) : ''].filter(Boolean);
    $('asofFilter').textContent = on.length ? 'Figures for: ' + on.join(' · ') : '';
    var active = rows.filter(function (r) { return r.status !== 'Cancel'; });
    var sumQ = function (a) { return a.reduce(function (s, r) { return s + (r.qty || 0); }, 0); };
    var tile = function (key, label, list, cls, onclick, sub) {
      var vEl = el('div', { cls: 'v', text: fmtN(list.length) });
      t.appendChild(el('div', { cls: 'tile ' + (cls || ''), onclick: onclick }, [
        el('div', { cls: 'k', text: label }), vEl,
        el('div', { cls: 's', text: sub != null ? sub : fmtN(sumQ(list)) + ' pcs' })]));
      countUp(vEl, 's:' + key);
    };
    tile('a', 'Active styles', active, '', function () { setFilter('status', ''); });
    if (isAdmin()) {
      var by = function (f) { return rows.filter(f); };
      tile('o', 'Overdue', by(function (r) { return r.kpi === 'Overdue'; }), 'bad', function () { setFilter('kpi', 'Overdue'); });
      tile('d', 'Due in ≤ 14 days', by(function (r) { return (r.kpi === 'Due' || r.kpi === 'Due Today') && r.due <= 14; }), 'warn', function () { setFilter('kpi', 'DUE14'); });
      tile('p', 'Schedule pending', by(function (r) { return r.kpi === 'Delivery Schedule Pending'; }), '', function () { setFilter('kpi', 'Delivery Schedule Pending'); });
      tile('c', 'Completed', by(function (r) { return r.kpi === 'Completed'; }), 'ok', function () { setFilter('kpi', 'Completed'); });
    }
    tile('w', 'Waiting for approval', rows.filter(function (r) { return r.pending; }), 'warn', function () { $('tabs').querySelector('[data-tab=approvals]').click(); });
    tile('x', 'Cancelled', rows.filter(function (r) { return r.status === 'Cancel'; }), '', function () { setFilter('status', 'Cancel'); });
  }

  function renderChips() {
    var c = $('chips'); clear(c);
    var base = filtered('status');   // other filters apply; the status filter itself does not, so you can switch status
    S.boot.steps.forEach(function (s) {
      var n = base.filter(function (r) { return r.status === s; }).length;
      if (!n) return;
      c.appendChild(el('span', { cls: 'chip' + (S.filters.status === s ? ' on' : ''), text: s + ' · ' + n,
        onclick: function () { setFilter('status', s); } }));
    });
  }

  // ---------- collapsing summary: more table rows while scrolling ----------
  var wrap = $('stylesWrap'), summary = $('summary'), sumBtn = $('btnSummary');
  function fitTable() {
    if ($('t-styles').classList.contains('hidden')) return;
    var top = wrap.getBoundingClientRect().top;
    wrap.style.maxHeight = Math.max(320, window.innerHeight - Math.max(top, 0) - 16) + 'px';
  }
  function setCollapsed(on) {
    if (summary.classList.contains('collapsed') === on) return;
    summary.classList.toggle('collapsed', on);
    sumBtn.classList.toggle('hidden', !on);
    setTimeout(fitTable, 280);
  }
  wrap.addEventListener('scroll', function () {
    if (wrap.scrollTop > 30) setCollapsed(true);
    else if (wrap.scrollTop <= 0) setCollapsed(false);
  });
  sumBtn.addEventListener('click', function () { wrap.scrollTop = 0; setCollapsed(false); });
  window.addEventListener('resize', fitTable);

  // ---------- modal ----------
  var REDUCE = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function closeModal() {
    var root = $('modalRoot');
    Array.prototype.slice.call(root.children).forEach(function (o) {
      if (REDUCE) { root.removeChild(o); return; }
      if (o.classList.contains('closing')) return;
      o.classList.add('closing');
      setTimeout(function () { if (o.parentNode) o.parentNode.removeChild(o); }, 180);
    });
  }
  function openModal(node, narrow) {
    clear($('modalRoot'));
    var m = el('div', { cls: 'modal' + (narrow === 'wide' ? ' wide' : narrow ? ' narrow' : '') }, [node]);
    var o = el('div', { cls: 'overlay', onclick: function (e) { if (e.target === o) closeModal(); } }, [m]);
    $('modalRoot').appendChild(o);
    return m;
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !(e.target.closest && e.target.closest('#helpPanel'))) closeModal(); });

  function field(label, input, tag) {
    return el('div', null, [el('label', null, [label, tag ? el('span', { cls: 'tag', text: tag }) : null]), input]);
  }
  function selectOf(values, value, opts) {
    var s = el('select', opts || null);
    s.appendChild(el('option', { value: '', text: '— select —' }));
    var list = values.slice();
    if (value && list.indexOf(value) < 0) list.unshift(value);
    list.forEach(function (v) { s.appendChild(el('option', { value: v, text: v })); });
    s.value = value || '';
    return s;
  }
  function textWithList(id, values, value, opts) {
    var dl = el('datalist', { id: 'dl-' + id });
    values.forEach(function (v) { dl.appendChild(el('option', { value: v })); });
    var i = el('input', Object.assign({ type: 'text', list: 'dl-' + id, value: value || '' }, opts || {}));
    i.value = value || '';
    return el('div', null, [i, dl]);
  }

  // ---------- style editor ----------
  function openStyle(sr) {
    var r = S.rows.find(function (x) { return String(x.sr) === String(sr); });
    if (r) styleForm('edit', r);
  }
  $('btnAdd').addEventListener('click', function () { styleForm('add', null); });

  // ---------- seasons ----------
  function showSeason(b) {
    var x = b.season || { code: 'SS-27', name: 'Summer Sale 2027', status: 'Open' };
    S.season = x.code; store('season', x.code);
    $('seaCode').textContent = x.code; $('seaName').textContent = x.name + (x.status === 'Closed' ? ' (Closed)' : '');
    document.title = x.code + ' Style Tracker';
    var sel = $('seasonSel'); clear(sel);
    (b.seasons || [x]).forEach(function (o) {
      sel.appendChild(el('option', { value: o.code, text: o.code + ' · ' + o.name + (o.current ? ' · Current' : '') + (o.status === 'Closed' ? ' · Closed' : '') }));
    });
    if (isAdmin()) sel.appendChild(el('option', { value: '__manage', text: 'Manage seasons…' }));
    sel.value = x.code;
    var note = $('seasonNote');
    if (!note) { note = el('div', { id: 'seasonNote', cls: 'note bad closedSeason hidden', 'data-mw': 'info' }); $('t-styles').insertBefore(note, $('t-styles').firstChild); }
    note.textContent = 'Season ' + x.code + ' (' + x.name + ') is closed. You can view it; only the Admin can change it.' + (isAdmin() ? ' As Admin you can still change it.' : '');
    note.classList.toggle('hidden', x.status !== 'Closed');
  }
  $('seasonSel').addEventListener('change', function () {
    var v = this.value;
    if (v === '__manage') { this.value = S.season; seasonsDialog(); return; }
    if (v === S.season) return;
    S.season = v; store('season', v);
    ['fq', 'fteam', 'fstatus', 'flaunch', 'fmerch', 'forigin', 'fkpi'].forEach(function (id) { if ($(id)) $(id).value = ''; });
    S.filters = { q: '', team: '', status: '', launch: '', merch: '', origin: '', kpi: '' };
    closeModal();
    var t = $('tabs').querySelector('[data-tab=styles]'); if (t && !t.classList.contains('hidden')) t.click();
    loadApp();
  });
  function seasonsDialog() {
    var box = el('div', { cls: 'tablewrap' }, [el('div', { cls: 'loading', text: 'Loading…' })]);
    var code = el('input', { type: 'text', maxlength: '7', placeholder: 'e.g. WS-27' });
    var name = el('input', { type: 'text', maxlength: '40', placeholder: 'e.g. Winter Sale 2027' });
    var err = el('div', { cls: 'error' });
    var addBtn = el('button', { cls: 'btn', type: 'button', text: 'Add season' });
    openModal(el('div', null, [
      el('h2', { text: 'Seasons' }),
      el('div', { cls: 'sub', text: 'Every style and project belongs to a season. The Current season opens for everyone at sign-in. A Closed season can be viewed by everyone but changed only by the Admin. Payments, users and messages are the same for every season.' }),
      box, el('h3', { text: 'New season' }),
      el('div', { cls: 'grid2' }, [field('Season code', code), field('Season name', name)]), err,
      el('div', { cls: 'actions' }, [el('button', { cls: 'btn secondary', type: 'button', text: 'Close', onclick: function () { closeModal(); loadApp(); } }), addBtn])]), 'wide');
    function draw(list) {
      clear(box);
      box.appendChild(el('table', null, [
        el('thead', null, [el('tr', null, ['Code', 'Name', 'Styles', 'Status', ''].map(function (h) { return el('th', { text: h }); }))]),
        el('tbody', null, list.map(function (x) {
          var nm = el('input', { type: 'text', maxlength: '40', style: 'min-width:220px' }); nm.value = x.name;
          var acts = [];
          if (!x.current) acts.push(el('button', { cls: 'btn small secondary', type: 'button', text: 'Make current', disabled: x.status === 'Closed', onclick: function () { save(x, { current: true }); } }));
          if (!x.current) acts.push(el('button', { cls: 'btn small ' + (x.status === 'Closed' ? 'ok' : 'danger'), type: 'button', text: x.status === 'Closed' ? 'Reopen' : 'Close season',
            onclick: function () { save(x, { status: x.status === 'Closed' ? 'Open' : 'Closed' }); } }));
          acts.push(el('button', { cls: 'btn small secondary', type: 'button', text: 'Rename', onclick: function () { save(x, { name: nm.value }); } }));
          return el('tr', null, [el('td', null, [el('b', { text: x.code })]), el('td', null, [nm]), el('td', { text: String(x.styles == null ? '' : x.styles) }),
            el('td', null, [el('span', { cls: 'pill ' + (x.status === 'Closed' ? 'PRejected' : 'PApproved'), text: x.status + (x.current ? ' · Current' : '') })]),
            el('td', null, [el('div', { cls: 'selbar' }, acts)])]);
        }))]));
    }
    function save(x, ch) {
      err.textContent = '';
      api('saveSeason', S.token, { code: x.code, name: ch.name != null ? ch.name : x.name, status: ch.status, current: ch.current })
        .then(function () { toast('Season ' + x.code + ' saved.'); load(); }).catch(function (e) { err.textContent = e.message; });
    }
    function load() { api('getSeasons', S.token).then(draw).catch(function (e) { err.textContent = e.message; }); }
    addBtn.addEventListener('click', function () {
      err.textContent = ''; addBtn.disabled = true;
      api('saveSeason', S.token, { code: code.value, name: name.value, isNew: true }).then(function () {
        toast('Season ' + code.value.toUpperCase() + ' added. Choose "Make current" when it starts.'); code.value = ''; name.value = ''; load();
      }).catch(function (e) { err.textContent = e.message; }).then(function () { addBtn.disabled = false; });
    });
    load();
  }

  function styleForm(mode, r) {
    var b = S.boot, admin = isAdmin(), me = b.user;
    var add = mode === 'add';
    r = r || { style: '', gender: '', origin: '', category: '', subcat: '', qty: '', merch: me.role === 'Merchandiser' ? me.name : '',
      factory: '', status: '', theme: '', launch: '', delivery: '', remarks: '', fabric: '', project: '', recQty: '' };
    var seasonShut = !admin && b.season && b.season.status === 'Closed';
    var locked = (!add && r.status === 'Cancel' && !admin) || (!admin && b.user.stylesAccess === 'View') || seasonShut;
    var rules = b.approvalRules;
    // who must approve a change to this field, for this user ('' = saved straight away)
    var approverFor = function (key) {
      if (add || admin) return '';
      // Project and Rec Qty: the first entry saves at once; changing a filled value needs approval
      if (key === 'project' || key === 'recQty') return String(r[key] == null ? '' : r[key]) === '' ? '' : (me.role === 'Head' ? 'Admin' : 'Head + Admin');
      var rule = rules[LABEL[key]] || 'None';
      if (rule === 'None') return '';
      if (rule === 'Admin' || me.role === 'Head') return 'Admin';
      return rule === 'Head' ? 'Head' : 'Head + Admin';
    };
    var needsAdmin = function (key) { return approverFor(key) !== ''; };
    var dis = function (key) {
      if (locked) return true;
      if (key === 'style') return !add && !admin;
      if (key === 'merch') return me.role === 'Merchandiser' && b.options.merch.length <= 1;
      if (key === 'recQty') return add;
      return false;
    };
    var tagFor = function (key) { var a = approverFor(key); return a && !dis(key) ? 'needs ' + a + ' approval' : null; };
    var projTeamNote = function () { return add || r.project ? null : 'first entry saves at once'; };
    var o = b.options;
    var inp = {};
    inp.style = el('input', { type: 'text', value: r.style, disabled: dis('style') }); inp.style.value = r.style;
    inp.merch = selectOf(o.merch, r.merch, { disabled: dis('merch') });
    inp.gender = textWithList('gender', o.gender, r.gender, { disabled: dis('gender') });
    inp.origin = textWithList('origin', o.origin, r.origin, { disabled: dis('origin') });
    inp.category = textWithList('category', o.category, r.category, { disabled: dis('category') });
    inp.subcat = textWithList('subcat', o.subcat, r.subcat, { disabled: dis('subcat') });
    inp.theme = textWithList('theme', o.theme, r.theme, { disabled: dis('theme') });
    inp.fabric = textWithList('fabric', o.fabric, r.fabric, { disabled: dis('fabric') });
    inp.launch = selectOf(o.launch, r.launch, { disabled: dis('launch') });
    inp.qty = el('input', { type: 'number', min: '1', step: '1', disabled: dis('qty') }); inp.qty.value = r.qty;
    var recIn = el('input', { type: 'number', min: '0', step: '1', disabled: dis('recQty') || add, placeholder: add ? 'Filled when the goods arrive' : '' }); recIn.value = r.recQty === '' || r.recQty == null ? '' : r.recQty;
    var excessBox = el('div', { cls: 'exsbox' });
    var showExcess = function () { clear(excessBox); var rq = recIn.value === '' ? '' : Number(recIn.value), pq = Number(inp.qty.value) || 0; excessBox.appendChild(rq === '' ? el('span', { cls: 'm', text: 'Shown when Rec Qty is filled' }) : excessEl(rq - pq)); };
    recIn.addEventListener('input', showExcess); inp.qty.addEventListener('input', showExcess); showExcess();
    inp.recQty = recIn;
    // Project Number: from the team's project list; a Head (or the Admin) can add a new project here
    var teamOfMerch = function () { var m = inp.merch.value || r.merch; return (b.merchTeams || {})[m] || (me.role !== 'Admin' ? me.team : ''); };
    var projSel = el('select', { disabled: dis('project') });
    var fillProj = function () {
      var cur = projSel.value || r.project || '';
      clear(projSel); projSel.appendChild(el('option', { value: '', text: '— choose project —' }));
      var list = projectsOfTeam(teamOfMerch());
      if (cur && !list.some(function (p) { return p.number === cur; })) projSel.appendChild(el('option', { value: cur, text: cur }));
      list.forEach(function (p) { projSel.appendChild(el('option', { value: p.number, text: p.number + (p.status === 'Approved' ? '' : ' (' + p.status.toLowerCase() + ')') + (admin && !teamOfMerch() ? ' · ' + p.team : '') })); });
      projSel.value = cur;
    };
    var canNewProj = (me.role === 'Head' || admin) && !locked;
    var npIn = el('input', { type: 'text', placeholder: 'New project number', maxlength: '40' });
    var npErr = el('div', { cls: 'error' });
    var npBtn = el('button', { cls: 'btn small', type: 'button', text: 'Add' });
    var npRow = el('div', { cls: 'nprow hidden' }, [npIn, npBtn, npErr]);
    npBtn.addEventListener('click', function () {
      npErr.textContent = ''; var team = teamOfMerch();
      if (admin && !team) { npErr.textContent = 'Choose the merchandiser first, so the project goes to the right team.'; return; }
      npBtn.disabled = true;
      api('createProject', S.token, { number: npIn.value, team: team, season: S.boot.season.code }).then(function (res) {
        S.boot.projects.push({ number: res.number, team: res.team, status: res.status, decidedOn: '', pending: [] });
        fillProj(); projSel.value = res.number; npIn.value = ''; npRow.classList.add('hidden'); refreshNotice();
        toast(res.status === 'Approved' ? 'Project ' + res.number + ' added.' : 'Project ' + res.number + ' added. It shows as Pending until the Admin approves it; you can use it now.');
      }).catch(function (e) { npErr.textContent = e.message; }).then(function () { npBtn.disabled = false; });
    });
    inp.project = el('div', null, [el('div', { cls: 'projline' }, [projSel,
      canNewProj ? el('button', { cls: 'btn secondary small', type: 'button', text: '+ New project', onclick: function () { npRow.classList.toggle('hidden'); npIn.focus(); } }) : null]), npRow]);
    fillProj();
    inp.merch.addEventListener('change', fillProj);
    inp.factory = admin ? textWithList('factory', b.factories, r.factory) : selectOf(b.factories, r.factory, { disabled: dis('factory') });
    var stepList = add ? b.steps.filter(function (s) { return s !== 'Cancel' || admin; }) : b.steps;
    inp.status = selectOf(stepList, r.status, { disabled: dis('status') });
    var isDelivered = String(r.delivery).toLowerCase() === 'delivered';
    var dateIn = el('input', { type: 'date', disabled: dis('delivery') || isDelivered });
    dateIn.value = /^\d{4}-\d{2}-\d{2}$/.test(r.delivery) ? r.delivery : '';
    var delChk = el('input', { type: 'checkbox', disabled: dis('delivery') }); delChk.checked = isDelivered;
    delChk.addEventListener('change', function () { dateIn.disabled = delChk.checked; if (delChk.checked) dateIn.value = ''; });
    inp.delivery = el('div', null, [dateIn, el('label', { cls: 'checkline' }, [delChk, 'Delivered'])]);
    // Remarks: dated history. Users add a new line; only the Admin can edit earlier lines.
    var remarkLines = String(r.remarks || '').split('\n').filter(function (x) { return x.trim(); });
    var newRemark = el('input', { type: 'text', placeholder: add ? 'Optional first remark' : 'Type a new remark (it is added with today\'s date and your name)', disabled: locked, maxlength: '500' });
    var histBox;
    if (add) { histBox = null; }
    else if (admin) { histBox = el('textarea', { style: 'min-height:90px' }); histBox.value = remarkLines.join('\n'); }
    else {
      histBox = el('div', { cls: 'rhist' }, remarkLines.length ? remarkLines.map(function (l) { return el('div', { text: l }); })
        : [el('div', { cls: 'none', text: 'No remarks yet.' })]);
    }
    inp.remarks = el('div', null, [
      histBox ? el('label', { text: admin ? 'Remarks history (Admin can edit)' : 'Remarks history (cannot be changed)' }) : null,
      histBox,
      el('label', { text: add ? 'Remark' : 'Add a new remark' }),
      newRemark
    ]);
    var reason = el('textarea', { placeholder: 'Why is this change being made?', disabled: locked });
    var reasonTag = el('span', { cls: 'tag req hidden', text: 'required' });
    var reasonNeeded = false;
    var notice = el('div', { cls: 'note warn hidden' });
    var errBox = el('div', { cls: 'error' });

    function valueOf(key) {
      if (key === 'delivery') return delChk.checked ? 'Delivered' : dateIn.value;
      if (key === 'remarks') return add ? newRemark.value.trim() : (admin ? histBox.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean).join('\n') : remarkLines.join('\n'));
      var n = inp[key];
      var i = n.tagName === 'DIV' ? n.querySelector('input,select') : n;
      return String(i.value || '').trim();
    }
    function changes() {
      var keys = Object.keys(LABEL), out = {};
      keys.forEach(function (k) {
        if (k === 'remarks' && !add && !admin) return;
        var nv = valueOf(k), ov = k === 'remarks' ? remarkLines.join('\n') : String(r[k] == null ? '' : r[k]).trim();
        if (add) { if (nv !== '') out[k] = nv; }
        else if (nv !== ov) out[k] = nv;
      });
      return out;
    }
    function statusKind(nv) {
      var a = b.steps.indexOf(r.status), c = b.steps.indexOf(nv);
      if (!nv || nv === r.status) return '';
      if (nv === 'Cancel') return 'Cancel';
      if (r.status === 'Cancel') return 'Reactivate';
      if (a >= 0 && c < a) return 'Backward';
      return 'Forward';
    }
    function refreshNotice() {
      if (add) { notice.classList.add('hidden'); return; }
      var ch = changes(), msgs = [];
      var kind = statusKind(ch.status);
      var approver = me.role === 'Head' ? 'the Admin' : 'your Team Head first and then the Admin';
      if (!admin && (kind === 'Cancel' || kind === 'Backward')) {
        msgs.push((kind === 'Cancel' ? 'Cancelling this style' : 'Moving this style back from "' + r.status + '" to "' + ch.status + '"') +
          ' will be sent to ' + approver + ' for approval. A reason is required.');
      }
      var groups = {};
      Object.keys(ch).forEach(function (k) {
        if (k === 'status' && kind !== 'Forward') return;
        var a = approverFor(k); if (a) (groups[a] = groups[a] || []).push(LABEL[k]);
      });
      var words = { 'Admin': 'the Admin', 'Head': 'your Team Head', 'Head + Admin': 'your Team Head first and then the Admin' };
      Object.keys(groups).forEach(function (a) {
        msgs.push(groups[a].join(', ') + ' will be sent to ' + words[a] + ' for approval. A reason is required.');
      });
      if (admin && (kind === 'Cancel' || kind === 'Backward' || kind === 'Reactivate')) msgs.push('A reason is required for this status change.');
      if ('delivery' in ch) {
        var od = String(r.delivery || ''), nd = ch.delivery;
        if (od && !nd) msgs.push(admin ? 'Removing the Delivery Date needs a reason.'
          : 'Removing the Delivery Date will be sent to ' + approver + ' for approval. A reason is required.');
        else if (od && nd && nd !== 'Delivered') msgs.push('Changing the Delivery Date needs a reason.');
      }
      notice.textContent = msgs.join(' ');
      notice.classList.toggle('hidden', !msgs.length);
      reasonNeeded = msgs.length > 0;
      reasonTag.classList.toggle('hidden', !reasonNeeded);
      reason.classList.toggle('need', reasonNeeded && reason.value.trim().length < b.rules.minReason);
    }
    reason.addEventListener('input', refreshNotice);
    Object.keys(inp).forEach(function (k) {
      inp[k].addEventListener('change', refreshNotice); inp[k].addEventListener('input', refreshNotice);
    });

    var head = el('div', null, [
      el('h2', { text: add ? 'Add style' : r.style }),
      add ? el('div', { cls: 'sub', text: 'All fields marked * are required.' }) :
        el('div', { cls: 'kv' }, [
          el('span', null, ['SR# ', el('b', { text: String(r.sr) })]),
          el('span', null, ['Merchandiser ', el('b', { text: r.merch })]),
          el('span', null, ['Project ', el('b', { text: r.project || '—' }), r.project ? ' ' : null, r.project ? el('span', { cls: 'pill ' + projInfo(r).cls, text: projInfo(r).text }) : null]),
          el('span', null, ['PO Qty ', el('b', { text: fmtN(r.qty) })]),
          el('span', null, ['Launch ', el('b', { text: r.launch })]),
          admin ? el('span', null, ['KPI ', el('span', { cls: 'pill ' + kpiCls(r.kpi), text: r.kpi || '' })]) : null,
          admin && r.due !== '' && r.due != null ? el('span', null, ['Days ', el('b', { text: String(r.due) })]) : null,
          el('span', null, ['Last updated ', el('b', { text: r.version ? r.version + ' by ' + r.updBy : '—' })])
        ])
    ]);
    var banners = [];
    if (seasonShut) banners.push(el('div', { cls: 'note bad', 'data-mw': 'info', text: 'Season ' + b.season.code + ' (' + b.season.name + ') is closed. You can view this style, but only the Admin can change it.' }));
    else if (locked && r.status === 'Cancel') banners.push(el('div', { cls: 'note bad', 'data-mw': 'info', text: 'This style is cancelled and locked. Only the Admin can reactivate or edit it.' }));
    if (!add && r.pending) banners.push(el('div', { cls: 'note info', text: 'A change on this style is waiting for approval. See the Approvals tab.' }));

    var req = function (k) { return add ? ' *' : ''; };
    var form = el('div', { cls: 'grid2' }, [
      field('Process flow status' + req('status'), inp.status, tagFor('status')),
      field('Delivery Date', inp.delivery, tagFor('delivery')),
      field('Updated Factory' + req('factory'), inp.factory, tagFor('factory')),

      field('Project Number' + req('project'), inp.project, tagFor('project') || projTeamNote()),
      field('Updated Final Style' + req('style'), inp.style, !add && !admin ? 'locked' : null),
      field('Merchandiser' + req('merch'), inp.merch, tagFor('merch')),
      field('PO Qty' + req('qty'), inp.qty, tagFor('qty')),
      field('Rec Qty', inp.recQty, add ? null : tagFor('recQty') || (r.recQty === '' || r.recQty == null ? 'first entry saves at once' : null)),
      field('Excess / Short', excessBox),
      field('Launch Month' + req('launch'), inp.launch, tagFor('launch')),
      field('Gender' + req('gender'), inp.gender, tagFor('gender')),
      field('Origin' + req('origin'), inp.origin, tagFor('origin')),
      field('Category' + req('category'), inp.category, tagFor('category')),
      field('Sub-Category' + req('subcat'), inp.subcat, tagFor('subcat')),
      field('Theme' + req('theme'), inp.theme, tagFor('theme')),
      field('Fabric Type' + req('fabric'), inp.fabric, tagFor('fabric'))
    ]);
    var reasonField = el('div', null, [inp.remarks, el('label', null, ['Reason for change' + (add ? ' (optional)' : ''), reasonTag]), reason]);

    var saveBtn = el('button', { cls: 'btn', type: 'button', text: add ? 'Add style' : 'Save', disabled: locked });
    var actions = el('div', { cls: 'actions' }, [
      !add && admin ? el('button', { cls: 'btn danger left', type: 'button', text: 'Delete style', onclick: function () { deleteDialog(r); } }) : null,
      el('button', { cls: 'btn secondary', type: 'button', text: 'Close', onclick: closeModal }),
      saveBtn
    ]);
    var hist = el('div', { cls: 'history' }, [el('h3', { text: 'History' }), el('div', { cls: 'm', text: 'Loading…' })]);

    openModal(el('div', null, [head].concat(banners, [form, reasonField, notice, errBox, actions], add ? [] : [commentsBox('style', r.sr), hist])));

    saveBtn.addEventListener('click', function () {
      errBox.textContent = '';
      var ch = changes();
      if (!Object.keys(ch).length && !add && !newRemark.value.trim()) { errBox.textContent = 'Nothing has changed.'; return; }
      refreshNotice();
      if (reasonNeeded && reason.value.trim().length < b.rules.minReason) {
        errBox.textContent = 'Please write a reason of at least ' + b.rules.minReason + ' characters before saving.';
        reason.focus(); return;
      }
      saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
      var p = add ? api('addStyle', S.token, Object.assign({ reason: reason.value, season: S.boot.season.code }, ch))
                  : api('updateStyle', S.token, { sr: r.sr, version: r.version, changes: ch, newRemark: newRemark.value, reason: reason.value });
      p.then(function (res) {
        if (add) {
          S.rows.push(res); toast('Style ' + res.style + ' added (SR# ' + res.sr + ').');
        } else {
          var i = S.rows.findIndex(function (x) { return String(x.sr) === String(r.sr); });
          S.rows[i] = res.row;
          var parts = [];
          if (res.applied.length) parts.push('Saved: ' + res.applied.join(', ') + '.');
          res.requests.forEach(function (q) { parts.push('Sent to ' + q.level + ' for approval: ' + q.summary + '.'); });
          toast(parts.join(' '));
        }
        closeModal(); buildFilters(); renderStyles();
      }).catch(function (err) {
        errBox.textContent = err.message; saveBtn.disabled = false; saveBtn.textContent = add ? 'Add style' : 'Save';
      });
    });

    if (!add) {
      api('getStyleHistory', S.token, r.sr).then(function (list) {
        var box = hist.lastChild; clear(box); box.className = '';
        if (!list.length) { box.appendChild(el('div', { cls: 'm', text: 'No changes recorded yet.' })); return; }
        list.slice(0, 50).forEach(function (l) {
          var what = l['Change Type'] === 'Remark Added' ? l['New Value']
            : l['Field'] ? l['Field'] + ': ' + (l['Old Value'] || '(blank)') + ' → ' + (l['New Value'] || '(blank)') : '';
          box.appendChild(el('div', { cls: 'item' }, [
            el('div', null, [el('b', { text: l['Change Type'] }), ' ', what]),
            el('div', { cls: 'm', text: l['Date'] + ' ' + l['Time'] + ' · ' + l['User Name'] + (l['Reason'] ? ' · Reason: ' + l['Reason'] : '') })
          ]));
        });
      }).catch(function (err) { hist.lastChild.textContent = err.message; });
    }
  }

  function deleteDialog(r) {
    var reason = el('textarea', { placeholder: 'Why is this style being deleted?' });
    var err = el('div', { cls: 'error' });
    var btn = el('button', { cls: 'btn danger', type: 'button', text: 'Delete' });
    openModal(el('div', null, [
      el('h2', { text: 'Delete ' + r.style + '?' }),
      el('div', { cls: 'sub', text: 'The row is moved to the "Deleted Styles" sheet and the deletion is logged. Pending requests on this style are closed.' }),
      field('Reason *', reason), err,
      el('div', { cls: 'actions' }, [el('button', { cls: 'btn secondary', type: 'button', text: 'Cancel', onclick: function () { styleForm('edit', r); } }), btn])
    ]), true);
    btn.addEventListener('click', function () {
      btn.disabled = true;
      api('deleteStyle', S.token, r.sr, reason.value).then(function () {
        S.rows = S.rows.filter(function (x) { return String(x.sr) !== String(r.sr); });
        closeModal(); renderStyles(); toast('Style ' + r.style + ' deleted.');
      }).catch(function (e) { err.textContent = e.message; btn.disabled = false; });
    });
  }

  // ---------- projects list (per team): Heads add and ask for changes; the Admin approves or changes directly ----------
  $('btnProjects').addEventListener('click', function () { projectsDialog(); });
  function projectsDialog(msg) {
    var b = S.boot, me = b.user, admin = isAdmin(), head = me.role === 'Head';
    var body = el('div', null, [el('div', { cls: 'loading', text: 'Loading…' })]);
    var info = el('div', { cls: 'note info', text: admin ? 'Approve new projects, or rename and remove them directly. A project used by styles cannot be removed; renaming changes it on every style.'
      : head ? 'Add projects for your team. A new project shows as Pending until the Admin approves it, and styles can use it meanwhile. Renaming or removing a project goes to the Admin for approval.'
      : 'Your team\'s projects. Only your Team Head can add or change projects.' });
    var form = el('div');
    openModal(el('div', null, [el('h2', { text: 'Projects' }), info, msg ? el('div', { cls: 'note info', text: msg }) : null, body, form,
      el('div', { cls: 'actions' }, [el('button', { cls: 'btn secondary', type: 'button', text: 'Close', onclick: closeModal })])]), 'wide');
    var count = function (n) { return S.rows.filter(function (r) { return String(r.project || '').toLowerCase() === n.toLowerCase(); }).length; };
    var reload = function (m) { api('getBootstrap', S.token, S.season || '').then(function (bb) { S.boot = bb; S.rows = bb.rows; setBadge(bb.pendingForMe); renderStyles(); projectsDialog(m); }); };
    var showForm = function (title, fields, okText, run) {
      var err = el('div', { cls: 'error' }), btn = el('button', { cls: 'btn small', type: 'button', text: okText });
      clear(form); form.appendChild(el('div', { cls: 'projform' }, [el('b', { text: title })].concat(fields, [err,
        el('div', { cls: 'actions' }, [el('button', { cls: 'btn secondary small', type: 'button', text: 'Cancel', onclick: function () { clear(form); } }), btn])])));
      btn.addEventListener('click', function () { err.textContent = ''; btn.disabled = true; run().catch(function (e) { err.textContent = e.message; btn.disabled = false; }); });
    };
    var newBtn = (admin || head) ? el('button', { cls: 'btn small', type: 'button', text: '+ New project', onclick: function () {
      var num = el('input', { type: 'text', maxlength: '40', placeholder: 'e.g. WV-SS27-P01' });
      var team = selectOf(['Woven', 'Knits'], '');
      showForm('New project', [field('Project Number', num)].concat(admin ? [field('Team', team)] : []), 'Add project', function () {
        return api('createProject', S.token, { number: num.value, team: team.value, season: S.boot.season.code }).then(function (res) {
          reload(res.status === 'Approved' ? 'Project ' + res.number + ' added.' : 'Project ' + res.number + ' added and sent to the Admin for approval.');
        });
      });
    } }) : null;
    api('getProjects', S.token, S.boot.season.code).then(function (list) {
      S.boot.projects = list; clear(body);
      if (newBtn) body.appendChild(el('div', { style: 'margin:10px 0' }, [newBtn]));
      if (!list.length) { body.appendChild(el('div', { cls: 'loading', text: 'No projects yet.' })); return; }
      var tb = el('tbody');
      list.forEach(function (p) {
        var n = count(p.number), mine = admin || (head && p.team === me.team);
        var waiting = p.pending.filter(function (q) { return q.type !== 'New Project'; })[0];
        var acts = [];
        if (admin && p.status !== 'Approved') {
          var newReq = p.pending.filter(function (q) { return q.type === 'New Project'; })[0];
          acts.push(el('button', { cls: 'btn ok small', type: 'button', text: 'Approve', onclick: function () {
            (newReq ? api('decideRequest', S.token, newReq.id, 'Approve', '') : api('setProjectStatus', S.token, p.number, 'Approved', ''))
              .then(function () { reload('Project ' + p.number + ' approved.'); }).catch(function (e) { toast(e.message, true); });
          } }));
          if (p.status === 'Pending') acts.push(el('button', { cls: 'btn danger small', type: 'button', text: 'Reject', onclick: function () {
            var note = el('textarea', { placeholder: 'Why is this project rejected? (required)' });
            showForm('Reject project ' + p.number, [field('Note', note)], 'Reject', function () {
              return (newReq ? api('decideRequest', S.token, newReq.id, 'Reject', note.value) : api('setProjectStatus', S.token, p.number, 'Rejected', note.value))
                .then(function () { reload('Project ' + p.number + ' rejected.'); });
            });
          } }));
        }
        if (mine && !waiting) {
          acts.push(el('button', { cls: 'btn secondary small', type: 'button', text: 'Rename', onclick: function () {
            var nn = el('input', { type: 'text', maxlength: '40' }); nn.value = p.number;
            var why = el('textarea', { placeholder: admin ? 'Optional note' : 'Why should it be renamed? (required)' });
            showForm('Rename project ' + p.number + (n ? ' (' + n + ' styles follow)' : ''), [field('New Project Number', nn), field(admin ? 'Note' : 'Reason', why)], admin ? 'Rename' : 'Send for Admin approval', function () {
              return api('changeProject', S.token, { number: p.number, action: 'rename', newNumber: nn.value, reason: why.value }).then(function (res) {
                reload(res.done ? 'Project renamed; ' + res.renamed + ' style(s) updated.' : 'Rename sent to the Admin for approval.');
              });
            });
          } }));
          if (!n) acts.push(el('button', { cls: 'btn secondary small', type: 'button', text: 'Remove', onclick: function () {
            var why = el('textarea', { placeholder: admin ? 'Optional note' : 'Why should it be removed? (required)' });
            showForm('Remove project ' + p.number, [field(admin ? 'Note' : 'Reason', why)], admin ? 'Remove' : 'Send for Admin approval', function () {
              return api('changeProject', S.token, { number: p.number, action: 'remove', reason: why.value }).then(function (res) {
                reload(res.done ? 'Project ' + p.number + ' removed.' : 'Removal sent to the Admin for approval.');
              });
            });
          } }));
        }
        var st = p.status === 'Approved' ? 'Approved' + (p.decidedOn ? ' · ' + p.decidedOn : '') : p.status;
        tb.appendChild(el('tr', null, [
          el('td', null, [el('b', { text: p.number })]), el('td', { text: p.team }),
          el('td', null, [el('span', { cls: 'pill ' + (p.status === 'Approved' ? 'PApproved' : p.status === 'Rejected' ? 'PRejected' : 'PPending'), text: st }),
            p.status === 'Rejected' && p.note ? el('div', { cls: 'asof', text: 'Note: ' + p.note }) : null]),
          el('td', { cls: 'num', text: fmtN(n) }),
          el('td', { text: p.createdBy + (p.createdOn ? ' · ' + p.createdOn : '') }),
          el('td', { cls: 'wrap', text: waiting ? (waiting.type === 'Project Rename' ? 'Waiting: rename to ' + waiting.newNumber : 'Waiting: removal') + ' (asked by ' + waiting.by + ')' : '' }),
          el('td', { cls: 'acts' }, acts)
        ]));
      });
      body.appendChild(el('div', { cls: 'tablewrap', style: 'max-height:52vh' }, [el('table', { cls: 'projtab' }, [
        el('thead', null, [el('tr', null, ['Project #', 'Team', 'Status', 'Styles', 'Added by', 'Change waiting', ''].map(function (h) { return el('th', { text: h }); }))]), tb])]));
    }).catch(function (e) { clear(body); body.appendChild(el('div', { cls: 'error', text: e.message })); });
  }

  // ---------- approvals ----------
  $('apprFilter').addEventListener('change', renderRequests);
  function loadRequests() {
    var cached = cacheGet('req');
    if (cached) { S.requests = cached; try { renderRequests(); } catch (e) { cached = null; } }
    if (!cached) { clear($('apprMine')); $('apprMine').appendChild(el('div', { cls: 'loading', text: 'Loading…' })); }
    api('listRequests', S.token).then(function (list) {
      cachePut('req', list);
      S.requests = list;
      setBadge(list.filter(function (q) { return q.canDecide; }).length);
      renderRequests();
    }).catch(function (e) { toast(e.message, true); });
  }
  function renderRequests() {
    var mine = $('apprMine'); clear(mine);
    var dec = S.requests.filter(function (q) { return q.canDecide; });
    if (!dec.length) mine.appendChild(el('div', { cls: 'asof', text: 'Nothing is waiting for your decision.' }));
    dec.forEach(function (q) {
      mine.appendChild(el('div', { cls: 'reqcard' }, [
        el('div', { cls: 'top' }, [el('b', { text: q.style }), el('span', { cls: 'pill Pending', text: q.type }),
          el('span', { cls: 'asof', text: (q.sr !== '' ? 'SR# ' + q.sr + ' · ' : '') + q.requesterName + ' (' + q.requesterRole + ') · ' + q.requestedOn + ' · Approver: ' + q.level })]),
        el('div', { cls: 'sum', text: q.summary }),
        el('div', { cls: 'why', text: 'Reason: ' + q.reason }),
        q.headApproval ? el('div', { cls: 'why', text: 'Approved by Team Head: ' + q.headApproval }) : null,
        el('div', { cls: 'actions' }, [
          q.isBulk ? el('button', { cls: 'btn secondary small left', type: 'button', text: 'View styles', onclick: function () { viewBatch(q); } }) : null,
          el('button', { cls: 'btn danger small', type: 'button', text: 'Reject', onclick: function () { decide(q, 'Reject'); } }),
          el('button', { cls: 'btn ok small', type: 'button', text: 'Approve', onclick: function () { decide(q, 'Approve'); } })
        ])
      ]));
    });
    var f = $('apprFilter').value;
    var list = S.requests.filter(function (q) { return !f || q.status === f; });
    $('apprCount').textContent = fmtN(list.length) + ' requests';
    var tb = $('apprBody'); clear(tb);
    list.forEach(function (q) {
      tb.appendChild(el('tr', null, [
        el('td', { text: q.id }), el('td', { text: q.requestedOn }), el('td', { text: q.requesterName }),
        el('td', { text: q.style + (q.sr !== '' && q.sr != null ? ' (SR# ' + q.sr + ')' : '') }), el('td', { text: q.type }), el('td', { text: q.level }),
        el('td', { cls: 'wrap', text: q.summary }), el('td', { cls: 'wrap', text: q.reason }),
        el('td', null, [el('span', { cls: 'pill ' + q.status, text: q.status })]),
        el('td', { text: q.decidedBy ? q.decidedBy + ' · ' + q.decidedOn : '' }), el('td', { cls: 'wrap', text: q.note }),
        el('td', null, [
          q.isBulk ? el('button', { cls: 'btn secondary small', type: 'button', text: 'View styles', onclick: function () { viewBatch(q); } }) : null, ' ',
          q.mine && q.status === 'Pending' ? el('button', { cls: 'btn secondary small', type: 'button', text: 'Withdraw',
          onclick: function (e) { e.stopPropagation(); withdraw(q); } }) : null])
      ]));
    });
    if (!list.length) tb.appendChild(el('tr', null, [el('td', { cls: 'loading', colspan: '12', text: 'No requests.' })]));
  }
  function decide(q, decision, lines) {
    var note = el('textarea', { placeholder: decision === 'Reject' ? 'Why are you rejecting this? (required)' : 'Optional note' });
    var err = el('div', { cls: 'error' });
    var btn = el('button', { cls: 'btn ' + (decision === 'Approve' ? 'ok' : 'danger'), type: 'button', text: decision });
    openModal(el('div', null, [
      el('h2', { text: decision + ' request' }),
      el('div', { cls: 'sub', text: q.style + ' · ' + q.summary }),
      lines ? el('div', { cls: 'note info', text: lines.length + ' selected style(s) will be added. Unticked ready rows are recorded as "Rejected by Admin".' }) : null,
      el('div', { cls: 'why', text: 'Reason given: ' + q.reason }),
      field('Note', note), err,
      el('div', { cls: 'actions' }, [el('button', { cls: 'btn secondary', type: 'button', text: 'Cancel', onclick: closeModal }), btn])
    ]), true);
    btn.addEventListener('click', function () {
      btn.disabled = true;
      api('decideRequest', S.token, q.id, decision, note.value, lines || null).then(function (res) {
        closeModal();
        toast(decision === 'Reject' ? 'Request rejected.' : res && res.status === 'Forwarded' ? 'Approved. Sent to the Admin for final approval.' : (res && res.added != null
          ? 'Approved: ' + res.added + ' style(s) added' + (res.rejected ? ', ' + res.rejected + ' rejected' : '') + (res.skipped ? ', ' + res.skipped + ' skipped (see Bulk Imports sheet).' : '.')
          : res && res.copied != null ? 'Partial payment approved. QC results copied for ' + res.copied + ' of ' + res.lines + ' SKUs; QC can see it now.'
          : 'Request approved and applied.'));
        loadRequests(); refreshRowsQuietly();
      }).catch(function (e) { err.textContent = e.message; btn.disabled = false; if (/Outdated|no longer exists/.test(e.message)) loadRequests(); });
    });
  }
  function withdraw(q) {
    api('withdrawRequest', S.token, q.id).then(function () { toast('Request withdrawn.'); loadRequests(); refreshRowsQuietly(); })
      .catch(function (e) { toast(e.message, true); });
  }
  function refreshAfterRename() {   // names changed: reload rows and the Merchandiser filter lists
    api('getBootstrap', S.token, S.season || '').then(function (b) {
      cachePut('boot:' + b.season.code, b);
      S.boot = b; S.rows = b.rows; setBadge(b.pendingForMe);
      S.filters.merch = ''; buildFilters(); renderStyles(); S.pay = null;
    }).catch(function () {});
  }
  function refreshRowsQuietly() {
    api('getBootstrap', S.token, S.season || '').then(function (b) { cachePut('boot:' + b.season.code, b); S.boot = b; S.rows = b.rows; setBadge(b.pendingForMe); renderStyles(); }).catch(function () {});
  }

  // ---------- bulk import ----------
  var BULK_COLS = ['project', 'style', 'gender', 'origin', 'category', 'subcat', 'qty', 'merch', 'factory', 'status', 'theme', 'launch', 'delivery', 'remarks', 'fabric'];
  var HEADER_ALIAS = { 'project number': 'project', 'project': 'project', 'project #': 'project', 'project no': 'project', 'style': 'style', 'style code': 'style', 'updated final style': 'style', 'gender': 'gender', 'origin': 'origin',
    'category': 'category', 'sub-category': 'subcat', 'sub category': 'subcat', 'subcategory': 'subcat', 'po qty': 'qty', 'qty': 'qty',
    'merchandiser': 'merch', 'updated factory': 'factory', 'factory': 'factory', 'process flow status': 'status', 'status': 'status',
    'theme': 'theme', 'launch month': 'launch', 'launch': 'launch', 'delivery date': 'delivery', 'remarks': 'remarks',
    'fabric type': 'fabric', 'fabric': 'fabric' };

  function parseDelimited(text) {
    text = String(text || '').replace(/\r\n?/g, '\n');
    var first = text.split('\n')[0] || '';
    var delim = (first.split('\t').length >= first.split(',').length) ? '\t' : ',';
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"' && cell === '') q = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
  }
  function normDate(v) {
    v = String(v || '').trim();
    if (!v) return '';
    if (/^delivered$/i.test(v)) return 'Delivered';
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    var m = v.match(/^(\d{1,2})[-\s\/]([A-Za-z]{3})[A-Za-z]*[-\s\/,]+(\d{2,4})$/);
    if (m) {
      var mi = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[2].toLowerCase());
      var y = m[3].length === 2 ? '20' + m[3] : m[3];
      if (mi >= 0) return y + '-' + ('0' + (mi + 1)).slice(-2) + '-' + ('0' + m[1]).slice(-2);
    }
    return v; // server reports it as invalid
  }
  function rowsFromText(text) {
    var grid = parseDelimited(text);
    if (grid.length < 2) throw new Error('Paste the header row and at least one style row.');
    var hdr = grid[0].map(function (h) { return HEADER_ALIAS[String(h).trim().toLowerCase().replace(/\*/g, '').trim()] || null; });
    var missing = BULK_COLS.filter(function (k) { return ['remarks', 'delivery'].indexOf(k) < 0 && hdr.indexOf(k) < 0; });
    if (missing.length) throw new Error('These columns are missing from the header row: ' + missing.map(function (k) { return LABEL[k]; }).join(', ') + '. Use the uploader template.');
    return grid.slice(1).map(function (cells, i) {
      var o = { _line: i + 2 };
      hdr.forEach(function (k, j) { if (k) o[k] = String(cells[j] == null ? '' : cells[j]).trim(); });
      o.qty = String(o.qty || '').replace(/,/g, '');
      o.delivery = normDate(o.delivery);
      return o;
    });
  }

  $('btnBulk').addEventListener('click', bulkDialog);
  function bulkDialog() {
    var admin = isAdmin();
    var ta = el('textarea', { placeholder: 'Open the uploader template in Excel, select the header row and all style rows, copy (Ctrl+C) and paste here (Ctrl+V).', style: 'min-height:160px' });
    var file = el('input', { type: 'file', accept: '.csv,.txt' });
    var err = el('div', { cls: 'error' });
    var result = el('div');
    var checkBtn = el('button', { cls: 'btn', type: 'button', text: 'Check rows' });
    file.addEventListener('change', function () {
      var f = file.files[0]; if (!f) return;
      var rd = new FileReader(); rd.onload = function () { ta.value = rd.result; }; rd.readAsText(f);
    });
    openModal(el('div', null, [
      el('h2', { text: 'Bulk import styles' }),
      el('div', { cls: 'sub', text: admin ? 'Styles you import are added straight away.'
        : 'Your batch goes to the Admin for approval. Styles are added to the data only after approval.' }),
      el('div', { cls: 'note info tplnote' }, [el('span', { text: 'Use the uploader template. Paste the header row and the style rows below, or choose a CSV file saved from the template. Rows with errors are shown and can be fixed before you send.' }),
        el('button', { cls: 'btn secondary small', type: 'button', text: '⬇ Download template', title: 'Excel template with today\'s lists of merchandisers, factories and statuses', onclick: downloadStyleTemplate })]),
      field('Paste rows from Excel', ta), field('…or choose a CSV file', file), err,
      el('div', { cls: 'actions' }, [el('button', { cls: 'btn secondary', type: 'button', text: 'Close', onclick: closeModal }), checkBtn]),
      result
    ]), 'wide');

    var lastRows = null;
    checkBtn.addEventListener('click', function () {
      err.textContent = ''; clear(result);
      var rows;
      try { rows = rowsFromText(ta.value); } catch (e) { err.textContent = e.message; return; }
      checkBtn.disabled = true; checkBtn.textContent = 'Checking…';
      api('previewBulk', S.token, rows, S.boot.season.code).then(function (res) {
        lastRows = rows; renderBulkPreview(res);
      }).catch(function (e) { err.textContent = e.message; })
        .then(function () { checkBtn.disabled = false; checkBtn.textContent = 'Check rows'; });
    });

    function renderBulkPreview(res) {
      clear(result);
      result.appendChild(el('h3', { cls: 'section', text: res.total + ' rows: ' + res.ok + ' ready, ' + res.bad + ' with errors · ' + fmtN(res.qty) + ' pcs ready' }));
      result.appendChild(batchTable(res.rows));
      if (res.bad) result.appendChild(el('div', { cls: 'note bad', text: 'Fix the rows with errors in Excel, paste again and press Check rows. A batch can only be sent when every row is ready.' }));
      if (res.bad || !res.ok) return;
      var reason = el('textarea', { placeholder: admin ? 'Optional note' : 'Why are these styles being added? (required)' });
      var sendBtn = el('button', { cls: 'btn ok', type: 'button', text: admin ? 'Add ' + res.ok + ' styles' : 'Send ' + res.ok + ' styles for Admin approval' });
      var e2 = el('div', { cls: 'error' });
      result.appendChild(field(admin ? 'Note' : 'Reason *', reason));
      result.appendChild(e2);
      result.appendChild(el('div', { cls: 'actions' }, [sendBtn]));
      sendBtn.addEventListener('click', function () {
        e2.textContent = '';
        if (!admin && reason.value.trim().length < S.boot.rules.minReason) { e2.textContent = 'Please write a reason of at least ' + S.boot.rules.minReason + ' characters.'; reason.focus(); return; }
        sendBtn.disabled = true; sendBtn.textContent = 'Sending…';
        api('submitBulk', S.token, lastRows, reason.value, S.boot.season.code).then(function (r) {
          closeModal();
          if (r.mode === 'added') { toast(r.count + ' styles added.'); refreshRowsQuietly(); }
          else { toast(r.count + ' styles sent to the Admin for approval (request ' + r.id + ').'); }
        }).catch(function (e) { e2.textContent = e.message; sendBtn.disabled = false; sendBtn.textContent = 'Send again'; });
      });
    }
  }

  function batchTable(rows, sel) {
    var cols = [['line', 'Line'], ['project', 'Project #'], ['style', 'Style'], ['merch', 'Merchandiser'], ['category', 'Category'], ['subcat', 'Sub-Category'],
      ['qty', 'PO Qty'], ['factory', 'Factory'], ['status', 'Status'], ['launch', 'Launch'], ['delivery', 'Delivery']];
    var tb = el('tbody');
    rows.forEach(function (r) {
      var cells = cols.map(function (c) {
        var v = c[0] === 'line' ? r.line : r.data[c[0]];
        if (c[0] === 'delivery') v = fmtDate(v);
        return el('td', { cls: c[0] === 'qty' ? 'num' : null, text: v == null ? '' : String(v) });
      });
      var res = r.result != null ? el('td', { cls: 'wrap', text: r.result + (r.sr ? ' (SR# ' + r.sr + ')' : '') })
        : r.errors.length ? el('td', { cls: 'wrap badc', text: r.errors.join('; ') }) : el('td', { cls: 'okc', text: 'Ready' });
      var lead = [];
      if (sel) {
        var ok = !(r.errors && r.errors.length);
        var cb = el('input', { type: 'checkbox', disabled: !ok, title: ok ? null : 'This row fails the checks and cannot be added' });
        cb.checked = ok; cb.setAttribute('data-line', r.line);
        cb.addEventListener('change', sel.onChange);
        lead.push(el('td', { cls: 'cb' }, [cb]));
      }
      tb.appendChild(el('tr', null, lead.concat(cells, [res])));
    });
    var headCells = cols.map(function (c) { return el('th', { cls: c[0] === 'qty' ? 'num' : null, text: c[1] }); }).concat([el('th', { text: 'Check' })]);
    if (sel) headCells.unshift(el('th', { cls: 'cb', text: '✓' }));
    return el('div', { cls: 'tablewrap', style: 'max-height:45vh' }, [el('table', null, [
      el('thead', null, [el('tr', null, headCells)]), tb])]);
  }

  function viewBatch(q) {
    var box = el('div', { cls: 'loading', text: 'Loading…' });
    openModal(el('div', null, [
      el('h2', { text: q.style }),
      el('div', { cls: 'sub', text: q.summary + ' · by ' + q.requesterName + ' · ' + q.requestedOn }),
      el('div', { cls: 'why', text: 'Reason: ' + q.reason }),
      box,
      el('div', { cls: 'actions' }, [
        el('button', { cls: 'btn secondary', type: 'button', text: 'Close', onclick: closeModal }),
        q.canDecide ? el('button', { cls: 'btn danger', type: 'button', text: 'Reject whole batch', onclick: function () { decide(q, 'Reject'); } }) : null,
        q.canDecide ? approveBtn : null
      ])
    ]), 'wide');
    var approveBtn = el('button', { cls: 'btn ok', type: 'button', text: 'Approve' });
    var modalActions = box.parentNode.querySelector('.actions');
    if (q.canDecide) modalActions.appendChild(approveBtn);
    var tableHolder;
    function selected() {
      return Array.prototype.map.call(tableHolder.querySelectorAll('input[type=checkbox][data-line]:checked'), function (c) { return Number(c.getAttribute('data-line')); });
    }
    function updateCount() {
      var n = selected().length, all = tableHolder.querySelectorAll('input[type=checkbox][data-line]:not(:disabled)').length;
      countEl.textContent = n + ' of ' + all + ' ready styles selected';
      approveBtn.textContent = 'Approve selected (' + n + ')'; approveBtn.disabled = n === 0;
    }
    var countEl = el('span', { cls: 'count' });
    approveBtn.addEventListener('click', function () { decide(q, 'Approve', selected()); });
    api('getBulkBatch', S.token, q.id).then(function (b) {
      var bad = b.rows.filter(function (r) { return r.errors && r.errors.length; }).length;
      var canPick = q.canDecide && b.status === 'Pending';
      var parent = box.parentNode;
      tableHolder = el('div', null, [batchTable(b.rows, canPick ? { onChange: updateCount } : null)]);
      var setAll = function (on) {
        tableHolder.querySelectorAll('input[type=checkbox][data-line]:not(:disabled)').forEach(function (c) { c.checked = on; });
        updateCount();
      };
      var wrap = el('div', null, [
        b.status === 'Pending' ? el('div', { cls: 'note ' + (bad ? 'warn' : 'info'), text: (bad
          ? bad + ' row(s) fail the checks now (shown in red) and cannot be added. '
          : 'All ' + b.rows.length + ' rows pass the checks as of now. ') +
          (canPick ? 'Untick any style you do not want; only the ticked styles are added.' : '') }) : null,
        canPick ? el('div', { cls: 'selbar' }, [
          el('button', { cls: 'btn secondary small', type: 'button', text: 'Select all', onclick: function () { setAll(true); } }),
          el('button', { cls: 'btn secondary small', type: 'button', text: 'Deselect all', onclick: function () { setAll(false); } }),
          countEl]) : null,
        tableHolder]);
      parent.replaceChild(wrap, box);
      if (canPick) updateCount(); else approveBtn.classList.add('hidden');
    }).catch(function (e) { box.textContent = e.message; });
  }

  // ---------- download: builds a real .xlsx in the browser (no outside library) ----------
  var CRC_TABLE = (function () {
    var t = [];
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zipStore(files) {
    var enc = new TextEncoder(), parts = [], central = [], offset = 0;
    var d = new Date();
    var dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    var dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    function u16(v) { return [v & 255, (v >>> 8) & 255]; }
    function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
      var common = [].concat(u16(20), u16(0x0800), u16(0), u16(dosTime), u16(dosDate), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
      var local = new Uint8Array([].concat(u32(0x04034b50), common));
      parts.push(local, name, data);
      central.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), common, u16(0), u16(0), u16(0), u32(0), u32(offset))), name);
      offset += local.length + name.length + data.length;
    });
    var cdSize = central.reduce(function (n, p) { return n + p.length; }, 0);
    var end = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(cdSize), u32(offset), u16(0)));
    return new Blob(parts.concat(central, [end]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  function xesc(v) {
    return String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function colName(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function excelSerial(str) {
    var m = String(str).match(/^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}):(\d{2}))?/);
    if (!m) return null;
    var ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    return { v: (ms - Date.UTC(1899, 11, 30)) / 86400000, time: !!(m[4] && (m[4] !== '00' || m[5] !== '00' || m[6] !== '00')) };
  }
  var COL_STYLE = { text: 4, date: 2, month: 5, money: 6, int: 7, pdate: 10, pmonth: 11 };   // pdate 12-Dec-26, pmonth Dec-26 (Payments)
  var TOP_STYLE = { text: 13, pdate: 14, pmonth: 15, money: 16, pdt: 17, int: 18 };   // sheets with sh.top (Payments download)
  function sheetXml(sh) {
    var widths = sh.widths ? sh.widths.slice() : sh.header.map(function (h) { return Math.min(Math.max(String(h).length + 2, 10), 50); });
    function cell(v, r, c, isHead) {
      var ref = colName(c) + r;
      if (isHead) return '<c r="' + ref + '" t="inlineStr" s="' + (sh.top ? 19 : 1) + '"><is><t>' + xesc(v) + '</t></is></c>';
      var ts = sh.top ? (TOP_STYLE[sh.colFmt && sh.colFmt[c]] || 13) : 0;
      if (v === '' || v == null) return sh.top ? '<c r="' + ref + '" s="' + ts + '"/>' : '';
      if (sh.top) {   // every cell bordered and top aligned; dates and money keep their format
        if (typeof v === 'object' && v.d) { var e2 = excelSerial(v.d); if (e2) return '<c r="' + ref + '" s="' + ts + '"><v>' + e2.v + '</v></c>'; v = v.d; }
        if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '" s="' + ts + '"><v>' + v + '</v></c>';
        return '<c r="' + ref + '" t="inlineStr" s="' + ts + '"><is><t xml:space="preserve">' + xesc(String(v)) + '</t></is></c>';
      }
      if (typeof v === 'object' && v.h != null) return '<c r="' + ref + '" t="inlineStr" s="8"><is><t xml:space="preserve">' + xesc(v.h) + '</t></is></c>';
      if (typeof v === 'object' && v.d) {
        var ex = excelSerial(v.d);
        if (ex) { var st = v.f === 'm' ? 11 : v.f === 's' ? (ex.time ? 12 : 10) : (ex.time ? 3 : 2);
          widths[c] = Math.max(widths[c], ex.time ? 18 : 12); return '<c r="' + ref + '" s="' + st + '"><v>' + ex.v + '</v></c>'; }
        v = v.d;
      }
      if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '"><v>' + v + '</v></c>';
      if (typeof v === 'boolean') return '<c r="' + ref + '" t="b"><v>' + (v ? 1 : 0) + '</v></c>';
      var str = String(v);
      if (!sh.widths) widths[c] = Math.min(Math.max(widths[c], str.length + 2), 60);
      return '<c r="' + ref + '" t="inlineStr"' + (sh.plain ? ' s="9"' : '') + '><is><t xml:space="preserve">' + xesc(str) + '</t></is></c>';
    }
    var rowsXml = ['<row r="1">' + sh.header.map(function (h, c) { return cell(h, 1, c, true); }).join('') + '</row>'];
    sh.rows.forEach(function (row, i) {
      rowsXml.push('<row r="' + (i + 2) + '">' + row.map(function (v, c) { return cell(v, i + 2, c, false); }).join('') + '</row>');
    });
    var last = colName(Math.max(sh.header.length - 1, 0));
    var dv = (sh.validations || []).map(function (v) {   // dropdown lists, dates and numbers in upload templates
      var strict = v.strict !== false;
      return '<dataValidation type="' + v.type + '"' + (v.op ? ' operator="' + v.op + '"' : '') + ' allowBlank="1" showInputMessage="1" showErrorMessage="1"' +
        (strict ? '' : ' errorStyle="warning"') + (v.error ? ' errorTitle="Check the value" error="' + xesc(v.error) + '"' : '') +
        (v.prompt ? ' promptTitle="' + xesc(v.title || 'Tip') + '" prompt="' + xesc(v.prompt) + '"' : '') + ' sqref="' + v.sqref + '">' +
        '<formula1>' + xesc(v.formula) + '</formula1></dataValidation>';
    });
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"' + (sh.plain ? ' showGridLines="0"' : '') + '>' + (sh.plain ? '' : sh.freezeCols ? '<pane xSplit="' + sh.freezeCols + '" ySplit="1" topLeftCell="' + colName(sh.freezeCols) + '2" activePane="bottomRight" state="frozen"/>' : '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>') + '</sheetView></sheetViews>' +
      '<cols>' + widths.map(function (w, i) { var st = sh.colFmt && !sh.top && COL_STYLE[sh.colFmt[i]]; return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"' + (st ? ' style="' + st + '"' : '') + '/>'; }).join('') + '</cols>' +
      '<sheetData>' + rowsXml.join('') + '</sheetData>' +
      (sh.plain || sh.noFilter ? '' : '<autoFilter ref="A1:' + last + Math.max(sh.rows.length + 1, 1) + '"/>') +
      (sh.merges && sh.merges.length ? '<mergeCells count="' + sh.merges.length + '">' + sh.merges.map(function (m) {
        return '<mergeCell ref="' + colName(m[1]) + m[0] + ':' + colName(m[1]) + m[2] + '"/>'; }).join('') + '</mergeCells>' : '') +
      (dv.length ? '<dataValidations count="' + dv.length + '">' + dv.join('') + '</dataValidations>' : '') + '</worksheet>';
  }
  function buildXlsx(sheets) {
    var used = {};
    var names = sheets.map(function (s) {
      var n = String(s.name).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31) || 'Sheet', base = n, k = 2;
      while (used[n.toLowerCase()]) n = base.slice(0, 28) + ' ' + (k++);
      used[n.toLowerCase()] = 1; return n;
    });
    var files = [
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        names.map(function (n, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        names.map(function (n, i) { return '<sheet name="' + xesc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets>' +
        '<definedNames>' + names.map(function (n, i) { var s = sheets[i]; if (s.plain || s.noFilter) return ''; return '<definedName name="_xlnm._FilterDatabase" localSheetId="' + i + '" hidden="1">\'' + xesc(n).replace(/'/g, "''") + '\'!$A$1:$' + colName(Math.max(s.header.length - 1, 0)) + '$' + Math.max(s.rows.length + 1, 1) + '</definedName>'; }).join('') + '</definedNames></workbook>' },
      { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        names.map(function (n, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
        '<Relationship Id="rId' + (names.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
      { name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<numFmts count="7"><numFmt numFmtId="164" formatCode="dd\-mmm\-yyyy"/><numFmt numFmtId="165" formatCode="dd\-mmm\-yyyy hh:mm"/><numFmt numFmtId="166" formatCode="mmm\-yyyy"/><numFmt numFmtId="167" formatCode="#,##0.00"/><numFmt numFmtId="168" formatCode="dd\-mmm\-yy"/><numFmt numFmtId="169" formatCode="mmm\-yy"/><numFmt numFmtId="170" formatCode="dd\-mmm\-yy hh:mm"/></numFmts>' +
        '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font></fonts>' +
        '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F3A5F"/><bgColor indexed="64"/></patternFill></fill></fills>' +
        '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' +
        '<border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="20"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
        '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
        '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
        '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
        '<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
        '<xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
        '<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
        '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>' +
        '<xf numFmtId="168" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
        '<xf numFmtId="169" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
        '<xf numFmtId="170" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
        // 13-19: one-row-per-SKU payments sheet (thin borders, top aligned so merged cells read from the top)
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>' +
        '<xf numFmtId="168" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top"/></xf>' +
        '<xf numFmtId="169" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top"/></xf>' +
        '<xf numFmtId="167" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>' +
        '<xf numFmtId="170" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top"/></xf>' +
        '<xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>' +
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf></cellXfs>' +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' }
    ];
    sheets.forEach(function (sh, i) { files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: sheetXml(sh) }); });
    return zipStore(files);
  }
  function saveBlob(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  // upload templates are built from the app's current lists, so names, factories and steps are always up to date
  function listsSheet(cols) {   // cols: [[title, values]] -> sheet + range per column
    var n = Math.max.apply(null, cols.map(function (c) { return c[1].length; }).concat([1]));
    var rows = []; for (var i = 0; i < n; i++) rows.push(cols.map(function (c) { return c[1][i] == null ? '' : c[1][i]; }));
    var refs = cols.map(function (c, j) { return 'Lists!$' + colName(j) + '$2:$' + colName(j) + '$' + Math.max(c[1].length + 1, 2); });
    return { sheet: { name: 'Lists', header: cols.map(function (c) { return c[0]; }), rows: rows, noFilter: true }, refs: refs };
  }
  function instrSheet(lines) {
    return { name: 'Instructions', header: [lines[0]], plain: true, widths: [130],
      rows: lines.slice(1).map(function (l) { return [l && l.charAt(0) === '#' ? { h: l.slice(1) } : l]; }) };
  }
  function downloadStyleTemplate() {
    var b = S.boot, o = b.options, rows = 501;
    var L = listsSheet([['Gender', o.gender], ['Origin', o.origin], ['Category', o.category], ['Sub-Category', o.subcat],
      ['Merchandiser', o.merch], ['Updated Factory', b.factories || []], ['Process flow status', b.steps.filter(function (x) { return x !== 'Cancel'; })],
      ['Theme', o.theme], ['Launch Month', o.launch], ['Fabric Type', o.fabric],
      ['Project Number', (b.projects || []).filter(function (p) { return isAdmin() || p.team === b.user.team; }).map(function (p) { return p.number; })]]);
    var r = L.refs, lst = function (col, ref, strict, what) {
      return { type: 'list', sqref: col + '2:' + col + rows, formula: ref, strict: strict,
        error: strict ? 'Choose ' + what + ' from the list.' : 'This ' + what + ' is not in the list. Press Yes only if it is a new value you are sure about.' };
    };
    var main = { name: 'Styles', header: ['Project Number *', 'Updated Final Style *', 'Gender *', 'Origin *', 'Category *', 'Sub-Category *', 'PO Qty *', 'Merchandiser *', 'Updated Factory *', 'Process flow status *', 'Theme *', 'Launch Month *', 'Delivery Date', 'Remarks', 'Fabric Type *'],
      rows: [], noFilter: true, widths: [18, 22, 10, 10, 14, 18, 10, 20, 22, 26, 16, 14, 14, 36, 13],
      colFmt: ['text', 'text', 'text', 'text', 'text', 'text', 'int', 'text', 'text', 'text', 'text', 'text', 'date', 'text', 'text'],
      validations: [lst('A', r[10], true, 'a project of your team (a Team Head adds new projects in the app)'),
        lst('C', r[0], false, 'gender'), lst('D', r[1], false, 'origin'), lst('E', r[2], false, 'category'), lst('F', r[3], false, 'sub-category'),
        lst('H', r[4], true, 'a merchandiser of your team'), lst('I', r[5], true, 'an approved factory (ask the Admin to add a new one)'),
        lst('J', r[6], true, 'a process flow status'), lst('K', r[7], false, 'theme'), lst('L', r[8], true, 'a launch month'), lst('O', r[9], false, 'fabric type'),
        { type: 'whole', op: 'greaterThan', sqref: 'G2:G' + rows, formula: '0', error: 'PO Qty must be a whole number above 0.' } ] };
    var sc = S.boot.season.code, scf = sc.replace(/[^A-Za-z0-9]/g, '');
    var ins = instrSheet([sc + ' Style Tracker — Bulk Import Uploader (styles are added to season ' + sc + ' · ' + S.boot.season.name + ')', '',
      "Who can use it: Team Heads (for their own team) and the Admin. A Head's batch is added only after the Admin approves it.",
      'Lists in this file are as of ' + new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + '. Download a fresh template from the app if names or factories change.', '',
      '#HOW TO FILL',
      '1. Go to the "Styles" sheet. Do not change, move or delete the header row (row 1).',
      '2. Enter one style per row, starting from row 2. Columns marked * are required.',
      '3. Use the dropdown lists where they are given. Project Number, Merchandiser, Factory, Process flow status and Launch Month must come from the list.',
      '   Project Number: one of your team\'s projects. A Team Head adds new projects in the app (Styles → Projects) before the upload.',
      '4. PO Qty: whole number only (e.g. 500).',
      '5. Delivery Date: optional. Type it like 15-Mar-2027, or type Delivered. Leave blank if not known.',
      '6. Remarks: optional. It is saved with the date and your name. Do not enter SR#, KPI or Due/Overdue days; the system fills these.', '',
      '#HOW TO UPLOAD',
      '1. In the "Styles" sheet, select from cell A1 to the last filled cell (header row + all style rows) and press Ctrl+C.',
      '2. In the tracker, on the Styles tab, click "Bulk import".',
      '3. Click in the big box and press Ctrl+V, then click "Check rows". (Or save the Styles sheet as CSV and choose the file.)',
      '4. Rows with errors are shown in red with the reason. Fix them here, copy again and check again.',
      '5. When every row is ready, write the reason and send. A Head\'s batch goes to the Admin; the Admin\'s is added at once.',
      '6. After approval the styles appear on the Styles tab with new SR# numbers.', '',
      '#RULES THE SYSTEM CHECKS',
      '• The style code must not already exist (or be waiting in another batch) and must not repeat in the file.',
      '• Merchandiser must be a user of your own team.',
      '• Project Number must be a project of the merchandiser\'s team.',
      '• Factory must be in the approved factory list. For a new factory, ask the Admin to add it first.',
      '• Process flow status cannot be Cancel.',
      '• Maximum 500 rows per batch. Split bigger files.']);
    saveBlob(buildXlsx([main, ins, L.sheet]), scf + '_Bulk_Import_Template.xlsx');
    toast('Template downloaded: ' + scf + '_Bulk_Import_Template.xlsx');
  }
  function payTemplateMerchs() {
    var d = S.pay || {}, me = S.boot.user, teams = S.boot.merchTeams || {};
    var fromRows = (d.rows || []).map(function (r) { return r.merch; });
    if (isAdmin() || d.scope === 'All') return uniq(Object.keys(teams).concat(fromRows)).sort();
    if (d.scope === 'Team') return uniq(Object.keys(teams).filter(function (n) { return teams[n] === me.team; }).concat(fromRows)).sort();
    return uniq([me.name].concat(me.alsoHandles || [])).sort();
  }
  function downloadPayTemplate() {
    var rowsN = 301, d = S.pay || { rows: [] };
    var L = listsSheet([['Merchandisers', payTemplateMerchs()], ['Suppliers (known)', uniq(d.rows.map(function (r) { return r.supplier; })).sort()],
      ['Banks (known)', uniq(d.rows.map(function (r) { return r.bank; })).sort()]]);
    var main = { name: 'Payments', header: ['Month *', 'Merchandiser Name *', 'Invoice Date *', 'Invoice # *', 'Supplier Name *', 'Amount *', 'Cheque #', 'Cheque Date', 'Bank Name', 'Cheque Received Date', 'Debit Amount', 'Reason for Debit Note', 'Remarks'],
      rows: [], noFilter: true, widths: [12, 22, 14, 14, 26, 16, 14, 14, 14, 16, 14, 30, 30],
      colFmt: ['pmonth', 'text', 'pdate', 'text', 'text', 'money', 'text', 'pdate', 'text', 'pdate', 'money', 'text', 'text'],
      validations: [
        { type: 'list', sqref: 'B2:B' + rowsN, formula: L.refs[0], error: 'Choose the merchandiser from the list, exactly as in the tracker.' },
        { type: 'list', sqref: 'E2:E' + rowsN, formula: L.refs[1], strict: false, error: 'This supplier is not in the list yet. Press Yes if it is a new supplier.' },
        { type: 'list', sqref: 'I2:I' + rowsN, formula: L.refs[2], strict: false, error: 'This bank is not in the list yet. Press Yes if it is correct.' },
        { type: 'date', op: 'greaterThan', sqref: 'A2:A' + rowsN + ' C2:C' + rowsN + ' H2:H' + rowsN + ' J2:J' + rowsN, formula: '45292', error: 'Write dates like 12-Dec-26 and the month like Dec-26.' },
        { type: 'decimal', op: 'greaterThanOrEqual', sqref: 'F2:F' + rowsN + ' K2:K' + rowsN, formula: '0', error: 'Amounts must be numbers of 0 or more.' }] };
    var ins = instrSheet(['Style Tracker — Payments uploader template', '',
      'Lists in this file are as of ' + new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + '. Download a fresh template from the app if names change.', '',
      '#How to upload',
      '1. Fill one row per payment on the "Payments" sheet. Columns marked * are required.',
      '2. Select the header row and all your rows, copy (Ctrl+C).',
      '3. In the tracker: Payments tab → Bulk upload → paste (Ctrl+V) → Check rows.',
      '4. Rows with a problem are shown in red with the reason. Fix them here, copy again and check again.',
      '5. When every row is ready, press Upload. Each merchandiser is told to add the product and SKUs of their payments; QC sees a payment after that.', '',
      '#Rules',
      'Product and SKUs are not in this template: the merchandiser named in each row adds them in the tracker.',
      'Dates: write them like 12-Dec-26. A date such as 9/5/2026 is refused because it could be 9 May or 5 Sep.',
      'Month: the payment month, e.g. Dec-26.',
      'Merchandiser Name: exactly as in the tracker (pick from the list).',
      'Invoice #: several invoices in one payment can be written as 076 / 077 / 117.',
      'Partial payment: if an invoice of the same supplier is already entered, the row is accepted but goes to the Admin for approval first. The merchandiser and QC see it after approval.',
      'Exact repeat: same supplier, invoice, amount and cheque as an existing payment is refused.',
      'Cheque: one cheque can cover several rows only for the same supplier, cheque date, bank and month.',
      'Debit Amount and Reason: optional, the merchandiser-side debit (the merchandiser can also enter it; QC gives no debit).',
      'Cheque Received Date: optional, the day the cheque was received. Changing it later needs Admin approval.',
      'Suppliers and banks in the lists are suggestions; a new name can be typed.']);
    saveBlob(buildXlsx([main, ins, L.sheet]), 'Payments_Upload_Template.xlsx');
    toast('Template downloaded: Payments_Upload_Template.xlsx');
  }
  $('btnDownload').addEventListener('click', function () {
    var b = $('btnDownload'); b.disabled = true; var label = b.textContent; b.textContent = 'Preparing…';
    api('exportData', S.token, S.boot.season.code).then(function (res) {
      var blob = buildXlsx(res.sheets);
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = res.fileName;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
      toast('Downloaded ' + (res.payments ? fmtN(res.payments) + ' payments, ' : '') + fmtN(res.count) + ' styles: ' + res.fileName);
    }).catch(function (e) { toast(e.message, true); })
      .then(function () { b.disabled = false; b.textContent = label; });
  });

  // ---------- payments ----------
  var PF = { month: 'Month', merch: 'Merchandiser Name', product: 'Product Name / Description', skus: 'SKU / Item Code',
    invDate: 'Invoice Date', invNo: 'Invoice #', supplier: 'Supplier Name', amount: 'Amount', chequeNo: 'Cheque #',
    chequeDate: 'Cheque Date', bank: 'Bank Name', chequeRecv: 'Cheque Received Date', mDebit: 'Debit Amount', mDebitReason: 'Reason for Debit Note',
    qDebit: 'Debit Amount', qDebitReason: 'Reason for Debit Note', dnNo: 'DN No', remarks: 'Remarks' };
  S.pay = null; S.pf = { q: '', month: '', merch: '', status: '' }; S.psort = { key: '', dir: 1 };
  function money(v) { var n = Number(v); return v === '' || v == null || !isFinite(n) ? '' : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  // Payments show dates as 12-Dec-26 and the month as Dec-26
  function monthLabel(m) { if (!/^\d{4}-\d{2}/.test(m || '')) return m || ''; var M = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; return M[+m.slice(5, 7) - 1] + '-' + m.slice(2, 4); }
  function payDate(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); if (!m) return s || ''; var M = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; return m[3] + '-' + M[+m[2] - 1] + '-' + m[1].slice(2); }

  function loadPayments() {
    var cached = cacheGet('pay');
    if (cached) { try { showPayments(cached, true); } catch (e) { cached = null; } }
    if (!cached) { clear($('payBody')); $('payBody').appendChild(el('tr', null, [el('td', { cls: 'loading', colspan: '14', text: 'Loading…' })])); }
    return api('getPayments', S.token).then(function (d) {
      cachePut('pay', d);
      showPayments(d, false);
    }).catch(function (e) { updatingNote('payAsof', false); if (!cached) clear($('payBody')); toast(e.message, true); });
  }
  function showPayments(d, fromCache) {
    {
      S.pay = d;
      $('btnPayNew').classList.toggle('hidden', !d.canCreate);
      $('btnPayBulk').classList.toggle('hidden', !d.canBulk);
      $('payAsof').textContent = (fromCache ? 'Showing your last data · updating… ' : '') + (d.side === 'qc' ? 'QC view · Cheque details are not shown' : (d.access === 'View' ? 'View only' : ''));
      updatingNote('payAsof', fromCache);
      var months = uniq(d.rows.map(function (r) { return r.month; })).sort().reverse();
      fillSelectLab($('pmonth'), 'All months', months, monthLabel);
      fillSelect($('pmerch'), 'All merchandisers', uniq(d.rows.map(function (r) { return r.merch; })).sort());
      $('pmerchWrap').classList.toggle('hidden', d.scope === 'Own' && d.side !== 'admin');
      fillSelect($('pstatus'), 'All statuses', d.side === 'qc' ? ['Pending QC', 'Pending DN', 'Complete'] : d.side === 'merch' ? ['Pending Merchandiser', 'Pending QC', 'Pending DN', 'Complete'] : ['Pending Approval', 'Pending Merchandiser', 'Pending QC', 'Pending DN', 'Complete']);
      renderPayments();
      if (!fromCache && S.openPay) { var want = S.openPay; S.openPay = null; var pr = d.rows.find(function (x) { return x.id === want; });
        if (pr) paymentForm(pr); else toast('Payment ' + want + ' is not in your view any more.', true); }
    }
  }
  function fillSelectLab(sel, allLabel, values, lab) {
    var cur = sel.value; clear(sel);
    sel.appendChild(el('option', { value: '', text: allLabel }));
    values.forEach(function (v) { sel.appendChild(el('option', { value: v, text: lab(v) })); });
    sel.value = values.indexOf(cur) >= 0 ? cur : '';
  }
  ['pq', 'pmonth', 'pmerch', 'pstatus'].forEach(function (id) {
    $(id).addEventListener(id === 'pq' ? 'input' : 'change', function () {
      S.pf = { q: $('pq').value.trim().toLowerCase(), month: $('pmonth').value, merch: $('pmerch').value, status: $('pstatus').value };
      renderPayments();
    });
  });
  $('btnPayClear').addEventListener('click', function () {
    ['pq', 'pmonth', 'pmerch', 'pstatus'].forEach(function (id) { $(id).value = ''; });
    S.pf = { q: '', month: '', merch: '', status: '' }; renderPayments();
  });
  $('btnPayNew').addEventListener('click', function () { paymentForm(null); });
  $('btnPayBulk').addEventListener('click', payBulkDialog);
  // Download Excel: the payments this user can see (QC gets no cheque details)
  // Download Excel: first choose the current month or a month range
  $('btnPayXls').addEventListener('click', function () {
    var now = new Date(), cur = now.getFullYear() + '-' + ('0' + (now.getMonth() + 1)).slice(-2);
    var months = uniq(((S.pay && S.pay.rows) || []).map(function (r) { return r.month; }).filter(Boolean).concat([cur])).sort().reverse();
    function sel(v) { var x = el('select'); months.forEach(function (m) { var o = el('option', { value: m, text: monthLabel(m) }); if (m === v) o.selected = true; x.appendChild(o); }); return x; }
    var fromS = sel(months[Math.min(1, months.length - 1)]), toS = sel(months[0]);   // default range: the last two months
    var rCur = el('input', { type: 'radio', name: 'xm', checked: true }), rRange = el('input', { type: 'radio', name: 'xm' });
    var rangeBox = el('div', { cls: 'xrange' }, [el('label', null, ['From ', fromS]), el('label', null, ['To ', toS])]);
    function sync() { fromS.disabled = toS.disabled = !rRange.checked; rangeBox.style.opacity = rRange.checked ? 1 : 0.5; }
    [rCur, rRange].forEach(function (r) { r.addEventListener('change', sync); });
    [fromS, toS].forEach(function (x) { x.addEventListener('focus', function () { rRange.checked = true; sync(); }); });
    sync();
    var err = el('div', { cls: 'error' }), go = el('button', { cls: 'btn', type: 'button', text: 'Download' });
    openModal(el('div', null, [el('h2', { text: 'Download Excel' }), el('div', { cls: 'sub', text: 'Which months do you want in the file?' }),
      el('label', { cls: 'xopt' }, [rCur, ' Current month (' + monthLabel(cur) + ')']),
      el('label', { cls: 'xopt' }, [rRange, ' Month range']), rangeBox, err,
      el('div', { cls: 'actions' }, [el('button', { cls: 'btn secondary', type: 'button', text: 'Cancel', onclick: closeModal }), go])]), true);
    go.addEventListener('click', function () {
      var opt = rCur.checked ? { from: cur, to: cur } : { from: fromS.value, to: toS.value };
      if (opt.from > opt.to) { err.textContent = '"From" must be the same as or before "To".'; return; }
      go.disabled = true; go.textContent = 'Preparing…'; err.textContent = '';
      api('exportPayments', S.token, opt).then(function (res) {
        saveBlob(buildXlsx(res.sheets), res.fileName); closeModal();
        toast('Downloaded ' + fmtN(res.count) + ' payments: ' + res.fileName);
      }).catch(function (e) { err.textContent = e.message; go.disabled = false; go.textContent = 'Download'; });
    });
  });

  function payFiltered(skip) {   // skip: a filter to leave out (the status tiles use it for 'status')
    var f = Object.assign({}, S.pf); if (skip) f[skip] = '';
    return S.pay.rows.filter(function (r) {
      if (f.month && r.month !== f.month) return false;
      if (f.merch && r.merch !== f.merch) return false;
      if (f.status && r.status !== f.status) return false;
      if (f.q) {
        var hay = [r.supplier, r.invNo, r.skus, r.chequeNo, r.product, r.id, r.dnNo].join(' ').toLowerCase();
        if (hay.indexOf(f.q) < 0) return false;
      }
      return true;
    });
  }
  function payCols() {
    var c = [['month', 'Month'], ['merch', 'Merchandiser'], ['supplier', 'Supplier'], ['invNo', 'Invoice #'],
      ['invDate', 'Invoice Date'], ['amount', 'Amount', 'num']];
    if (S.pay.side !== 'qc') c.push(['chequeNo', 'Cheque #'], ['chequeDate', 'Cheque Date'], ['chequeRecv', 'Cheque Received']);
    c.push(['qc', 'QC'], ['totalDebit', 'Debit', 'num'], ['dnNo', 'DN No'], ['status', 'Status'], ['remarks', 'Remarks'], ['scan', 'Invoice Scan', 'scancol']);   // Supabase: Invoice Scan column
    return c;
  }
  // numbers: small to large (▲) or large to small (▼); words: A to Z (▲) or Z to A (▼); blanks always last
  function paySorted(rows) {
    var k = S.psort.key, d = S.psort.dir;
    if (!k) return rows.slice().sort(function (a, b) { return b.id.localeCompare(a.id); });   // newest first
    var val = function (r) {
      if (k === 'qc') return r.lines.length ? r.lines.filter(function (l) { return l.result; }).length / r.lines.length : '';
      if (k === 'scan') return r.files && r.files.length ? 'Download' : 'Pending scan';
      if (k === 'amount' || k === 'totalDebit') { var n = Number(r[k]); return r[k] === '' || r[k] == null || (k === 'totalDebit' && !n) ? '' : n; }
      return r[k] == null ? '' : String(r[k]).trim();
    };
    return rows.slice().sort(function (a, b) {
      var x = val(a), y = val(b);
      if (x === '' && y === '') return b.id.localeCompare(a.id);
      if (x === '') return 1; if (y === '') return -1;
      var c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' });
      return c * d || b.id.localeCompare(a.id);
    });
  }
  function renderPayments() {
    var rows = payFiltered(), all = S.pay.rows;
    renderPayCharts();
    var sum = function (a, k) { return a.reduce(function (s, r) { return s + (Number(r[k]) || 0); }, 0); };
    var t = $('payTiles'); clear(t);
    var tile = function (label, v, sub, cls, onclick) {
      var vEl = el('div', { cls: 'v', text: v });
      t.appendChild(el('div', { cls: 'tile ' + (cls || ''), onclick: onclick }, [el('div', { cls: 'k', text: label }), vEl, el('div', { cls: 's', text: sub || '' })]));
      countUp(vEl, 'p:' + label);
    };
    // amount tiles follow every filter; status tiles follow every filter except Status, so you can switch status (the chosen one is marked)
    var base = payFiltered('status');
    var st = function (s) { return base.filter(function (r) { return r.status === s; }); };
    var setSt = function (s) { $('pstatus').value = S.pf.status === s ? '' : s; S.pf.status = $('pstatus').value; renderPayments(); };
    var sel = function (s) { return S.pf.status === s ? ' sel' : ''; };
    var f = S.pf;
    var on = [f.q ? 'search "' + f.q + '"' : '', f.month ? monthLabel(f.month) : '', f.merch, f.status].filter(Boolean);
    $('payAsofFilter').textContent = on.length ? 'Figures for: ' + on.join(' · ') : '';
    var totAmt = sum(rows, 'amount'), totDeb = sum(rows, 'totalDebit');
    tile('Total amount', money(totAmt).replace(/\.\d+$/, ''), 'PKR');
    tile('Total debit', money(totDeb).replace(/\.\d+$/, ''), 'PKR', 'bad');
    tile('Net amount', money(totAmt - totDeb).replace(/\.\d+$/, ''), 'PKR · amount less debit');
    tile('Entries', fmtN(rows.length), on.length ? 'matching the filters' : 'in your view');
    if (S.pay.side !== 'qc') tile('Pending merchandiser', fmtN(st('Pending Merchandiser').length), 'product and SKUs to add', 'warn' + sel('Pending Merchandiser'), function () { setSt('Pending Merchandiser'); });
    tile('Pending QC', fmtN(st('Pending QC').length), money(sum(st('Pending QC'), 'amount')).replace(/\.\d+$/, '') + ' PKR', 'warn' + sel('Pending QC'), function () { setSt('Pending QC'); });
    tile('Pending DN', fmtN(st('Pending DN').length), money(sum(st('Pending DN'), 'totalDebit')).replace(/\.\d+$/, '') + ' PKR debit', sel('Pending DN'), function () { setSt('Pending DN'); });
    tile('Complete', fmtN(st('Complete').length), '', 'ok' + sel('Complete'), function () { setSt('Complete'); });
    if (st('Pending Approval').length || S.pf.status === 'Pending Approval') tile('Pending approval', fmtN(st('Pending Approval').length), 'partial payments', 'warn' + sel('Pending Approval'), function () { setSt('Pending Approval'); });
    $('payCount').textContent = 'Showing ' + fmtN(rows.length) + ' of ' + fmtN(all.length) + ' entries · ' + money(sum(rows, 'amount')) + ' PKR';
    var cols = payCols();
    var hr = $('payHead'); clear(hr);
    cols.forEach(function (c) {
      var on = S.psort.key === c[0];
      hr.appendChild(el('th', { cls: c[2] || null, title: 'Click to sort', onclick: function () {
        S.psort = { key: c[0], dir: on ? -S.psort.dir : 1 }; renderPayments(); } }, [c[1], sortArrow(on, S.psort.dir)]));
    });
    var tb = $('payBody'); clear(tb);
    var frag = document.createDocumentFragment();
    paySorted(rows).forEach(function (r) {
      var tr = el('tr', { onclick: function () { paymentForm(r); } });
      cols.forEach(function (c) {
        var k = c[0], v = r[k], td;
        if (k === 'qc') { var done = r.lines.filter(function (l) { return l.result; }).length, fail = r.lines.filter(function (l) { return l.result === 'Fail'; }).length;
          td = el('td', { text: done + '/' + r.lines.length + (fail ? ' · ' + fail + ' fail' : '') }); }
        else if (k === 'status') td = el('td', null, [el('span', { cls: 'pill ' + v.replace(/\s/g, ''), text: v }),
          r.pending && v !== 'Pending Approval' ? el('span', { cls: 'flag', title: 'A change is waiting for Admin approval', text: ' ⏳' }) : null]);
        else if (k === 'amount' || k === 'totalDebit') td = el('td', { cls: 'num', text: k === 'totalDebit' && !Number(v) ? '' : money(v) });
        else if (k === 'month') td = el('td', { text: monthLabel(v) });
        else if (k === 'invDate' || k === 'chequeDate' || k === 'chequeRecv') td = el('td', { text: payDate(v) });
        else if (k === 'id') td = el('td', null, [v, r.pending ? el('span', { cls: 'flag', title: 'Waiting for Admin approval', text: ' ⏳' }) : null]);
        else if (k === 'invNo') td = el('td', null, [v || '', r.partialWith && r.partialWith.length ? el('span', { cls: 'ptag', title: 'Partial payment: this invoice is also in ' + r.partialWith.join(', '), text: 'Partial' }) : null]);
        else if (k === 'remarks') td = el('td', { cls: 'rmk', title: v || null, text: (v || '').split('\n')[0] });
        else if (k === 'scan') td = el('td', { cls: 'scancell scancol' }, r.files && r.files.length ? r.files.map(function (f, i) {
          return el('a', { href: f.url, target: '_blank', rel: 'noopener', cls: 'scanlink', title: f.name + ' (opens in Google Drive)', text: 'Download' + (r.files.length > 1 ? ' ' + (i + 1) : ''),
            onclick: function (e) { e.stopPropagation(); } });
        }) : [el('span', { cls: 'scanpend', text: 'Pending scan' })]);
        else td = el('td', { text: v == null ? '' : String(v) });
        tr.appendChild(td);
      });
      frag.appendChild(tr);
    });
    if (!rows.length) frag.appendChild(el('tr', null, [el('td', { cls: 'loading', colspan: String(cols.length), text: 'No payments match these filters.' })]));
    tb.appendChild(frag);
  }

  function paymentForm(r) {
    // Three steps: Entry fills the payment details -> the merchandiser adds product and SKUs -> QC inspects.
    // d.editable (from the server) lists the fields this user may fill; Remarks are added as dated lines.
    var d = S.pay, side = d.side, edit = d.access === 'Edit', add = !r, admin = side === 'admin';
    r = r || { id: '', month: new Date().toISOString().slice(0, 7), merch: '', product: '', skus: '',
      invDate: '', invNo: '', supplier: '', amount: '', chequeNo: '', chequeDate: '', bank: '', chequeRecv: '', mDebit: '', mDebitReason: '',
      qDebit: '', qDebitReason: '', dnNo: '', remarks: '', lines: [], status: 'Pending Merchandiser', totalDebit: 0 };
    var held = !add && r.approval === 'Pending';
    if (held && !admin) edit = false;
    var editable = d.editable || [];
    var ed = function (k) { return edit && editable.indexOf(k) >= 0 && !(add && (k === 'product' || k === 'skus') && !admin); };
    var canQc = edit && (side === 'qc' || admin);
    var inp = {};
    function mk(k, type, list) {
      var i;
      if (type === 'textarea') { i = el('textarea'); }
      else if (type === 'select') { i = selectOf(list, r[k]); }
      else { i = el('input', { type: type || 'text', list: list ? 'pdl-' + k : null }); }
      if (type !== 'select') i.value = r[k] == null ? '' : r[k];
      if (k === 'month') i.value = (r.month || '').slice(0, 7);
      i.disabled = !ed(k);
      inp[k] = i;
      return list && type !== 'select' ? el('div', null, [i, el('datalist', { id: 'pdl-' + k }, list.map(function (x) { return el('option', { value: x }); }))]) : i;
    }
    var REQ = ['month', 'merch', 'supplier', 'invNo', 'invDate', 'amount'];
    var tagOf = function (k) { return !add && !admin && ed(k) && String(r[k] == null ? '' : r[k]) !== '' ? 'change needs Admin approval' : null; };
    var lab = function (k) { return PF[k] + (add && REQ.indexOf(k) >= 0 ? ' *' : ''); };
    // ---- step 1: payment details (Entry)
    var eFields = [['month', 'month'], ['merch', 'select', d.options.merch], ['supplier', 'text', d.options.supplier], ['invNo', 'text'], ['invDate', 'date'], ['amount', 'text']];
    if (side !== 'qc') eFields.push(['chequeNo', 'text'], ['chequeDate', 'date'], ['bank', 'text', d.options.bank], ['chequeRecv', 'date']);
    var secE = el('div', { cls: 'psec' }, [
      el('h3', null, [el('span', { cls: 'dot y' }), '1 · Payment details']),
      el('div', { cls: 'who2', text: 'Filled by the Payments entry user.' + (side === 'entry' && !add ? ' A blank field can be filled now; changing a filled value goes to the Admin for approval.' : '') }),
      el('div', { cls: 'grid2' }, eFields.map(function (f) { return field(lab(f[0]), mk(f[0], f[1], f[2]), tagOf(f[0])); }))
    ]);
    // ---- Supabase: invoice scans, kept in Google Drive; the app shows the Drive link
    var files = (r.files || []).slice();
    var fileList = el('div', { cls: 'invlist' });
    var fileErr = el('div', { cls: 'error' });
    function drawFiles() {
      clear(fileList);
      if (!files.length) { fileList.appendChild(el('div', { cls: 'who2', text: 'No invoice scan yet.' })); return; }
      files.forEach(function (f) {
        fileList.appendChild(el('div', { cls: 'invrow' }, [
          el('a', { href: f.url, target: '_blank', rel: 'noopener', cls: 'invname', title: 'Opens in Google Drive', text: '📄 ' + f.name }),
          el('span', { cls: 'who2', text: (f.size ? Math.max(1, Math.round(f.size / 1024)) + ' KB · ' : '') + (f.by ? f.by + ' · ' : '') + f.at }),
          el('a', { href: f.url, target: '_blank', rel: 'noopener', cls: 'btn secondary small', text: 'Open / Download' }),
          admin || (f.mine && r.canUpload) ? el('button', { cls: 'btn secondary small', type: 'button', text: 'Remove', onclick: function (ev) {
            var b = ev.currentTarget; if (!window.confirm('Remove "' + f.name + '" from this payment? The file stays in Google Drive.')) return;
            b.disabled = true; fileErr.textContent = '';
            api('removeInvoice', S.token, f.id).then(function () { files = files.filter(function (x) { return x.id !== f.id; }); drawFiles(); toast('Invoice scan removed.'); loadPayments(); })
              .catch(function (e) { fileErr.textContent = e.message; b.disabled = false; });
          } }) : null
        ]));
      });
    }
    drawFiles();
    var filePick = el('input', { type: 'file', accept: 'application/pdf,image/*', style: 'display:none' });
    var upBtn = el('button', { cls: 'btn small', type: 'button', text: 'Upload invoice', onclick: function () { filePick.click(); } });
    filePick.addEventListener('change', function () {
      var f = filePick.files[0]; if (!f) return;
      fileErr.textContent = ''; upBtn.disabled = true; upBtn.textContent = 'Uploading…';
      api('uploadInvoice', S.token, r.id, f).then(function (res) {
        files.push(res.file); drawFiles(); toast('Invoice scan saved in Google Drive.'); loadPayments();
      }).catch(function (e) { fileErr.textContent = e.message; })
        .then(function () { upBtn.disabled = false; upBtn.textContent = 'Upload invoice'; filePick.value = ''; });
    });
    var secF = add ? null : el('div', { cls: 'psec' }, [
      el('h3', null, [el('span', { cls: 'dot n' }), 'Invoice scans']),
      el('div', { cls: 'who2', text: 'Saved in Google Drive. Open / Download opens the file in Drive. ' + (r.canUpload ? 'PDF or picture, up to 10 MB.' : 'The merchandiser of this payment uploads the scans.') }),
      fileList, fileErr,
      r.canUpload ? el('div', { cls: 'selbar' }, [upBtn, filePick]) : null
    ]);
    // ---- step 2: product and SKUs (Merchandiser)
    var skuBox = mk('skus', 'textarea'); inp.skus.style.minHeight = '80px';
    inp.skus.placeholder = 'One SKU per line, or separated by commas. Write every SKU in full, e.g. MN-CS-SS26-166A, MN-CS-SS26-166B';
    var secM = add && !admin ? null : el('div', { cls: 'psec' }, [
      el('h3', null, [el('span', { cls: 'dot m' }), '2 · Product and SKUs']),
      el('div', { cls: 'who2', text: 'Filled by the merchandiser (' + (r.merch || 'chosen above') + '). Save the product and SKUs together; QC sees the payment after that.' }),
      field(PF.product, mk('product', 'text', d.options.product), tagOf('product')),
      field(PF.skus, skuBox, tagOf('skus'))
    ]);
    // ---- step 3: QC lines
    var qcRows = r.lines.map(function (l) {
      var di = el('input', { type: 'date', disabled: !canQc }); di.value = l.date || '';
      var ri = selectOf(['Pass', 'Fail'], l.result, { disabled: !canQc });
      var mi = el('input', { type: 'text', disabled: !canQc, placeholder: 'QC remark' }); mi.value = l.remark || '';
      return { l: l, d: di, r: ri, m: mi };
    });
    var qcTable = el('div', { cls: 'tablewrap', style: 'max-height:260px' }, [el('table', { cls: 'qct' }, [
      el('thead', null, [el('tr', null, ['#', 'SKU / Item Code', 'QC Inspection Date', 'QC Result', 'QC Remark', 'Updated by'].map(function (h) { return el('th', { text: h }); }))]),
      el('tbody', null, qcRows.map(function (q) {
        return el('tr', null, [el('td', { text: String(q.l.line) }), el('td', { cls: 'sku', text: q.l.sku }), el('td', null, [q.d]), el('td', null, [q.r]),
          el('td', { style: 'min-width:260px' }, [q.m]), el('td', { text: q.l.updBy || '' })]);
      }))])]);
    var fillBtn = canQc && qcRows.length > 1 ? el('button', { cls: 'btn secondary small', type: 'button', text: 'Copy line 1 to blank lines', onclick: function () {
      var f = qcRows[0]; qcRows.slice(1).forEach(function (q) { if (!q.d.value) q.d.value = f.d.value; if (!q.r.value) q.r.value = f.r.value; });
    } }) : null;
    var secO = add ? null : el('div', { cls: 'psec' }, [
      el('h3', null, [el('span', { cls: 'dot o' }), '3 · QC inspection (one line per SKU)']),
      el('div', { cls: 'who2', text: 'Filled by QC.' }),
      qcRows.length ? qcTable : el('div', { cls: 'who2', text: 'Waiting for the merchandiser to add the SKUs.' }),
      fillBtn ? el('div', { cls: 'selbar' }, [fillBtn]) : null,
      r.importNote ? el('div', { cls: 'who2', style: 'margin-top:8px', text: 'Imported QC notes (original file): ' + r.importNote }) : null
    ]);
    // ---- debit note: one debit, by Entry or the merchandiser (QC gives none)
    var mAmt = el('input', { type: 'text', disabled: !ed('mDebit'), placeholder: '0.00' }); mAmt.value = r.mDebit || '';
    var mRsn = el('input', { type: 'text', disabled: !ed('mDebitReason'), placeholder: 'Reason' }); mRsn.value = r.mDebitReason || '';
    // QC no longer gives a debit (Dec-2026): an old QC debit, if any, still counts in the total
    var oldQ = Number(r.qDebit) || 0;
    var totalEl = el('div', { cls: 'dntotal' });
    function updTotal() { var tt = (Number(String(mAmt.value).replace(/,/g, '')) || 0) + oldQ; totalEl.textContent = 'Total debit: ' + money(tt) + ' PKR'; }
    mAmt.addEventListener('input', updTotal); updTotal();
    var secD = el('div', { cls: 'psec' }, [
      el('h3', null, [el('span', { cls: 'dot n' }), 'Debit note']),
      el('div', { cls: 'who2', text: 'The debit is entered by the Payments entry user or the merchandiser. QC does not give a debit. The total is used for the DN.' }),
      el('table', { cls: 'dbt' }, [el('tbody', null, [
        el('tr', null, [el('td', { cls: 'lbl', text: 'Merchandiser' }), el('td', { style: 'width:170px' }, [mAmt]), el('td', null, [mRsn]), el('td', { cls: 'by', text: r.mDebitBy ? 'by ' + r.mDebitBy : '' })]),
        oldQ ? el('tr', null, [el('td', { cls: 'lbl', text: 'QC (old)' }), el('td', { text: money(oldQ) }), el('td', { text: r.qDebitReason || '' }), el('td', { cls: 'by', text: r.qDebitBy ? 'by ' + r.qDebitBy : '' })]) : null
      ])]), totalEl,
      !admin && !add && ed('mDebit') && String(r.mDebit || '') !== '' ? el('div', { cls: 'who2', text: 'Changing a filled debit amount or reason goes to the Admin for approval.' }) : null
    ]);
    // ---- remarks: dated lines with the writer's name; only the Admin changes earlier lines
    var remLines = String(r.remarks || '').split('\n').filter(function (x) { return x.trim(); });
    var remHist = admin && !add ? el('textarea', { style: 'min-height:80px' }) : el('div', { cls: 'rhist' }, remLines.length ? remLines.map(function (l) { return el('div', { text: l }); })
      : [el('div', { cls: 'none', text: 'No remarks yet.' })]);
    if (admin && !add) remHist.value = remLines.join('\n');
    var newRem = el('input', { type: 'text', maxlength: '500', disabled: !edit, placeholder: edit ? 'Type a new remark (saved with today\'s date and your name)' : '' });
    var secR = el('div', { cls: 'psec' }, [el('h3', null, [el('span', { cls: 'dot n' }), 'Remarks']),
      add ? null : el('label', { text: admin ? 'Remarks history (Admin can edit)' : 'Remarks history (cannot be changed)' }), add ? null : remHist,
      el('label', { text: add ? 'Remark' : 'Add a new remark' }), newRem]);
    // ---- DN (grey)
    var dnIn = el('input', { type: 'text' }); dnIn.value = r.dnNo || r.dnSuggest || '';
    var dnBtn = el('button', { cls: 'btn ok small', type: 'button', text: 'Approve DN' });
    var secG = add ? null : el('div', { cls: 'psec' }, [
      el('h3', null, [el('span', { cls: 'dot g' }), 'DN No']),
      !(r.totalDebit > 0) ? el('div', { cls: 'who2', text: 'No debit on this payment, so no DN is needed.' }) :
        admin ? el('div', null, [
          el('div', { cls: 'who2', text: (r.dnStatus === 'Approved' ? 'Approved: ' + r.dnNo : 'Suggested by the system: ' + (r.dnSuggest || '—')) + '. You can change it before approving.' }),
          el('div', { cls: 'selbar' }, [dnIn, dnBtn])])
        : el('div', { cls: 'ro', text: r.dnStatus === 'Approved' ? r.dnNo + ' (approved)' : 'Waiting for Admin approval' + (r.dnSuggest ? ' · suggested ' + r.dnSuggest : '') })
    ]);
    // ---- reason (a change of a filled value goes to the Admin)
    var reason = el('textarea', { placeholder: 'Needed when a change goes to the Admin for approval' });
    var reasonWrap = !add && (side === 'merch' || side === 'entry') && edit ? field('Reason for change', reason) : null;
    var errBox = el('div', { cls: 'error' });
    var saveBtn = el('button', { cls: 'btn', type: 'button', text: add ? 'Save payment' : 'Save' });
    var hist = add ? null : el('div', { cls: 'history' }, [el('h3', { text: 'History' }), el('div', { cls: 'm', text: 'Loading…' })]);
    var head = el('div', null, [
      el('h2', { text: add ? 'New payment' : r.id + ' · ' + (r.supplier || '') }),
      add ? el('div', { cls: 'sub', text: 'Fields marked * are required. The merchandiser you choose adds the product and SKUs next; QC sees the payment after that.' }) :
        el('div', { cls: 'kv' }, [
          el('span', null, [el('span', { cls: 'pill ' + r.status.replace(/\s/g, ''), text: r.status })]),
          el('span', null, ['Month ', el('b', { text: monthLabel(r.month) })]),
          el('span', null, ['Merchandiser ', el('b', { text: r.merch })]),
          el('span', null, ['Amount ', el('b', { text: money(r.amount) })]),
          el('span', null, ['Last updated ', el('b', { text: r.updOn ? payDate(r.updOn) + String(r.updOn).slice(10, 16) + ' by ' + r.updBy : '—' /* Supabase: version is a number; updOn is the time */ })])
        ]),
      held ? el('div', { cls: 'note warn', text: 'Partial payment waiting for Admin approval. The merchandiser and QC see it after approval. ' +
        (admin ? 'Approve or reject it in the Approvals tab.' : 'It cannot be changed until then; you can withdraw it in the Approvals tab.') }) : null,
      !add && !held && r.status === 'Pending Merchandiser' ? el('div', { cls: 'note info', text: side === 'merch' ? 'Add the product and SKUs below and save. QC then sees this payment.' : 'Waiting for ' + r.merch + ' to add the product and SKUs.' }) : null,
      !add && !held && r.pending ? el('div', { cls: 'note info', text: 'A change on this payment is waiting for Admin approval.' }) : null,
      !add && r.partialWith && r.partialWith.length ? el('div', { cls: 'note info', text: 'Partial payment: this invoice is also in ' + r.partialWith.join(', ') + '.' }) : null,
      !edit && !held ? el('div', { cls: 'note info', text: 'You have view-only access to Payments.' }) : null
    ]);
    openModal(el('div', null, [head, secE, secF, secM, secO, secD, secR, secG, reasonWrap, errBox,
      el('div', { cls: 'actions' }, [
        admin && !add ? el('button', { cls: 'btn danger left', type: 'button', text: 'Delete payment', onclick: function () { deletePaymentDialog(r); } }) : null,
        el('button', { cls: 'btn secondary', type: 'button', text: 'Close', onclick: closeModal }),
        edit ? saveBtn : null]),
      add ? null : commentsBox('payment', r.id), hist]), 'wide');

    function val(k) { var i = inp[k]; return i ? String(i.value || '').trim() : ''; }
    function detailChanges() {
      var out = {};
      Object.keys(inp).forEach(function (k) {
        if (!ed(k)) return;
        var nv = val(k), ov = k === 'month' ? (r.month || '').slice(0, 7) : String(r[k] == null ? '' : r[k]).trim();
        if (k === 'amount') { nv = nv.replace(/,/g, ''); if (nv !== '' && Number(nv) === Number(ov)) nv = ov; }
        if (k === 'skus') { nv = nv.split(/\n|,/).map(function (x) { return x.trim(); }).filter(Boolean).join('\n'); }
        if (add ? nv !== '' : nv !== ov) out[k] = nv;
      });
      var ma = String(mAmt.value).replace(/,/g, '').trim();
      if (ed('mDebit') && (add ? ma !== '' : (ma !== String(r.mDebit || '') && !(ma !== '' && Number(ma) === Number(r.mDebit))))) out.mDebit = ma;
      if (ed('mDebitReason') && mRsn.value.trim() !== (r.mDebitReason || '')) out.mDebitReason = mRsn.value.trim();
      if (admin && !add) {
        var rv = remHist.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean).join('\n');
        if (rv !== remLines.join('\n')) out.remarks = rv;
      }
      return out;
    }
    function qcPayload() {
      var lines = qcRows.filter(function (q) { return q.d.value !== (q.l.date || '') || q.r.value !== (q.l.result || '') || q.m.value.trim() !== (q.l.remark || ''); })
        .map(function (q) { return { line: q.l.line, date: q.d.value, result: q.r.value, remark: q.m.value.trim() }; });
      var p = { id: r.id, lines: lines };
      if (side === 'qc') {
        if (newRem.value.trim()) p.newRemark = newRem.value.trim();
      }
      return p;
    }
    saveBtn.addEventListener('click', function () {
      errBox.textContent = '';
      var dc = detailChanges(), qp = canQc && !add ? qcPayload() : null;
      var rem = side !== 'qc' ? newRem.value.trim() : '';
      var qcHas = qp && (qp.lines.length || 'newRemark' in qp);
      if (!Object.keys(dc).length && !qcHas && !rem) { errBox.textContent = 'Nothing has changed.'; return; }
      saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
      var msgs = [];
      var chain = Promise.resolve(r.version);
      if (Object.keys(dc).length || rem) chain = chain.then(function (v) {
        var payload = add ? { fields: dc, newRemark: rem, reason: reason.value } : { id: r.id, version: v, fields: dc, newRemark: rem, reason: reason.value };
        return api('savePayment', S.token, payload)
          .then(function (res) {
            if (res.created) msgs.push(res.partial && res.request
              ? 'Payment ' + res.created + ' saved as a partial payment (invoice also in ' + res.partialOf.join(', ') + '). It goes to the Admin for approval first.'
              : 'Payment ' + res.created + ' saved. ' + (dc.skus ? 'QC can see it now.' : (dc.merch || 'The merchandiser') + ' adds the product and SKUs next; QC sees it after that.'));
            if (res.applied && res.applied.length) msgs.push('Saved: ' + res.applied.join(', ') + '.');
            (res.requests || []).forEach(function (q) { msgs.push('Sent to the Admin for approval: ' + q.summary + '.'); });
            return res.version || v;
          });
      });
      if (qcHas) chain = chain.then(function (v) {
        qp.version = v;
        return api('saveQc', S.token, qp).then(function (res) { msgs.push('Saved: ' + res.applied.join(', ') + '.'); return res.version; });
      });
      chain.then(function () { closeModal(); toast(msgs.join(' ')); loadPayments(); })
        .catch(function (e) { errBox.textContent = e.message; saveBtn.disabled = false; saveBtn.textContent = 'Save'; if (msgs.length) loadPayments(); });
    });
    dnBtn.addEventListener('click', function () {
      errBox.textContent = ''; dnBtn.disabled = true;
      api('approveDn', S.token, r.id, r.version, dnIn.value).then(function () { closeModal(); toast('DN ' + dnIn.value + ' approved.'); loadPayments(); })
        .catch(function (e) { errBox.textContent = e.message; dnBtn.disabled = false; });
    });
    if (!add) {
      api('getPaymentHistory', S.token, r.id).then(function (list) {
        var box = hist.lastChild; clear(box); box.className = '';
        if (!list.length) { box.appendChild(el('div', { cls: 'm', text: 'No changes recorded yet.' })); return; }
        list.slice(0, 60).forEach(function (l) {
          var what = l['Field'] ? l['Field'] + ': ' + (l['Old Value'] || '(blank)') + ' → ' + (l['New Value'] || '(blank)') : (l['New Value'] || '');
          box.appendChild(el('div', { cls: 'item' }, [
            el('div', null, [el('b', { text: l['Change Type'] }), ' ', what]),
            el('div', { cls: 'm', text: l['Date'] + ' ' + l['Time'] + ' · ' + l['User Name'] + (l['Reason'] ? ' · Reason: ' + l['Reason'] : '') })
          ]));
        });
      }).catch(function (e) { hist.lastChild.textContent = e.message; });
    }
  }
  function deletePaymentDialog(r) {
    var reason = el('textarea', { placeholder: 'Why is this payment being deleted?' });
    var err = el('div', { cls: 'error' });
    var btn = el('button', { cls: 'btn danger', type: 'button', text: 'Delete' });
    openModal(el('div', null, [
      el('h2', { text: 'Delete ' + r.id + '?' }),
      el('div', { cls: 'sub', text: 'The entry and its QC lines move to the "Deleted Payments" sheet, and the deletion is logged.' }),
      field('Reason *', reason), err,
      el('div', { cls: 'actions' }, [el('button', { cls: 'btn secondary', type: 'button', text: 'Cancel', onclick: function () { paymentForm(r); } }), btn])
    ]), true);
    btn.addEventListener('click', function () {
      btn.disabled = true;
      api('deletePayment', S.token, r.id, reason.value).then(function () { closeModal(); toast(r.id + ' deleted.'); loadPayments(); })
        .catch(function (e) { err.textContent = e.message; btn.disabled = false; });
    });
  }

  // ---------- notifications (bell) ----------
  var NTF = { items: [], unread: 0, timer: null, lastAt: null, busy: false };
  function startNotif() {
    $('btnBell').classList.remove('hidden');
    if (NTF.timer) return;
    pollNotif();
    NTF.timer = setInterval(function () { if (document.visibilityState === 'visible') pollNotif(); }, 60000);
  }
  function stopNotif() {
    clearInterval(NTF.timer); NTF.timer = null; NTF.items = []; NTF.unread = 0; NTF.lastAt = null;
    $('btnBell').classList.add('hidden'); $('notifPanel').classList.add('hidden'); clear($('notifPanel')); setBellCount(0);
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && NTF.timer) pollNotif(); });
  function setBellCount(n) {
    var c = $('bellCount'); c.textContent = n > 99 ? '99+' : String(n); c.classList.toggle('hidden', !n);
    $('btnBell').title = n ? n + ' unread notification' + (n > 1 ? 's' : '') : 'Notifications';
  }
  function pollNotif() {
    if (!S.token || NTF.busy) return;
    NTF.busy = true;
    api('getNotifications', S.token).then(function (r) {
      var newest = r.items.length ? r.items[0].at : 0;
      var fresh = NTF.lastAt === null ? [] : r.items.filter(function (n) { return !n.read && n.at > NTF.lastAt; });
      NTF.lastAt = Math.max(NTF.lastAt || 0, newest);
      NTF.items = r.items; NTF.unread = r.unread; setBellCount(r.unread); setBadge(r.pendingForMe); setMsgBadge(r.msgUnread || 0);
      if (fresh.length) {
        var b = $('btnBell'); b.classList.remove('ring'); void b.offsetWidth; b.classList.add('ring');
        toast(fresh.length === 1 ? fresh[0].title : fresh.length + ' new notifications');
      }
      if (!$('notifPanel').classList.contains('hidden')) renderNotif();
    }).catch(function () { /* the bell must never get in the way */ }).then(function () { NTF.busy = false; });
  }
  function ago(ms) {
    var s = Math.max(0, (Date.now() - ms) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    if (s < 7 * 86400) return Math.floor(s / 86400) + ' d ago';
    return new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  }
  function renderNotif() {
    var p = $('notifPanel'); clear(p);
    var head = el('div', { cls: 'np-head' }, [el('b', { text: 'Notifications' + (NTF.unread ? ' · ' + NTF.unread + ' new' : '') })]);
    if (NTF.unread) head.appendChild(el('button', { type: 'button', text: 'Mark all as read', onclick: function (e) {
      e.stopPropagation();
      NTF.items.forEach(function (n) { n.read = true; }); NTF.unread = 0; setBellCount(0); renderNotif();
      api('markNotificationsRead', S.token, 'all').catch(function () {});
    } }));
    head.appendChild(el('button', { type: 'button', title: 'Close', text: '×', style: 'font-size:18px', onclick: function () { p.classList.add('hidden'); } }));
    p.appendChild(head);
    var list = el('div', { cls: 'np-list' });
    if (!NTF.items.length) list.appendChild(el('div', { cls: 'np-empty', text: 'You are all caught up. New approvals, decisions and updates will show here.' }));
    NTF.items.forEach(function (n) {
      list.appendChild(el('div', { cls: 'np-item' + (n.read ? '' : ' unread'), onclick: function () { openNotif(n); } }, [
        el('div', { cls: 'np-dot' }),
        el('div', null, [el('div', { cls: 'np-type', text: n.type }), el('div', { cls: 'np-title', text: n.title }),
          n.body ? el('div', { cls: 'np-body', text: n.body, title: n.body }) : null, el('div', { cls: 'np-time', text: ago(n.at) })])]));
    });
    p.appendChild(list);
  }
  $('btnBell').addEventListener('click', function (e) {
    e.stopPropagation();
    var p = $('notifPanel');
    if (p.classList.contains('hidden')) { renderNotif(); p.classList.remove('hidden'); pollNotif(); } else p.classList.add('hidden');
  });
  document.addEventListener('click', function (e) {
    var p = $('notifPanel');
    if (!p.classList.contains('hidden') && !p.contains(e.target) && !$('btnBell').contains(e.target)) p.classList.add('hidden');
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') $('notifPanel').classList.add('hidden'); });
  function openTab(name) {
    var b = document.querySelector('#tabs button[data-tab="' + name + '"]');
    if (!b || b.classList.contains('hidden')) { toast('You do not have the ' + name + ' tab.', true); return false; }
    closeModal(); b.click(); return true;
  }
  function openNotif(n) {
    $('notifPanel').classList.add('hidden');
    if (!n.read) { n.read = true; NTF.unread = Math.max(0, NTF.unread - 1); setBellCount(NTF.unread); api('markNotificationsRead', S.token, [n.id]).catch(function () {}); }
    if (n.linkType === 'request') { openTab('approvals'); return; }
    if (n.linkType === 'style') {
      if (!openTab('styles')) return;
      var r = (S.rows || []).find(function (x) { return String(x.sr) === String(n.linkId); });
      if (r) openStyle(r.sr); else refreshRowsQuietly();
      return;
    }
    if (n.linkType === 'payment') { S.openPay = n.linkId; if (!openTab('payments')) S.openPay = null; return; }
    if (n.linkType === 'stylesDue') {
      if (!openTab('styles')) return;
      S.filters = { q: '', team: '', status: '', launch: '', merch: '', origin: '', kpi: '', due7: true };
      ['fq', 'fteam', 'fstatus', 'flaunch', 'fmerch', 'forigin', 'fkpi'].forEach(function (id) { if ($(id)) $(id).value = ''; });
      buildFilters(); renderStyles(); toast('Showing styles due for delivery in the next 7 days. Press Clear filters to see all.');
      return;
    }
    if (n.linkType === 'message') { MSGS.want = n.linkId; openTab('messages'); return; }
    if (n.linkType === 'tab' && n.linkId) openTab(n.linkId);
  }

  // ---------- messages (user ↔ Admin, announcements) ----------
  var MSGS = { key: null, want: null, timer: null, admin: false, people: [] };
  function setMsgBadge(n) { var b = $('msgBadge'); b.textContent = n; b.classList.toggle('hidden', !n); }
  function fmtWhen(ms) {
    var d = new Date(ms), today = new Date().toDateString() === d.toDateString();
    return (today ? '' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ') + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }
  function loadThreads() {
    api('getMessageThreads', S.token).then(function (d) {
      MSGS.admin = d.admin; MSGS.people = d.people;
      var head = $('msgSideHead'); clear(head);
      if (d.admin) {
        var pick = el('select', null, [el('option', { value: '', text: 'New message to…' })].concat(d.people.map(function (p) {
          return el('option', { value: p.username, text: p.name + ' (' + p.role + ')' }); })));
        pick.addEventListener('change', function () { if (pick.value) { openThread(pick.value, (d.people.find(function (p) { return p.username === pick.value; }) || {}).name); pick.value = ''; } });
        head.appendChild(pick);
        head.appendChild(el('div', { cls: 'mth-btns' }, [
          el('button', { cls: 'btn small', type: 'button', text: 'Announcement', onclick: function () { openThread('ALL', 'Announcements'); } }),
          el('button', { cls: 'btn small secondary', type: 'button', text: '+ New group', onclick: function () { groupDialog(null); } })]));
      } else head.appendChild(el('div', { cls: 'mth-sub', text: 'Write to the Admin, or read announcements.' }));
      var list = $('msgList'); clear(list);
      d.threads.forEach(function (t) {
        list.appendChild(el('div', { cls: 'mth' + (MSGS.key === t.key ? ' on' : '') + (t.closed ? ' closed' : ''), onclick: function () { openThread(t.key, t.title); } }, [
          el('div', { cls: 'mth-top' }, [el('div', { cls: 'mth-title', text: t.title }), t.unread ? el('span', { cls: 'badge', text: String(t.unread) }) : null]),
          el('div', { cls: 'mth-sub', text: t.sub }),
          t.last ? el('div', { cls: 'mth-last', text: (t.lastAt ? fmtWhen(t.lastAt) + ' · ' : '') + t.last }) : null]));
      });
      if (!d.threads.length) list.appendChild(el('div', { cls: 'np-empty', text: 'No messages yet.' }));
      var want = MSGS.want || MSGS.key || (!d.admin ? (d.threads[0] && d.threads[0].key) : null);
      MSGS.want = null;
      var hit = want && d.threads.find(function (t) { return t.key === want || (t.alias || []).indexOf(want) >= 0; });   // Supabase: other names of a conversation
      if (hit) want = hit.key;
      if (want) { var tt = d.threads.find(function (t) { return t.key === want; }); openThread(want, tt ? tt.title : (want === 'ALL' ? 'Announcements' : want)); }
    }).catch(function (e) { toast(e.message, true); });
    clearInterval(MSGS.timer);
    MSGS.timer = setInterval(function () {
      if ($('t-messages').classList.contains('hidden')) { clearInterval(MSGS.timer); MSGS.timer = null; return; }
      if (document.visibilityState === 'visible' && MSGS.key) refreshThread();
    }, 15000);
  }
  function openThread(key, title) {
    MSGS.key = key; MSGS.title = title;
    document.querySelectorAll('#msgList .mth').forEach(function (n) { n.classList.toggle('on', n.querySelector('.mth-title').textContent === title); });
    var c = $('msgConv'); clear(c);
    var isGrp = key.indexOf('grp:') === 0;
    MSGS.gInfo = el('div', { cls: 'mc-ginfo' });
    c.appendChild(el('div', { cls: 'mc-head' }, [el('b', { text: title }), isGrp ? MSGS.gInfo : null,
      isGrp ? null : el('small', { text: key === 'ALL' ? 'Announcements from the Admin to everyone' : key.indexOf('dm:') === 0 ? 'Private: only the two of you see this conversation' : MSGS.admin ? 'Only you (Admin) and this user see this conversation' : 'Only you and the Admin see this conversation' })]));
    MSGS.compose = null;
    MSGS.pins = el('div', { cls: 'mc-pins hidden' });
    MSGS.body = el('div', { cls: 'mc-body' }, [el('div', { cls: 'hp-typing', text: 'Loading…' })]);
    c.appendChild(MSGS.pins); c.appendChild(MSGS.body);
    if (acting()) c.appendChild(el('div', { cls: 'mc-note', text: 'You are acting as ' + S.boot.user.name + ': you can read this conversation but not send messages. Reading it does not mark it as seen.' }));
    else if (key === 'ALL' && !MSGS.admin) c.appendChild(el('div', { cls: 'mc-note', text: 'Only the Admin can post announcements. To reply, write to the Admin in your own conversation.' }));
    else {
      var ta = el('textarea', { placeholder: key === 'ALL' ? 'Write an announcement for everyone… Type @ to mention someone, a team or everyone.'
        : isGrp ? 'Write to the group… Type @ to mention someone or everyone.' : 'Write a message…', maxlength: '2000' });
      if (key === 'ALL' || isGrp) mentionBox(ta, function () { return MSGS.mentionables || []; });
      var send = el('button', { cls: 'btn', type: 'button', text: key === 'ALL' ? 'Announce' : 'Send' });
      var pinBox = MSGS.admin ? el('input', { type: 'checkbox' }) : null;
      var go = function () {
        var v = ta.value.trim(); if (!v) return;
        send.disabled = true;
        api('sendMessage', S.token, { thread: key, text: v, pin: !!(pinBox && pinBox.checked) }).then(function () {
          ta.value = ''; if (pinBox) pinBox.checked = false;
          var listed = Array.prototype.some.call(document.querySelectorAll('#msgList .mth-title'), function (n) { return n.textContent === title; });
          if (listed) refreshThread(); else { MSGS.want = key; loadThreads(); }   // a new conversation joins the list
        })
          .catch(function (e) { toast(e.message, true); }).then(function () { send.disabled = false; ta.focus(); });
      };
      send.addEventListener('click', go);
      ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } });
      c.appendChild(MSGS.compose = el('div', { cls: 'mc-compose' }, [ta, el('div', { cls: 'mc-send' }, [send,
        pinBox ? el('label', { cls: 'checkline', title: 'Keeps the message at the top of the conversation' }, [pinBox, ' Pin this message']) : null])]));
    }
    refreshThread(true);
  }
  function refreshThread(first) {
    var key = MSGS.key;
    api('getThread', S.token, key).then(function (d) {
      if (key !== MSGS.key || !MSGS.body) return;
      MSGS.mentionables = d.mentionables || [];
      if (d.group) showGroupInfo(d.group, d.admin);
      var b = MSGS.body, atBottom = first || b.scrollHeight - b.scrollTop - b.clientHeight < 40;
      clear(b);
      var pinned = d.messages.filter(function (m) { return m.pinned; });
      var flow = d.messages.filter(function (m) { return !m.pinned; });
      renderPins(pinned, d.admin);
      if (!flow.length) b.appendChild(el('div', { cls: 'np-empty', text: pinned.length ? 'Pinned messages are at the top.' + (key === 'ALL' ? '' : ' Write a message below.') : key === 'ALL' ? 'No announcements yet.' : 'No messages yet. Write the first one below.' }));
      flow.forEach(function (m) {
        var acts = (m.canEdit ? [
          el('button', { cls: 'bact', type: 'button', text: 'Edit', onclick: function () { editMsg(m); } }),
          el('button', { cls: 'bact', type: 'button', text: 'Delete', onclick: function () { delMsg(m); } })] : [])
          .concat(m.canPin ? [el('button', { cls: 'bact', type: 'button', text: 'Pin', onclick: function () { pinMsg(m, true); } })] : []);
        var ctxText = m.context ? ['Help request from the AI Assistant', m.context.screen ? 'Screen: ' + m.context.screen : (m.context.tab ? 'Tab: ' + m.context.tab : ''),
          m.context.errors && m.context.errors.length ? 'Error: ' + m.context.errors.join(' | ') : '', m.context.question ? 'Asked the AI: ' + m.context.question : '',
          m.context.answer ? 'AI said: ' + m.context.answer : ''].filter(Boolean).join('\n') : '';
        b.appendChild(el('div', { cls: 'bub' + (m.mine ? ' mine' : '') + (m.deleted ? ' del' : '') }, [
          el('div', { cls: 'bt' }, [m.deleted ? document.createTextNode(d.dm ? 'Message removed' : 'Message removed by the Admin') : mentionText(m.text, m.mentions)]),
          ctxText ? el('div', { cls: 'ctxbox', text: ctxText }) : null,
          el('div', { cls: 'bm' }, [(m.mine ? 'You' : m.fromName + (m.fromRole === 'Admin' && !d.dm ? ' (Admin)' : '')) + ' · ' + fmtWhen(m.at) + (m.edited && !m.deleted ? ' · edited' : '')].concat(acts))]));
        if (m.seen) b.appendChild(seenLine(m.seen, m.mine || (d.admin && m.fromRole === 'Admin'), m.id));
      });
      if (atBottom) b.scrollTop = b.scrollHeight;
      MSGS.ticks = first ? 0 : (MSGS.ticks || 0) + 1;
      if (!first && MSGS.ticks % 4 && !d.messages.some(function (m) { return m.wasUnread; })) return;   // the list and badge: on opening, on new messages, else once a minute
      api('getMessageThreads', S.token).then(function (t) {
        var n = 0; t.threads.forEach(function (x) { n += x.unread; }); setMsgBadge(n);
        document.querySelectorAll('#msgList .mth').forEach(function (row) {
          var th = t.threads.find(function (x) { return x.title === row.querySelector('.mth-title').textContent; });
          var bd = row.querySelector('.badge'); if (th && !th.unread && bd) bd.remove();
        });
      }).catch(function () {});
    }).catch(function (e) { if (first) toast(e.message, true); });
  }
  // ---------- groups ----------
  function showGroupInfo(g, admin) {
    var box = MSGS.gInfo; if (!box) return;
    clear(box);
    box.appendChild(el('small', { text: (g.active ? 'Group' : 'Closed group') + (g.kind === 'Team' ? ' of the ' + g.team + ' team' : '') + ' · ' +
      g.members.map(function (x) { return x.name; }).join(', ') }));
    if (admin) box.appendChild(el('button', { cls: 'bact', type: 'button', text: 'Manage group', onclick: function () { groupDialog(g); } }));
    if (MSGS.compose) MSGS.compose.classList.toggle('hidden', !g.active);
    var note = MSGS.body && MSGS.body.parentNode.querySelector('.mc-note.gclosed');
    if (!g.active && !note) MSGS.body.parentNode.appendChild(el('div', { cls: 'mc-note gclosed', text: 'This group is closed. ' + (admin ? 'Reopen it from Manage group to write again.' : '') }));
    if (g.active && note) note.remove();
  }
  function groupDialog(g) {
    var people = (MSGS.people || []).filter(function (p) { return !p.dm; });
    var name = el('input', { type: 'text', maxlength: '40', placeholder: 'e.g. SS-27 Fabric' }); name.value = g ? g.name : '';
    var auto = g && g.kind === 'Team' ? g.members.filter(function (x) { return x.auto; }).map(function (x) { return x.username; }) : [];
    var chosen = g ? g.extras.slice() : [];
    var boxes = people.map(function (p) {
      var cb = el('input', { type: 'checkbox', value: p.username });
      var isAuto = auto.indexOf(p.username) >= 0;
      cb.checked = isAuto || chosen.indexOf(p.username) >= 0; cb.disabled = isAuto;
      return el('label', { cls: 'checkline' }, [cb, p.name + ' (' + p.role + ')' + (isAuto ? ' · automatic' : '')]);
    });
    var err = el('div', { cls: 'error' });
    var save = el('button', { cls: 'btn', type: 'button', text: g ? 'Save' : 'Create group' });
    var close = g ? el('button', { cls: 'btn ' + (g.active ? 'danger' : 'ok') + ' left', type: 'button', text: g.active ? 'Close group' : 'Reopen group' }) : null;
    openModal(el('div', null, [
      el('h2', { text: g ? 'Manage group' : 'New group' }),
      el('div', { cls: 'sub', text: (g && g.kind === 'Team' ? 'Everyone in the ' + g.team + ' team whose Styles tab is not Off is in this group automatically. Tick anyone else to add them. ' : '') +
        'The Admin and every Sub Admin are in every group. Members can write and read the whole history; only the Admin side can edit, delete or pin.' }),
      field('Group name', name),
      el('label', { text: 'Members' }), el('div', { cls: 'grp-people' }, boxes),
      err, el('div', { cls: 'actions' }, [close, el('button', { cls: 'btn secondary', type: 'button', text: 'Cancel', onclick: closeModal }), save])]), true);
    function members() { return boxes.map(function (l) { return l.querySelector('input'); }).filter(function (c) { return c.checked && !c.disabled; }).map(function (c) { return c.value; }); }
    function done(r) { closeModal(); MSGS.want = r.key; loadThreads(); }
    save.addEventListener('click', function () {
      save.disabled = true; err.textContent = '';
      (g ? api('updateGroup', S.token, g.key, { name: name.value, members: members() }) : api('createGroup', S.token, { name: name.value, members: members() }))
        .then(function (r) { toast(g ? 'Group saved.' : 'Group created.'); done(r); }).catch(function (e) { err.textContent = e.message; save.disabled = false; });
    });
    if (close) close.addEventListener('click', function () {
      close.disabled = true;
      api('updateGroup', S.token, g.key, { active: !g.active }).then(function (r) { toast(g.active ? 'Group closed.' : 'Group reopened.'); done(r); })
        .catch(function (e) { err.textContent = e.message; close.disabled = false; });
    });
  }

  // "Sent" / "Seen by Fawad 11:42" under a message; for announcements (Admin side) "Seen by 6 of 9" with the list
  function seenLine(sn, right, id) {
    var who = function (x) { return x.name + (x.at ? ' ' + fmtWhen(x.at) : ''); };
    if (sn.total != null) {
      var box = el('div', { cls: 'seen' + (right ? '' : ' left') });
      MSGS.openSeen = MSGS.openSeen || {};
      var lst = el('div', { cls: 'seen-list' + (MSGS.openSeen[id] ? '' : ' hidden') }, [
        el('b', { text: 'Seen (' + sn.count + ')' }), el('div', { text: sn.by.length ? sn.by.map(who).join(', ') : 'Nobody yet' }),
        el('b', { text: 'Not yet (' + sn.notYet.length + ')' }), el('div', { text: sn.notYet.length ? sn.notYet.join(', ') : 'Everyone has seen it' })]);
      box.appendChild(el('button', { cls: 'bact', type: 'button', text: 'Seen by ' + sn.count + ' of ' + sn.total, onclick: function () { MSGS.openSeen[id] = lst.classList.toggle('hidden') ? false : true; } }));
      box.appendChild(lst);
      return box;
    }
    return el('div', { cls: 'seen' + (right ? '' : ' left'), text: sn.status === 'seen' ? 'Seen by ' + sn.by.map(who).join(', ') : 'Sent' });
  }
  function renderPins(list, admin) {
    var box = MSGS.pins; if (!box) return;
    clear(box); box.classList.toggle('hidden', !list.length);
    MSGS.openPins = MSGS.openPins || {};
    list.slice().reverse().forEach(function (m) {
      if (m.wasUnread) MSGS.openPins[m.id] = true;   // a new pinned message opens by itself
      var open = !!MSGS.openPins[m.id];
      var lines = String(m.text || '').split('\n'), title = lines[0].slice(0, 120);
      var rest = (lines[0].length > 120 ? lines : lines.slice(1)).join('\n').replace(/^\n+/, '');
      var tog = el('button', { cls: 'bact', type: 'button', text: open ? 'Hide' : 'Show' });
      if (!rest) { tog = null; open = false; }
      var row = el('div', { cls: 'pin' + (open ? ' open' : '') });
      var flip = function () { if (!tog) return; open = !open; MSGS.openPins[m.id] = open; row.classList.toggle('open', open); tog.textContent = open ? 'Hide' : 'Show'; };
      if (tog) tog.addEventListener('click', function (e) { e.stopPropagation(); flip(); });
      var acts = tog ? [tog] : [];
      if (m.canUnpin) acts.push(el('button', { cls: 'bact', type: 'button', text: 'Unpin', onclick: function (e) { e.stopPropagation(); pinMsg(m, false); } }));
      if (m.canEdit) acts.push(el('button', { cls: 'bact', type: 'button', text: 'Edit', onclick: function (e) { e.stopPropagation(); editMsg(m); } }),
        el('button', { cls: 'bact', type: 'button', text: 'Delete', onclick: function (e) { e.stopPropagation(); delMsg(m); } }));
      var top = el('div', { cls: 'pin-top', title: open ? '' : 'Click to read' }, [el('span', { text: '📌' }), el('span', { cls: 'pin-title', text: title }),
        el('span', { cls: 'pin-by', text: 'Pinned by ' + m.pinnedBy + ' · ' + fmtWhen(m.at) })].concat(acts));
      top.addEventListener('click', flip);
      var body = el('div', { cls: 'pin-text' });
      rest.split('\n').forEach(function (ln) {   // capital-letter lines (YOUR ACCOUNT…) are headings
        body.appendChild(/^[A-Z][A-Z :&/-]{3,}$/.test(ln.trim()) ? el('div', { cls: 'pin-h', text: ln.trim() }) : el('div', { text: ln || '\u00a0' }));
      });
      row.appendChild(top); if (rest) row.appendChild(body);
      if (m.seen) row.appendChild(seenLine(m.seen, false, m.id));
      box.appendChild(row);
    });
  }
  function pinMsg(m, on) {
    api('pinMessage', S.token, m.id, on).then(function () { toast(on ? 'Pinned.' : 'Pin removed.'); if (on) (MSGS.openPins = MSGS.openPins || {})[m.id] = false; refreshThread(); })
      .catch(function (e) { toast(e.message, true); });
  }
  function editMsg(m) {
    var ta = el('textarea', { style: 'min-height:90px;width:100%' }); ta.value = m.text;
    confirmBox('Edit message', 'The change is recorded in the Activity Log.', 'Save', function () {
      return api('editMessage', S.token, m.id, ta.value).then(function () { refreshThread(); });
    });
    var sub = document.querySelector('.overlay:not(.closing) .modal .sub'); if (sub) sub.parentNode.insertBefore(ta, sub.nextSibling);
  }
  function delMsg(m) {
    confirmBox('Delete this message?', 'The message is replaced by "Message removed" for everyone in this conversation. This is recorded in the Activity Log.', 'Delete', function () {
      return api('deleteMessage', S.token, m.id).then(function () { refreshThread(); });
    });
  }

  // ---------- comments on a style or a payment ----------
  // ---------- mentions (@) ----------
  // Text with "@Name" parts shown in colour. labels = the mentions the server found in it.
  function mentionText(text, labels) {
    var t = String(text || '');
    if (!labels || !labels.length) return document.createTextNode(t);
    var esc = labels.slice().sort(function (a, b) { return b.length - a.length; }).map(function (l) { return l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
    var re = new RegExp('@(' + esc.join('|') + ')(?![A-Za-z0-9])', 'gi'), frag = document.createDocumentFragment(), last = 0, m;
    while ((m = re.exec(t))) {
      if (m.index > last) frag.appendChild(document.createTextNode(t.slice(last, m.index)));
      frag.appendChild(el('span', { cls: 'mention', text: m[0] }));
      last = m.index + m[0].length;
    }
    if (last < t.length) frag.appendChild(document.createTextNode(t.slice(last)));
    return frag;
  }
  // Typing "@" in a textarea opens a pick list. getList() returns [{label, hint}].
  function mentionBox(ta, getList) {
    var pop = null, items = [], at = -1, sel = 0;
    function close() { if (pop) { pop.remove(); pop = null; } at = -1; }
    function pick(i) {
      var o = items[i]; if (!o) return;
      var v = ta.value, caret = ta.selectionStart;
      var ins = '@' + o.label + ' ';
      ta.value = v.slice(0, at) + ins + v.slice(caret);
      var pos = at + ins.length; ta.setSelectionRange(pos, pos); close(); ta.focus();
    }
    function draw() {
      if (!pop) { pop = el('div', { cls: 'mn-pop' }); document.body.appendChild(pop); }
      clear(pop);
      items.forEach(function (o, i) {
        var row = el('div', { cls: i === sel ? 'on' : '' }, [el('span', { text: '@' + o.label }), el('small', { text: o.hint || '' })]);
        row.addEventListener('mousedown', function (e) { e.preventDefault(); pick(i); });
        pop.appendChild(row);
      });
      var r = ta.getBoundingClientRect(), h = Math.min(240, items.length * 33 + 4);
      pop.style.left = r.left + 'px'; pop.style.width = Math.max(240, Math.min(r.width, 360)) + 'px';
      pop.style.top = (r.bottom + h + 8 > window.innerHeight ? r.top - h - 4 : r.bottom + 4) + 'px';
    }
    function check() {
      var list = getList() || [];
      var before = ta.value.slice(0, ta.selectionStart), m = before.match(/(^|[\s(])@([^@\n]{0,30})$/);
      if (!m || !list.length) return close();
      var q = m[2].toLowerCase();
      items = list.filter(function (o) { var l = o.label.toLowerCase(); return !q || l.indexOf(q) === 0 || l.split(' ').some(function (w) { return w.indexOf(q) === 0; }); }).slice(0, 12);
      if (!items.length) return close();
      at = before.length - m[2].length - 1; sel = Math.min(sel, items.length - 1);
      draw();
    }
    ta.addEventListener('input', function () { sel = 0; check(); });
    ta.addEventListener('click', check);
    ta.addEventListener('blur', function () { setTimeout(close, 150); });
    document.addEventListener('scroll', function (e) { if (pop && !pop.contains(e.target)) close(); }, true);   // the list does not follow a scrolling form
    ta.addEventListener('keydown', function (e) {   // capture: runs before the Enter-to-send handler
      if (!pop) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { sel = (sel + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length; draw(); }
      else if (e.key === 'Enter' || e.key === 'Tab') pick(sel);
      else if (e.key === 'Escape') close();
      else return;
      e.preventDefault(); e.stopImmediatePropagation();
    }, true);
    return ta;
  }

  function commentsBox(kind, ref) {
    var box = el('div', { cls: 'cmts' }, [el('h3', { text: 'Comments' })]);
    var list = el('div', null, [el('div', { cls: 'm', text: 'Loading…' })]);
    var ta = el('textarea', { placeholder: 'Write a comment for the people working on this ' + kind + '… Type @ to mention someone, a team or everyone.', maxlength: '1000' });
    var post = el('button', { cls: 'btn small', type: 'button', text: 'Post' });
    var mlist = [];
    mentionBox(ta, function () { return mlist; });
    box.appendChild(list);
    if (S.boot.user.role !== 'Audit') box.appendChild(el('div', { cls: 'cmt-add' }, [ta, post]));   // Audit reads comments only
    function load() {
      api('getComments', S.token, kind, ref).then(function (d) {
        clear(list); mlist = d.mentionables || [];
        if (!d.comments.length) list.appendChild(el('div', { cls: 'm', text: 'No comments yet.' }));
        d.comments.forEach(function (c) {
          var acts = d.admin && !c.deleted ? [
            el('button', { cls: 'bact', type: 'button', text: 'Edit', onclick: function () {
              var t2 = el('textarea', { style: 'min-height:80px;width:100%' }); t2.value = c.text;
              var row = list.querySelector('[data-cid="' + c.id + '"] .cm-text'); clear(row); row.appendChild(t2);
              row.appendChild(el('div', { style: 'margin-top:6px' }, [el('button', { cls: 'btn small', type: 'button', text: 'Save', onclick: function () {
                api('editComment', S.token, c.id, t2.value).then(load).catch(function (e) { toast(e.message, true); }); } }),
                ' ', el('button', { cls: 'btn small secondary', type: 'button', text: 'Cancel', onclick: load })]));
            } }),
            el('button', { cls: 'bact', type: 'button', text: 'Delete', onclick: function () {
              api('deleteComment', S.token, c.id).then(load).catch(function (e) { toast(e.message, true); }); } })] : [];
          list.appendChild(el('div', { cls: 'cmt' + (c.deleted ? ' del' : ''), 'data-cid': c.id }, [
            el('div', { cls: 'cm-meta' }, [el('b', { text: c.mine ? 'You' : c.fromName }), ' · ' + c.fromRole + ' · ' + fmtWhen(c.at) + (c.edited && !c.deleted ? ' · edited' : '')].concat(acts)),
            el('div', { cls: 'cm-text' }, [c.deleted ? document.createTextNode('Comment removed by the Admin') : mentionText(c.text, c.mentions)])]));
        });
      }).catch(function (e) { clear(list); list.appendChild(el('div', { cls: 'm', text: e.message })); });
    }
    post.addEventListener('click', function () {
      var v = ta.value.trim(); if (!v) return;
      post.disabled = true;
      api('addComment', S.token, kind, ref, v).then(function (r) {
        ta.value = ''; load();
        if (r && r.notMentioned && r.notMentioned.length) toast(r.notMentioned.join(', ') + ' cannot see this ' + kind + ', so ' + (r.notMentioned.length > 1 ? 'they were' : 'was') + ' not notified.', true);
      })
        .catch(function (e) { toast(e.message, true); }).then(function () { post.disabled = false; });
    });
    load();
    return box;
  }

  // ---------- AI helper ----------
  var H = { history: [], built: false, busy: false, map: {} };
  $('helpFab').addEventListener('click', openHelp);
  function curTab() { var b = document.querySelector('#tabs button.active'); return b ? b.getAttribute('data-tab') : ''; }
  function visible(n) { return !!(n && (n.offsetWidth || n.offsetHeight || n.getClientRects().length)) && getComputedStyle(n).visibility !== 'hidden'; }
  function txt(n) { return String(n && n.textContent || '').replace(/\s+/g, ' ').trim(); }
  function labText(lb) {   // label text with its tag (e.g. "needs approval") in brackets
    var c = lb.cloneNode(true);
    c.querySelectorAll('.tag').forEach(function (t) { t.textContent = ' [' + txt(t) + ']'; });
    c.querySelectorAll('input, select, textarea').forEach(function (t) { t.remove(); });
    return txt(c);
  }
  function labelOf(n) {
    var tag = n.tagName.toLowerCase();
    if (tag === 'button' || tag === 'a') return txt(n) || n.title || n.getAttribute('aria-label') || '';
    var wrap = n.closest('label'); if (wrap && labText(wrap)) return labText(wrap);
    if (n.id) { var f = document.querySelector('label[for="' + n.id + '"]'); if (f) return labText(f); }
    for (var a = n.parentElement, d = 0; a && d < 3; a = a.parentElement, d++) {
      var lb = Array.prototype.filter.call(a.children, function (c) { return c.tagName === 'LABEL' && !c.classList.contains('checkline') && !c.contains(n); })[0];
      if (lb && labText(lb)) return labText(lb);
    }
    var th = n.closest('td') && n.closest('table') && n.closest('table').querySelector('thead');
    if (th) { var idx = Array.prototype.indexOf.call(n.closest('tr').children, n.closest('td')); var h = th.querySelectorAll('th')[idx];
      var line = n.closest('tr').querySelector('td'); if (h) return txt(h) + (line ? ' (row ' + txt(line) + ')' : ''); }
    return n.placeholder || n.title || n.name || '';
  }
  function stateOf(e) {   // what the control holds now, without sending typed text
    if (e.tagName === 'BUTTON') return e.disabled ? 'disabled' : '';
    if (e.type === 'checkbox') return e.checked ? 'ticked' : 'not ticked';
    if (e.tagName === 'SELECT') { var o = e.options[e.selectedIndex]; return o && e.value ? txt(o) : 'nothing chosen'; }
    var v = String(e.value || '').trim();
    if (!v) return 'empty';
    if (e.type === 'date' || e.type === 'month') return v;
    return 'filled (' + v.length + ' characters)';
  }
  function screenInfo() {
    H.map = {}; var n = 0, targets = [];
    var modal = document.querySelector('#modalRoot .overlay:not(.closing) .modal');
    var scopes = [];
    document.querySelectorAll('#tabs button').forEach(function (b) {
      if (!visible(b)) return; var id = 'h' + (++n); H.map[id] = b;
      var c = b.cloneNode(true); c.querySelectorAll('.badge').forEach(function (x) { x.remove(); });
      targets.push({ id: id, kind: 'tab', label: txt(c) + ' tab' + (b.classList.contains('active') ? ' (open)' : '') });
    });
    if (modal) scopes.push(modal); else { scopes.push(document.querySelector('header')); var t = $('t-' + curTab()); if (t) scopes.push(t); }
    scopes.forEach(function (sc) {
      if (!sc) return;
      sc.querySelectorAll('button, select, input, textarea').forEach(function (e) {
        if (targets.length >= 140 || !visible(e) || e.type === 'hidden' || e.closest('#payBody, #tbody, #logBody')) return;
        var lab = labelOf(e); if (!lab) return;
        var kind = e.tagName === 'BUTTON' ? 'button' : e.tagName === 'SELECT' ? 'dropdown' : e.type === 'checkbox' ? 'checkbox' : 'field';
        var id = 'h' + (++n); H.map[id] = e;
        targets.push({ id: id, kind: kind, label: lab.slice(0, 80) + (e.disabled ? ' [locked]' : ''), state: stateOf(e) });
      });
    });
    // main buttons of the other tabs, so the helper can point there too (the tab opens first)
    if (!modal) {
      var u = S.boot ? S.boot.user : {}, adm = isAdmin();
      document.querySelectorAll('#tabs button[data-tab]').forEach(function (tb) {
        var name = tb.getAttribute('data-tab'), box = $('t-' + name);
        if (!box || tb.classList.contains('active') || !visible(tb)) return;
        box.querySelectorAll('button').forEach(function (e) {
          if (targets.length >= 140 || e.closest('#payBody, #tbody, #logBody, #apprMine, #apprOwn, #usersBody')) return;
          var hiddenUp = false;
          for (var a = e; a && a !== box; a = a.parentElement) if (a.classList.contains('hidden')) { hiddenUp = true; break; }
          if (name === 'payments' && !S.pay && (e.id === 'btnPayNew' || e.id === 'btnPayBulk')) {
            hiddenUp = !(adm || u.paymentsRole === 'Entry');
          }
          var lab = txt(e); if (hiddenUp || !lab) return;
          var id = 'h' + (++n); H.map[id] = e;
          targets.push({ id: id, kind: 'button', label: lab.slice(0, 60) + ' (on the ' + txt(tb).replace(/\d+$/, '').trim() + ' tab)' });
        });
      });
    }
    var root = modal || document.querySelector('main');
    var errs = [];
    root.querySelectorAll('.error, .note.bad, td.badc').forEach(function (e) { if (visible(e) && txt(e)) errs.push(txt(e)); });
    var t = $('toast'); if (t && !t.classList.contains('hidden') && t.classList.contains('bad') && txt(t)) errs.push(txt(t));
    var notes = [];
    root.querySelectorAll('.note.warn, .note.info, td.warnc').forEach(function (e) { if (visible(e) && txt(e)) notes.push(txt(e)); });
    var h2 = modal && modal.querySelector('h2');
    return { tab: curTab(), dialog: h2 ? txt(h2) : '', errors: errs.slice(0, 8), notes: notes.slice(0, 6), targets: targets };
  }
  function suggestions(sc) {
    var out = [];
    if (sc.errors.length) out.push('Why am I getting this error?');
    if (sc.dialog) out.push('What can I do in this form?');
    var t = sc.tab;
    if (t === 'styles') out.push('How do I change a delivery date?', 'How do I cancel a style?', 'Why is my change waiting for approval?');
    if (t === 'payments') out.push('How do I bulk upload payments?', 'How do I write SKUs?', 'Why can\'t QC see my payment?');
    if (t === 'approvals') out.push('How do I approve or reject a request?', 'What does Outdated mean?');
    if (t === 'users') out.push('How do I reset a password?', 'How do I give someone Payments access?');
    return out.slice(0, 4);
  }
  function buildHelp() {
    var p = $('helpPanel'); clear(p);
    H.body = el('div', { cls: 'hp-body' });
    H.input = el('textarea', { placeholder: 'Ask how to do something, or why something is blocked…', maxlength: '600' });
    H.send = el('button', { cls: 'btn small', type: 'submit', text: 'Ask' });
    var form = el('form', null, [H.input, H.send]);
    form.addEventListener('submit', function (e) { e.preventDefault(); ask(H.input.value); });
    H.input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(H.input.value); } });
    H.sub = el('small', { text: 'Step-by-step guidance on using the tracker' });
    var head = el('div', { cls: 'hp-head' }, [el('b', null, ['AI Assistant', H.sub]),
      el('button', { type: 'button', title: 'Minimise', text: '–', onclick: function (e) { e.stopPropagation(); minHelp(!p.classList.contains('min')); } }),
      el('button', { type: 'button', title: 'Close', text: '×', onclick: function (e) { e.stopPropagation(); closeHelp(); } })]);
    head.addEventListener('click', function () { if (p.classList.contains('min')) minHelp(false); });
    p.appendChild(head);
    p.appendChild(H.body); p.appendChild(form);
    if (!isAdmin()) p.appendChild(el('div', { cls: 'hp-foot', style: 'padding-top:2px' }, [el('button', { cls: 'hp-link', type: 'button', text: 'Still stuck? Send this to the Admin', onclick: escalate })]));
    p.appendChild(el('div', { cls: 'hp-foot', text: 'AI guidance only — it cannot change data. Do not type passwords or confidential details.' }));
    H.built = true;
    addAi({ answer: 'Hi ' + (S.boot ? S.boot.user.name.split(' ')[0] : '') + '! Ask me how to do something in the tracker, or why something is not working. I will point to the right button on your screen.', steps: [], followups: [] });
  }
  function openHelp() {
    if (!H.built) buildHelp();
    minHelp(false);
    $('helpPanel').classList.remove('hidden'); $('helpFab').classList.add('hidden');
    var old = H.body.querySelector('.hp-chips.ctx'); if (old) old.remove();
    var sc = screenInfo(), sg = suggestions(sc);
    if (sg.length) H.body.appendChild(chips(sg, 'ctx'));
    H.body.scrollTop = H.body.scrollHeight; H.input.focus();
  }
  function closeHelp() { minHelp(false); $('helpPanel').classList.add('hidden'); $('helpFab').classList.remove('hidden'); }
  function minHelp(on) {
    $('helpPanel').classList.toggle('min', on);
    if (H.sub) H.sub.textContent = on ? 'Click here to open the help again' : 'Step-by-step guidance on using the tracker';
    if (!on && H.body) { H.body.scrollTop = H.body.scrollHeight; }
  }
  function underPanel(node) {
    var p = $('helpPanel'); if (p.classList.contains('hidden') || p.classList.contains('min')) return false;
    var a = node.getBoundingClientRect(), b = p.getBoundingClientRect();
    return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
  }
  function chips(list, extra) {
    return el('div', { cls: 'hp-chips' + (extra ? ' ' + extra : '') }, list.map(function (q) {
      return el('button', { cls: 'hp-chip', type: 'button', text: q, onclick: function () { ask(q); } });
    }));
  }
  function addMe(q) { H.body.appendChild(el('div', { cls: 'hp-msg me', text: q })); }
  function addAi(r, bad) {
    var box = el('div', { cls: 'hp-msg ai' + (bad ? ' err' : '') }, [renderAnswer(r.answer || '')]);
    if (r.steps && r.steps.length) {
      var ol = el('ol', { cls: 'hp-steps' });
      r.steps.forEach(function (st) {
        var node = st.target && H.map[st.target];
        ol.appendChild(el('li', null, [st.text, node ? el('button', { cls: 'hp-show', type: 'button',
          text: node.getAttribute('data-tab') ? 'Open' : 'Show me', onclick: function () { point(node); } }) : null]));
      });
      box.appendChild(ol);
    }
    H.body.appendChild(box);
    if (r.followups && r.followups.length) H.body.appendChild(chips(r.followups));
    H.body.scrollTop = H.body.scrollHeight;
    var first = (r.steps || []).filter(function (st) { return st.target && H.map[st.target]; })[0];
    if (first && !H.map[first.target].getAttribute('data-tab') && visible(H.map[first.target])) highlight(H.map[first.target]);
  }
  // turns the answer into paragraphs and lists: "1. …" lines → numbered list, "- …" lines → bullets, **word** → bold
  function inline(t) {
    var out = [];
    String(t).split(/\*\*(.+?)\*\*/).forEach(function (part, i) { if (part) out.push(i % 2 ? el('b', { text: part }) : part); });
    return out;
  }
  function renderAnswer(text) {
    var t = String(text || '').replace(/\r/g, '').trim();
    // points written inside one paragraph ("… hain: 1. … 2. …") go on their own lines
    if ((t.match(/(^|\s)\d{1,2}[.)]\s/g) || []).length >= 2) t = t.replace(/\s+(\d{1,2}[.)]\s)/g, '\n$1');
    if ((t.match(/\s[•]\s/g) || []).length >= 2) t = t.replace(/\s+•\s/g, '\n- ');
    var box = el('div'), list = null, kind = '';
    t.split(/\n+/).map(function (l) { return l.trim(); }).filter(Boolean).forEach(function (l) {
      var mo = l.match(/^\d{1,2}[.)]\s+(.*)$/), mu = l.match(/^[-•*]\s+(.*)$/);
      var k = mo ? 'ol' : mu ? 'ul' : '';
      if (!k) { list = null; kind = ''; box.appendChild(el('p', null, inline(l))); return; }
      if (kind !== k) { list = el(k); box.appendChild(list); kind = k; }
      list.appendChild(el('li', null, inline((mo || mu)[1])));
    });
    return box;
  }
  // the AI could not solve it: send the problem to the Admin with what was on the screen
  function escalate() {
    if (!H.built) return;
    var old = H.body.querySelector('.hp-escal'); if (old) { old.querySelector('textarea').focus(); return; }
    var sc = (H.last && H.last.sc) || screenInfo();
    var ta = el('textarea', { maxlength: '2000', placeholder: 'Describe the problem for the Admin…' });
    ta.value = H.last && H.last.q && !/^I have tried \d+ times/.test(H.last.q) ? H.last.q : (sc.errors[0] ? 'I keep getting this error: ' + sc.errors[0] : '');
    var send = el('button', { cls: 'btn small', type: 'button', text: 'Send to Admin' });
    var box = el('div', { cls: 'hp-auto hp-escal' }, [
      el('div', { text: 'The Admin will see your message together with the screen you are on, the error and what the AI said. The reply comes to Messages (you get a notification).', style: 'margin-bottom:6px' }),
      ta, el('div', { style: 'margin-top:6px;display:flex;gap:6px' }, [send, el('button', { cls: 'btn small secondary', type: 'button', text: 'Cancel', onclick: function () { box.remove(); } })])]);
    H.body.appendChild(box); H.body.scrollTop = H.body.scrollHeight; ta.focus();
    send.addEventListener('click', function () {
      var v = ta.value.trim(); if (!v) { ta.focus(); return; }
      send.disabled = true;
      api('sendMessage', S.token, { text: v, context: { tab: sc.tab, screen: sc.dialog, errors: sc.errors, question: H.last ? H.last.q : '', answer: H.last ? H.last.a : '' } })
        .then(function () { box.remove(); addAi({ answer: 'Sent to the Admin. You will get a notification when they reply, and the conversation is in the Messages tab.', steps: [], followups: [] }); })
        .catch(function (e) { toast(e.message, true); send.disabled = false; });
    });
  }
  function point(node) {
    if (!document.body.contains(node)) { toast('That part of the screen has changed. Ask again.', true); return; }
    if (node.getAttribute('data-tab')) { closeModal(); node.click(); highlight(node); return; }
    var box = node.closest('[id^="t-"]');
    if (box && box.classList.contains('hidden')) {   // on another tab: open it first
      var tb = document.querySelector('#tabs button[data-tab="' + box.id.slice(2) + '"]');
      if (tb) { closeModal(); tb.click(); }
      var tries = 0;
      (function wait() { if (visible(node) || ++tries > 20) highlight(node); else setTimeout(wait, 150); })();
      return;
    }
    highlight(node);
  }
  function highlight(node) {
    document.querySelectorAll('.hl-target').forEach(function (x) { x.classList.remove('hl-target'); });
    var target = visible(node) ? node : (node.closest('div') || node);
    try { target.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { target.scrollIntoView(); }
    target.classList.add('hl-target');
    setTimeout(function () { if (underPanel(target)) minHelp(true); }, 450);
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName) && !target.disabled) setTimeout(function () { try { target.focus({ preventScroll: true }); } catch (e) {} }, 400);
    setTimeout(function () { target.classList.remove('hl-target'); }, 4500);
  }
  function ask(q, auto, retry) {
    q = String(q || '').trim(); if (!q || H.busy) return;
    H.busy = true; H.send.disabled = true; if (!retry) H.input.value = '';
    H.body.querySelectorAll('.hp-chips').forEach(function (c) { c.remove(); });
    if (!retry) { if (auto) H.body.appendChild(el('div', { cls: 'hp-auto', text: auto })); else addMe(q); }
    var typing = el('div', { cls: 'hp-typing', text: 'Looking at your screen…' }); H.body.appendChild(typing); H.body.scrollTop = H.body.scrollHeight;
    var sc = screenInfo();
    api('askHelper', S.token, { question: q, screen: sc, history: H.history.slice(-6), auto: !!auto }).then(function (r) {
      typing.remove(); addAi(r);
      H.last = { q: q, a: r.answer + (r.steps.length ? ' ' + r.steps.map(function (x, i) { return (i + 1) + '. ' + x.text; }).join(' ') : ''), sc: sc };
      if (auto && !isAdmin()) H.body.appendChild(el('div', { cls: 'hp-chips' }, [el('button', { cls: 'hp-chip', type: 'button', text: '✉ Send this problem to the Admin', onclick: escalate })]));
      H.history.push({ role: 'user', text: q }, { role: 'model', text: r.answer + (r.steps.length ? ' Steps: ' + r.steps.map(function (s2) { return s2.text; }).join(' / ') : '') });
    }).catch(function (e) {
      typing.remove(); addAi({ answer: e.message, steps: [], followups: [] }, true);
      if (!/switched off|not set up|not valid|not allowed|questions this hour/i.test(e.message)) {
        H.body.appendChild(el('div', { cls: 'hp-chips' }, [el('button', { cls: 'hp-chip', type: 'button', text: '↻ Try again',
          onclick: function () { ask(q, auto, true); } })]));
        H.body.scrollTop = H.body.scrollHeight;
      }
    })
      .then(function () { H.busy = false; H.send.disabled = false; H.input.focus(); });
  }

  // ---------- AI Assistant opens by itself after 3 errors on the same screen (no time limit) ----------
  var MW = { log: {}, buf: [], timer: null, last: new WeakMap() };
  var MW_LIMIT = 3;
  try { MW.log = JSON.parse(recall('mw') || '{}') || {}; } catch (e) { MW.log = {}; }   // survives a page refresh
  var MW_SKIP = /SESSION|sign in again|AI (helper|Assistant)|Gemini|busy|could not answer|questions this hour|Failed to fetch|NetworkError|network/i;
  function mwScreen() {
    var h2 = document.querySelector('#modalRoot .overlay:not(.closing) .modal h2');
    return (curTab() || 'app') + ' | ' + (h2 ? txt(h2) : '-');
  }
  function mwNote(node) {
    if (!S.token || !S.boot || !S.boot.helper) return;
    if (node.closest('#helpPanel, #v-login, #v-pwd, [data-mw="info"]')) return;   // info banners (e.g. season closed) are not mistakes
    if (!visible(node)) return;                                                   // hidden text is not an error the user saw
    var t = txt(node); if (!t || MW_SKIP.test(t)) return;
    var now = Date.now(), prev = MW.last.get(node);
    if (prev && prev.t === t && now - prev.at < 250) return;      // same write, counted already
    MW.last.set(node, { t: t, at: now });
    MW.buf.push(t);
    clearTimeout(MW.timer); MW.timer = setTimeout(mwFlush, 350); // one event per burst (e.g. many red rows)
  }
  function mwReset() { MW.log = {}; MW.buf = []; clearTimeout(MW.timer); store('mw', '{}'); }   // a new person on the screen starts from 0
  function mwFlush() {
    if (!MW.buf.length) return;
    var texts = MW.buf.filter(function (x, i, a) { return a.indexOf(x) === i; }); MW.buf = [];
    var key = mwScreen();
    var count = (MW.log[key] || 0) + 1; MW.log[key] = count;
    if (count >= MW_LIMIT && !H.busy) MW.log[key] = 0;
    store('mw', JSON.stringify(MW.log));
    if (count >= MW_LIMIT && !H.busy) {
      var list = { length: count };
      var latest = texts.slice(0, 2).join(' | ').slice(0, 400);
      if (!H.built) buildHelp();
      $('helpPanel').classList.remove('hidden'); $('helpFab').classList.add('hidden'); minHelp(false);
      ask('I have tried ' + list.length + ' times on this screen and keep getting this error: "' + latest +
        '". What am I doing wrong, and how should I do this step correctly?',
        'It looks like you are stuck: the same screen showed an error ' + list.length + ' times. Here is what is going wrong and how to do it:');
    }
  }
  function mwIsError(n) {
    return n && n.nodeType === 1 && (n.classList.contains('error') || n.classList.contains('badc') ||
      (n.classList.contains('note') && n.classList.contains('bad')) || (n.id === 'toast' && n.classList.contains('bad')));
  }
  new MutationObserver(function (recs) {
    recs.forEach(function (r) {
      var t = r.target.nodeType === 3 ? r.target.parentNode : r.target;
      if (r.type === 'attributes') { if (t.id === 'toast' && t.classList.contains('bad') && !t.classList.contains('hidden')) mwNote(t); return; }
      if (mwIsError(t)) { mwNote(t); return; }
      Array.prototype.forEach.call(r.addedNodes || [], function (a) {
        if (a.nodeType !== 1) return;
        if (mwIsError(a)) mwNote(a);
        else if (a.querySelectorAll) a.querySelectorAll('.error, td.badc, .note.bad').forEach(function (x) { if (txt(x)) mwNote(x); });
      });
    });
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });

  // ---------- payments bulk upload ----------
  var PAY_BULK_ALIAS = { 'month': 'month', 'merchandiser name': 'merch', 'merchandiser': 'merch',
    'product name / description': 'product', 'product name': 'product', 'product': 'product', 'description': 'product',
    'sku / item code': 'skus', 'sku': 'skus', 'skus': 'skus', 'item code': 'skus', 'invoice date': 'invDate',
    'invoice #': 'invNo', 'invoice no': 'invNo', 'invoice no.': 'invNo', 'invoice number': 'invNo',
    'supplier name': 'supplier', 'supplier': 'supplier', 'amount': 'amount', 'cheque #': 'chequeNo', 'cheque no': 'chequeNo',
    'cheque no.': 'chequeNo', 'cheque date': 'chequeDate', 'bank name': 'bank', 'bank': 'bank',
    'cheque received date': 'chequeRecv', 'cheque received': 'chequeRecv',
    'debit amount': 'mDebit', 'reason for debit note': 'mDebitReason', 'debit reason': 'mDebitReason', 'remarks': 'remarks' };
  var PAY_BULK_REQ = ['month', 'merch', 'invDate', 'invNo', 'supplier', 'amount'];
  function payRowsFromText(text) {
    var grid = parseDelimited(text);
    if (grid.length < 2) throw new Error('Paste the header row and at least one payment row.');
    var hdr = grid[0].map(function (h) { return PAY_BULK_ALIAS[String(h).toLowerCase().replace(/\*/g, '').replace(/\s+/g, ' ').trim()] || null; });
    if (hdr.indexOf('product') >= 0 || hdr.indexOf('skus') >= 0) throw new Error('Remove the Product and SKU columns: the merchandiser adds them in the tracker. Download the new template from "Download template".');
    var missing = PAY_BULK_REQ.filter(function (k) { return hdr.indexOf(k) < 0; });
    if (missing.length) throw new Error('These columns are missing from the header row: ' + missing.map(function (k) { return PF[k]; }).join(', ') + '. Use the Payments uploader template.');
    return grid.slice(1).map(function (cells, i) {
      var o = { _line: i + 2 };
      hdr.forEach(function (k, j) { if (k) o[k] = String(cells[j] == null ? '' : cells[j]).trim(); });
      return o;
    });
  }
  function payBulkDialog() {
    var admin = S.pay && S.pay.side === 'admin';
    var ta = el('textarea', { placeholder: 'Open the Payments uploader template in Excel, select the header row and all payment rows, copy (Ctrl+C) and paste here (Ctrl+V).', style: 'min-height:160px' });
    var file = el('input', { type: 'file', accept: '.csv,.txt' });
    var err = el('div', { cls: 'error' });
    var result = el('div');
    var checkBtn = el('button', { cls: 'btn', type: 'button', text: 'Check rows' });
    file.addEventListener('change', function () {
      var f = file.files[0]; if (!f) return;
      var rd = new FileReader(); rd.onload = function () { ta.value = rd.result; }; rd.readAsText(f);
    });
    openModal(el('div', null, [
      el('h2', { text: 'Bulk upload payments' }),
      el('div', { cls: 'sub', text: 'Checked rows are added straight away and QC sees them at once. A partial payment (an invoice that is already entered) goes to the Admin for approval first' + (admin ? ', except when you, the Admin, upload it.' : '.') }),
      el('div', { cls: 'note info tplnote' }, [el('span', { text: 'Use the Payments uploader template (Download template). Product and SKUs are not uploaded: the merchandiser named in each row adds them in the tracker. Write dates like 07-Sep-2026 and months like Nov-2026.' }),
        el('button', { cls: 'btn secondary small', type: 'button', text: '⬇ Download template', title: 'Excel template with today\'s lists of merchandisers, suppliers and banks', onclick: downloadPayTemplate })]),
      field('Paste rows from Excel', ta), field('…or choose a CSV file', file), err,
      el('div', { cls: 'actions' }, [el('button', { cls: 'btn secondary', type: 'button', text: 'Close', onclick: closeModal }), checkBtn]),
      result
    ]), 'wide');
    var lastRows = null;
    checkBtn.addEventListener('click', function () {
      err.textContent = ''; clear(result);
      var rows;
      try { rows = payRowsFromText(ta.value); } catch (e) { err.textContent = e.message; return; }
      checkBtn.disabled = true; checkBtn.textContent = 'Checking…';
      api('previewPayBulk', S.token, rows).then(function (res) { lastRows = rows; renderPreview(res); })
        .catch(function (e) { err.textContent = e.message; })
        .then(function () { checkBtn.disabled = false; checkBtn.textContent = 'Check rows'; });
    });
    function renderPreview(res) {
      clear(result);
      result.appendChild(el('h3', { cls: 'section', text: res.total + ' rows: ' + res.ok + ' ready, ' + res.bad + ' with errors · ' +
        money(res.amount).replace(/\.\d+$/, '') + ' PKR · ' + fmtN(res.skus) + ' SKUs' + (res.partial ? ' · ' + res.partial + ' partial' : '') }));
      var cols = [['line', 'Line'], ['month', 'Month'], ['merch', 'Merchandiser'], ['supplier', 'Supplier'], ['invNo', 'Invoice #'],
        ['invDate', 'Invoice Date'], ['amount', 'Amount', 'num'], ['chequeNo', 'Cheque #'], ['skuCount', 'SKUs', 'num']];
      var tb = el('tbody');
      res.rows.forEach(function (r) {
        var tds = cols.map(function (c) {
          var v = c[0] === 'line' ? r.line : r.data[c[0]];
          if (c[0] === 'month') v = monthLabel(v);
          if (c[0] === 'invDate') v = payDate(v);
          if (c[0] === 'amount') v = money(v);
          var td = el('td', { cls: c[2] || null, text: v == null ? '' : String(v) });
          if (c[0] === 'skuCount') td.title = String(r.data.skus || '').split('\n').join(', ');
          return td;
        });
        tds.push(r.errors.length ? el('td', { cls: 'wrap badc', text: r.errors.join('; ') })
          : r.warnings.length ? el('td', { cls: 'wrap warnc', text: r.warnings.join('; ') }) : el('td', { cls: 'okc', text: 'Ready' }));
        tb.appendChild(el('tr', null, tds));
      });
      result.appendChild(el('div', { cls: 'tablewrap', style: 'max-height:45vh' }, [el('table', null, [
        el('thead', null, [el('tr', null, cols.map(function (c) { return el('th', { cls: c[2] || null, text: c[1] }); }).concat([el('th', { text: 'Check' })]))]), tb])]));
      if (res.bad) { result.appendChild(el('div', { cls: 'note bad', text: 'Fix the rows in red in Excel, paste again and press Check rows. Payments can be uploaded only when every row is ready.' })); return; }
      if (!res.ok) return;
      var e2 = el('div', { cls: 'error' });
      var sendBtn = el('button', { cls: 'btn ok', type: 'button', text: 'Upload ' + res.ok + ' payments' });
      if (res.partial && !admin) result.appendChild(el('div', { cls: 'note warn', text: res.partial + ' partial payment(s) will go to the Admin for approval. QC sees them after approval.' }));
      result.appendChild(e2);
      result.appendChild(el('div', { cls: 'actions' }, [sendBtn]));
      sendBtn.addEventListener('click', function () {
        e2.textContent = ''; sendBtn.disabled = true; sendBtn.textContent = 'Uploading…';
        api('submitPayBulk', S.token, lastRows).then(function (r) {
          closeModal();
          toast(r.count + ' payments added (' + r.first + (r.count > 1 ? ' to ' + r.last : '') + ').' +
            ' Each merchandiser has been told to add the product and SKUs.' +
            (r.pendingApproval ? ' ' + r.pendingApproval + ' partial payment(s) sent to the Admin for approval first.' : ''));
          loadPayments();
        }).catch(function (e) { e2.textContent = e.message; sendBtn.disabled = false; sendBtn.textContent = 'Upload again'; });
      });
    }
  }

  // ---------- users ----------
  $('btnAddUser').addEventListener('click', function () { userForm(null); });
  function loadUsers() {
    api('listUsers', S.token).then(function (list) { S.users = list; renderUsers(); loadUnlinked(); }).catch(function (e) { toast(e.message, true); });
  }
  function useText(c) {
    return [c.styles ? fmtN(c.styles) + ' styles' : '', c.payments ? fmtN(c.payments) + ' payments' : '',
      c.handles ? c.handles + ' "Also handles" ' + (c.handles > 1 ? 'entries' : 'entry') : '',
      c.requests ? c.requests + ' pending request' + (c.requests > 1 ? 's' : '') : '',
      c.bulk ? c.bulk + ' pending bulk-import row' + (c.bulk > 1 ? 's' : '') : ''].filter(Boolean).join(', ');
  }
  // names in the data that belong to no user: only the Admin can see those rows until they are linked
  function loadUnlinked() {
    api('getUnlinkedNames', S.token).then(function (list) {
      var box = $('unlinked'); clear(box);
      if (!list.length) return;
      var people = S.users.filter(function (x) { return x.role === 'Merchandiser' || x.role === 'Head'; });
      var guess = function (n) {
        var k = n.toLowerCase();
        var hit = people.filter(function (x) { var m = x.name.toLowerCase(); return m.indexOf(k) >= 0 || k.indexOf(m) >= 0 || m.split(' ').indexOf(k.split(' ')[0]) >= 0; });
        return hit.length === 1 ? hit[0].username : '';
      };
      var rows = list.map(function (it) {
        var sel = el('select', null, [el('option', { value: '', text: '— choose the user —' })].concat(people.map(function (x) {
          return el('option', { value: x.username, text: x.name + ' (' + x.username + ', ' + x.role + ')' }); })));
        sel.value = guess(it.name);
        var go = el('button', { cls: 'btn small', type: 'button', text: 'Link' });
        go.addEventListener('click', function () {
          var who = S.users.find(function (x) { return x.username === sel.value; });
          if (!who) { toast('Choose the user these rows belong to.', true); return; }
          confirmBox('Link "' + it.name + '" to ' + who.name + '?',
            'The merchandiser name "' + it.name + '" will be changed to "' + who.name + '" in ' +
            [it.styles ? fmtN(it.styles) + ' styles' : '', it.payments ? fmtN(it.payments) + ' payments' : ''].filter(Boolean).join(' and ') +
            ', so ' + who.name + ' and their Head can see them. Old remarks keep the old name. This is recorded in the Activity Log.',
            'Link and rename', function () {
              return api('linkMerchName', S.token, it.name, who.username).then(function (r) {
                toast('"' + it.name + '" is now "' + who.name + '": ' + (useText(r) || 'nothing to change') + '.');
                loadUsers(); refreshAfterRename();
              });
            });
        });
        return el('tr', null, [el('td', { text: it.name }),
          el('td', { text: [it.styles ? fmtN(it.styles) + ' styles' : '', it.payments ? fmtN(it.payments) + ' payments' : ''].filter(Boolean).join(' · ') }),
          el('td', null, [sel]), el('td', null, [go])]);
      });
      box.appendChild(el('div', { cls: 'note warn unl' }, [
        el('b', { text: 'Names in the data that are not linked to any user' }),
        el('div', { text: 'Only the Admin can see these rows. Choose the user they belong to and press Link: the rows are renamed to that user\'s Display Name.' }),
        el('table', { cls: 'unltab' }, [el('tbody', null, rows)])]));
    }).catch(function () { /* the list is a helper; ignore errors */ });
  }
  function confirmBox(title, text, okText, run) {
    var btn = el('button', { cls: 'btn', type: 'button', text: okText });
    var err = el('div', { cls: 'error' });
    openModal(el('div', null, [el('h2', { text: title }), el('div', { cls: 'sub', text: text }), err,
      el('div', { cls: 'actions' }, [el('button', { cls: 'btn secondary', type: 'button', text: 'Cancel', onclick: closeModal }), btn])]), true);
    btn.addEventListener('click', function () {
      btn.disabled = true;
      run().then(function () { closeModal(); }).catch(function (e) { err.textContent = e.message; btn.disabled = false; });
    });
  }
  function renderUsers() {
    var tb = $('usersBody'); clear(tb);
    S.users.forEach(function (u) {
      tb.appendChild(el('tr', null, [
        el('td', { text: u.username }), el('td', { text: u.name }), el('td', { text: u.roleLabel || u.role }), el('td', { text: u.team }),
        el('td', { text: (u.alsoHandles || []).join(', ') || '—' }),
        el('td', { text: u.stylesAccess || '' }),
        el('td', { text: (u.paymentsRole === 'Admin' ? 'Full' : (u.paymentsRole || '')) + (u.paymentsRole && ['Off', 'Admin'].indexOf(u.paymentsRole) < 0 ? ' · ' + u.paymentsScope : '') + (u.aiHelper === false ? ' · AI Assistant off' : '') }),
        el('td', { text: (u.active ? 'Active' : 'Inactive') + (u.locked ? ' · Locked' : '') + (u.mustChange ? ' · Must change password' : '') }),
        el('td', { text: u.lastLogin || '—' }),
        S.boot.user.sub && u.role === 'Admin' ? el('td', { cls: 'muted', text: 'Only the Admin can change this account' }) : el('td', null, [
          el('button', { cls: 'btn secondary small', type: 'button', text: 'Edit', onclick: function () { userForm(u); } }), ' ',
          el('button', { cls: 'btn secondary small', type: 'button', text: 'Reset password', onclick: function () { resetPwd(u); } }),
          u.active && u.username !== S.boot.user.username && !(S.boot.user.sub && u.role === 'Admin') ? ' ' : null,
          u.active && u.username !== S.boot.user.username && !(S.boot.user.sub && u.role === 'Admin') ? el('button', { cls: 'btn secondary small', type: 'button', text: 'Act as',
            title: 'Use the app exactly as ' + u.name + ' sees it, without their password', onclick: function () { actAs(u); } }) : null,
          u.role !== 'Admin' && u.role !== 'Audit' && u.active ? ' ' : null,
          u.role !== 'Admin' && u.role !== 'Audit' && u.active ? el('button', { cls: 'btn secondary small', type: 'button', text: 'Resend welcome note', title: 'Replace their pinned welcome note with one showing their current rights',
            onclick: function () { resendWelcome(u); } }) : null
        ])
      ]));
    });
  }
  function userForm(u) {
    var isNew = !u;
    u = u || { username: '', name: '', role: 'Merchandiser', team: 'Woven', active: true };
    var un = el('input', { type: 'text', disabled: !isNew }); un.value = u.username;
    var nm = el('input', { type: 'text' }); nm.value = u.name;
    // changing the Display Name of an existing user: show what will be renamed with it
    var renameNote = el('div', { cls: 'note info hidden' }), rnTimer = null, rnSeq = 0;
    nm.addEventListener('input', function () {
      clearTimeout(rnTimer);
      var v = nm.value.trim().replace(/\s+/g, ' ');
      if (isNew || !v || v === u.name) { renameNote.classList.add('hidden'); return; }
      rnTimer = setTimeout(function () {
        var my = ++rnSeq;
        api('previewUserRename', S.token, u.username, v).then(function (c) {
          if (my !== rnSeq) return;
          renameNote.classList.remove('hidden', 'bad'); renameNote.classList.add('info');
          if (c.clash) { renameNote.classList.remove('info'); renameNote.classList.add('bad'); renameNote.textContent = 'Another user already has the Display Name "' + c.to + '".'; return; }
          var what = useText(c);
          renameNote.textContent = what
            ? 'Saving also renames "' + c.from + '" to "' + c.to + '" in ' + what + '. Old remarks and the log keep the old name.'
            : 'No styles or payments use "' + c.from + '" yet, so only the user is renamed.';
        }).catch(function () { renameNote.classList.add('hidden'); });
      }, 450);
    });
    var adm = function (r) { return r === 'Admin' || r === 'Sub Admin'; };
    // only the Admin gives Admin or Sub Admin roles; a Sub Admin = Admin rights except changing Admin and Sub Admin accounts
    var role = selectOf(S.boot.user.sub ? ['Merchandiser', 'Head', 'QC'] : ['Merchandiser', 'Head', 'QC', 'Audit', 'Sub Admin', 'Admin'], u.roleLabel || u.role);
    var auditNote = el('div', { cls: 'note info hidden', text: 'Audit: read-only, Payments tab only. Sees only Complete payments (every merchandiser and month, cheque details included) and can download them in Excel. No Styles, Approvals, Messages or AI Assistant, and cannot change anything.' });
    var subNote = el('div', { cls: 'note info hidden', text: 'Sub Admin has every Admin right, except that a Sub Admin cannot change, reset or deactivate an Admin or Sub Admin account, and cannot give anyone an Admin or Sub Admin role.' });
    var sAcc = selectOf(['Off', 'View', 'Edit'], u.stylesAccess || (u.role === 'QC' ? 'Off' : 'Edit'));
    // Payments role: Entry enters payments (and bulk upload) -> Merchandiser adds product and SKUs -> QC inspects; View only reads
    var pRole = el('select');
    var fillPRole = function () {
      var r = role.value, cur = pRole.value || (u.paymentsRole && u.paymentsRole !== 'Admin' ? u.paymentsRole : (r === 'QC' ? 'QC' : 'Off'));
      var list = adm(r) ? ['Full (Admin)'] : r === 'QC' ? ['Off', 'QC'] : ['Off', 'View', 'Entry', 'Merchandiser'];
      clear(pRole); list.forEach(function (v) { pRole.appendChild(el('option', { value: v, text: v })); });
      pRole.value = list.indexOf(cur) >= 0 ? cur : list[0];
    };
    var pScope = selectOf(['Own', 'Team', 'All'], u.paymentsScope || (u.role === 'QC' ? 'All' : u.role === 'Head' ? 'Team' : 'Own'));
    var aiBox = el('input', { type: 'checkbox' }); aiBox.checked = u.aiHelper !== false;
    var pRoleNote = el('div', { cls: 'who2' });
    var accWrap = el('div', null, [el('div', { cls: 'grid2' }, [
      field('Styles tab', sAcc), field('Payments role', pRole), field('Payments: whose entries', pScope)]), pRoleNote,
      el('label', { cls: 'checkline' }, [aiBox, 'AI Assistant (step-by-step guidance on how to use the tracker; opens by itself after 3 errors on the same screen)'])]);
    function syncAcc() {
      var r = role.value;
      fillPRole();
      var pr = pRole.value;
      sAcc.disabled = adm(r) || r === 'QC'; pRole.disabled = adm(r);
      pScope.disabled = adm(r) || ['View', 'Merchandiser'].indexOf(pr) < 0;
      if (['Entry', 'QC'].indexOf(pr) >= 0 || adm(r)) pScope.value = 'All';
      subNote.classList.toggle('hidden', r !== 'Sub Admin');
      auditNote.classList.toggle('hidden', r !== 'Audit'); accWrap.classList.toggle('hidden', r === 'Audit');
      pRoleNote.textContent = adm(r) ? '' : {
        Off: 'Payments tab hidden.', View: 'Can open and read payments, but not change them.',
        Entry: 'Enters payments (month, merchandiser, supplier, invoice, amount, cheque, bank, debit) and uploads them in bulk. Sees all payments.',
        Merchandiser: 'Adds the product, SKUs and debit to payments entered with their name; then QC sees them. Usually "Own".',
        QC: 'Inspects every SKU after the merchandiser has saved them (date, Pass/Fail, remark). Gives no debit. Sees all payments.' }[pr] || '';
      if (r === 'QC') sAcc.value = 'Off';
      if (adm(r)) { sAcc.value = 'Edit'; pScope.value = 'All'; }
    }
    pRole.addEventListener('change', syncAcc);
    var team = selectOf(['Woven', 'Knits'], u.team === 'All' ? '' : u.team);
    var act = el('input', { type: 'checkbox' }); act.checked = u.active !== false;
    var others = S.users.filter(function (x) { return x.role !== 'Admin' && x.username !== u.username; });
    var alsoBoxes = others.map(function (x) {
      var c = el('input', { type: 'checkbox', value: x.name }); c.checked = (u.alsoHandles || []).indexOf(x.name) >= 0;
      return { box: c, user: x, label: el('label', { cls: 'checkline' }, [c, x.name + ' (' + x.team + ')']) };
    });
    var alsoWrap = el('div', null, [
      el('label', { text: 'Also handles (this merchandiser can see and update these people\'s styles)' }),
      el('div', { cls: 'checks' }, alsoBoxes.map(function (a) { return a.label; }))
    ]);
    function syncAlso() {
      alsoWrap.classList.toggle('hidden', role.value !== 'Merchandiser');
      alsoBoxes.forEach(function (a) { a.label.classList.toggle('hidden', a.user.team !== team.value); });
    }
    var err = el('div', { cls: 'error' });
    var btn = el('button', { cls: 'btn', type: 'button', text: isNew ? 'Create user' : 'Save' });
    role.addEventListener('change', function () { team.disabled = adm(role.value) || role.value === 'QC' || role.value === 'Audit'; syncAlso(); syncAcc(); });
    team.addEventListener('change', syncAlso);
    team.disabled = adm(role.value) || role.value === 'QC' || role.value === 'Audit';
    syncAlso(); syncAcc();
    openModal(el('div', null, [
      el('h2', { text: isNew ? 'Add user' : 'Edit ' + u.username }),
      el('div', { cls: 'sub', text: 'Display Name links the user to their styles and payments (the Merchandiser column).' }),
      field('Username', un), field('Display Name', nm), renameNote, field('Role', role), subNote, auditNote, field('Team', team), alsoWrap,
      el('div', { cls: 'note info', text: 'Styles tab: Off = hidden, View = can see but not change, Edit = can work. Payments role: Entry enters payments → the Merchandiser adds product and SKUs → QC inspects; View only reads. "Whose entries" (View and Merchandiser): Own = payments with their name, Team = whole team, All = everyone.' }),
      accWrap,
      el('label', { cls: 'checkline' }, [act, 'Active (can sign in)']), err,
      el('div', { cls: 'actions' }, [el('button', { cls: 'btn secondary', type: 'button', text: 'Cancel', onclick: closeModal }), btn])
    ]), true);
    btn.addEventListener('click', function () {
      btn.disabled = true;
      var also = alsoBoxes.filter(function (a) { return a.box.checked && a.user.team === team.value; }).map(function (a) { return a.user.name; });
      api('saveUser', S.token, { username: un.value, name: nm.value, role: role.value, team: team.value, active: act.checked,
        alsoHandles: role.value === 'Merchandiser' ? also : [], isNew: isNew,
        stylesAccess: sAcc.value, paymentsRole: adm(role.value) ? '' : pRole.value, paymentsScope: pScope.value, aiHelper: aiBox.checked })
        .then(function (res) {
          if (res && res.tempPassword) showTemp(un.value, res.tempPassword);
          else { closeModal(); toast('User saved.' + (res && res.renamed && useText(res.renamed) ? ' Renamed in ' + useText(res.renamed) + '.' : '')); if (res && res.renamed) refreshAfterRename(); }
          loadUsers();
        }).catch(function (e) { err.textContent = e.message; btn.disabled = false; });
    });
  }
  function actAs(u) {
    confirmBox('Act as ' + u.name + '?', 'The app will show exactly what ' + u.name + ' (' + (u.roleLabel || u.role) + ') sees, and you can do their work. ' +
      'Everything you do is real and the log shows "' + S.boot.user.name + ' (as ' + u.name + ')". You can read their messages but not send any, ' +
      'and their messages stay unread for them. Press "Stop acting" in the yellow bar to come back.', 'Act as ' + u.name, function () {
      return api('startActAs', S.token, u.username).then(function () { cacheClear(); mwReset(); S.openPay = null; loadApp(); toast('You are now acting as ' + u.name + '.'); });
    });
  }
  $('btnActStop').addEventListener('click', function () {
    var b = $('btnActStop'); b.disabled = true;
    api('stopActAs', S.token).then(function () { cacheClear(); mwReset(); loadApp(); toast('Back to your own account.'); })
      .catch(function (e) { toast(e.message, true); }).then(function () { b.disabled = false; });
  });
  function resendWelcome(u) {
    confirmBox('Resend the welcome note to ' + u.name + '?', 'Their pinned welcome note in Messages is replaced by a new one written from their current rights, and they get a notification.', 'Resend', function () {
      return api('resendWelcome', S.token, u.username).then(function () { toast('Welcome note sent to ' + u.name + '.'); });
    });
  }
  function resetPwd(u) {
    var btn = el('button', { cls: 'btn danger', type: 'button', text: 'Reset password' });
    var err = el('div', { cls: 'error' });
    openModal(el('div', null, [
      el('h2', { text: 'Reset password for ' + u.username + '?' }),
      el('div', { cls: 'sub', text: 'A new temporary password is created. Their old password stops working, and they must choose a new one at the next sign-in. ' + (u.role !== 'Admin' ? 'After that sign-in they get a fresh welcome note and the welcome announcement shows as new.' : '') }),
      err, el('div', { cls: 'actions' }, [el('button', { cls: 'btn secondary', type: 'button', text: 'Cancel', onclick: closeModal }), btn])
    ]), true);
    btn.addEventListener('click', function () {
      btn.disabled = true;
      api('resetPassword', S.token, u.username).then(function (res) { showTemp(u.username, res.tempPassword); loadUsers(); })
        .catch(function (e) { err.textContent = e.message; btn.disabled = false; });
    });
  }
  function showTemp(username, pw) {
    openModal(el('div', null, [
      el('h2', { text: 'Temporary password' }),
      el('div', { cls: 'sub', text: 'Give this to ' + username + ' privately. It is shown only once and is not stored anywhere.' }),
      el('div', { cls: 'temp', text: pw }),
      el('div', { cls: 'actions' }, [el('button', { cls: 'btn', type: 'button', text: 'Done', onclick: closeModal })])
    ]), true);
  }

  // ---------- logs ----------
  $('btnLogReload').addEventListener('click', loadLogs);
  $('logQ').addEventListener('input', renderLogs);
  function loadLogs() {
    clear($('logBody')); $('logBody').appendChild(el('tr', null, [el('td', { cls: 'loading', colspan: '12', text: 'Loading…' })]));
    api('getLogs', S.token, 2000).then(function (list) { S.logs = list; renderLogs(); }).catch(function (e) { toast(e.message, true); });
  }
  function renderLogs() {
    var q = $('logQ').value.trim().toLowerCase();
    var keys = ['Date', 'Day', 'Time', 'User Name', 'Role', 'SR#', 'Style', 'Field', 'Old Value', 'New Value', 'Change Type', 'Reason'];
    var list = S.logs.filter(function (l) { return !q || keys.some(function (k) { return String(l[k] || '').toLowerCase().indexOf(q) >= 0; }); });
    $('logCount').textContent = fmtN(list.length) + ' entries (latest 2,000 shown; full log is in the "Logs" sheet)';
    var tb = $('logBody'); clear(tb);
    var frag = document.createDocumentFragment();
    list.forEach(function (l) {
      frag.appendChild(el('tr', null, keys.map(function (k) {
        return el('td', { cls: (k === 'Reason' || k === 'Old Value' || k === 'New Value') ? 'wrap' : null, text: l[k] || '' });
      })));
    });
    tb.appendChild(frag);
  }

  // ---------- Charts (Admin) — plain HTML bars, follow the filters, click to filter ----------
  var VZ = {
    kpi: [ // stack order from the baseline; colours checked for colour-blind separation (gray = no delivery date)
      { key: 'Overdue', label: 'Overdue', c: '#dc3c3d' }, { key: 'Due Today', label: 'Due today', c: '#f18a59' },
      { key: 'Due', label: 'Due (on time)', c: '#257de0' }, { key: 'Completed', label: 'Completed', c: '#0aac23' },
      { key: 'Pending', label: 'No delivery date / status', c: '#8c8c8c' }, { key: 'Cancelled', label: 'Cancelled', c: '#d9d9d9' }],
    open: {}, measure: 'n', mix: 'category', payMeasure: 'amt'
  };
  try { VZ.open = JSON.parse(localStorage.getItem('ss27_charts') || '{}') || {}; } catch (e) { VZ.open = {}; }
  function kpiKey(k) { return k === 'Delivery Schedule Pending' || k === 'Status Missing' || !k ? 'Pending' : k; }
  function fmtK(n) {
    var a = Math.abs(n);
    return a >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : a >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : a >= 1e4 ? (n / 1e3).toFixed(0) + 'k' : a >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : fmtN(Math.round(n));
  }
  function niceMax(v) { if (v <= 0) return 1; var p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; }
  var vtip = el('div', { cls: 'vtip hidden' }); document.body.appendChild(vtip);
  function tipOn(node, build) {
    node.addEventListener('mouseenter', function () { clear(vtip); vtip.appendChild(build()); vtip.classList.remove('hidden'); });
    node.addEventListener('mousemove', function (e) {
      var w = vtip.offsetWidth, h = vtip.offsetHeight, x = e.clientX + 14, y = e.clientY + 14;
      if (x + w > window.innerWidth - 8) x = e.clientX - w - 14; if (y + h > window.innerHeight - 8) y = e.clientY - h - 14;
      vtip.style.left = x + 'px'; vtip.style.top = y + 'px';
    });
    node.addEventListener('mouseleave', function () { vtip.classList.add('hidden'); });
  }
  function tipBody(title, lines, foot) {   // lines: [colour, label, value]
    return el('div', null, [el('div', { cls: 'vt-h', text: title })].concat(lines.map(function (l) {
      return el('div', { cls: 'vt-r' }, [l[0] ? el('span', { cls: 'sw', style: 'background:' + l[0] }) : el('span', { cls: 'sw none' }), el('span', { cls: 'vt-l', text: l[1] }), el('span', { cls: 'vt-v', text: l[2] })]);
    }), foot ? [el('div', { cls: 'vt-f', text: foot })] : []));
  }
  function legend(keys) {
    return el('div', { cls: 'vlegend' }, keys.map(function (k) { return el('span', null, [el('span', { cls: 'sw', style: 'background:' + k.c }), k.label]); }));
  }
  function card(title, sub, body, tools, wide) {
    return el('div', { cls: 'vcard' + (wide ? ' wide' : '') }, [
      el('div', { cls: 'vhead' }, [el('div', null, [el('h4', { text: title }), el('div', { cls: 'vsub', text: sub })]), tools || null]), body]);
  }
  function seg(opts, cur, onPick) {   // small segmented switch
    return el('div', { cls: 'vseg' }, opts.map(function (o) {
      return el('button', { type: 'button', cls: o[0] === cur ? 'on' : '', text: o[1], onclick: function () { onPick(o[0]); } });
    }));
  }
  // horizontal stacked bars. rows: [{label, vals:{key:n}, sel, onclick, end, tip}]
  function hbars(rows, keys, fmt, opts) {
    opts = opts || {};
    var max = opts.pct ? 1 : Math.max.apply(null, rows.map(function (r) { return keys.reduce(function (s, k) { return s + (r.vals[k.key] || 0); }, 0); }).concat([0])) || 1;
    var box = el('div', { cls: 'hb' + (opts.pct ? ' pct' : '') });
    if (!rows.length) box.appendChild(el('div', { cls: 'np-empty', text: 'Nothing to show for these filters.' }));
    rows.forEach(function (r) {
      var tot = keys.reduce(function (s, k) { return s + (r.vals[k.key] || 0); }, 0);
      var track = el('div', { cls: 'hb-track' });
      keys.forEach(function (k) {
        var v = r.vals[k.key] || 0; if (!v) return;
        track.appendChild(el('span', { cls: 'hb-seg', style: 'width:' + (100 * (opts.pct ? v / (tot || 1) : v / max)) + '%;background:' + k.c }));
      });
      var row = el('div', { cls: 'hb-row' + (r.sel ? ' sel' : '') + (r.onclick ? ' click' : ''), onclick: r.onclick || null }, [
        el('div', { cls: 'hb-lab', title: r.label, text: r.label }), el('div', { cls: 'hb-bar' }, [track]),
        el('div', { cls: 'hb-end', text: r.end != null ? r.end : fmt(tot) })]);
      tipOn(row, function () {
        return tipBody(r.label, keys.filter(function (k) { return r.vals[k.key]; }).map(function (k) {
          return [k.c, k.label, fmt(r.vals[k.key]) + (tot ? '  (' + Math.round(100 * r.vals[k.key] / tot) + '%)' : '')];
        }).concat([[null, 'Total', fmt(tot)]]), r.tip || (r.onclick ? (r.sel ? 'Click to remove the filter' : 'Click to filter') : ''));
      });
      box.appendChild(row);
    });
    return box;
  }
  // vertical stacked columns with a y axis. cols: [{label, vals, sel, onclick, tip}]
  function vbars(cols, keys, fmt) {
    var max = niceMax(Math.max.apply(null, cols.map(function (c) { return keys.reduce(function (s, k) { return s + (c.vals[k.key] || 0); }, 0); }).concat([0])));
    var plot = el('div', { cls: 'vb-plot' });
    [1, 0.75, 0.5, 0.25, 0].forEach(function (f) {
      plot.appendChild(el('div', { cls: 'vb-grid' + (f === 0 ? ' base' : ''), style: 'bottom:' + (f * 100) + '%' }, [el('span', { text: fmt(max * f) })]));
    });
    var colsBox = el('div', { cls: 'vb-cols' });
    if (!cols.length) colsBox.appendChild(el('div', { cls: 'np-empty', text: 'Nothing to show for these filters.' }));
    cols.forEach(function (c) {
      var tot = keys.reduce(function (s, k) { return s + (c.vals[k.key] || 0); }, 0);
      var stack = el('div', { cls: 'vb-stack', style: 'height:' + (100 * tot / max) + '%' });
      keys.forEach(function (k) { var v = c.vals[k.key] || 0; if (v) stack.appendChild(el('span', { style: 'flex:' + v + ' 0 0;background:' + k.c })); });
      var col = el('div', { cls: 'vb-col' + (c.sel ? ' sel' : '') + (c.onclick ? ' click' : ''), onclick: c.onclick || null }, [
        el('div', { cls: 'vb-area' }, [stack]), el('div', { cls: 'vb-x', text: c.label })]);
      tipOn(col, function () {
        return tipBody(c.title || c.label, keys.filter(function (k) { return c.vals[k.key]; }).map(function (k) { return [k.c, k.label, fmt(c.vals[k.key])]; })
          .concat(keys.length > 1 ? [[null, 'Total', fmt(tot)]] : []).concat(c.extra || []), c.tip || (c.onclick ? (c.sel ? 'Click to remove the filter' : 'Click to filter') : ''));
      });
      colsBox.appendChild(col);
    });
    plot.appendChild(colsBox);
    return plot;
  }
  function chartToggle(which, btn, panel, render) {
    var set = function (on) {
      VZ.open[which] = on; try { localStorage.setItem('ss27_charts', JSON.stringify(VZ.open)); } catch (e) { }
      btn.textContent = on ? '▲ Hide charts' : '▼ Show charts'; btn.classList.toggle('on', on);
      panel.classList.toggle('hidden', !on); if (on) render(); else clear(panel);
      if (which === 'styles') setTimeout(fitTable, 50);
    };
    btn.addEventListener('click', function () { set(!VZ.open[which]); });
    return set;
  }
  function pickFilter(id, v, isText) {   // set (or clear when already set) a filter control and let its own handler run
    var n = $(id); n.value = n.value === v ? '' : v; n.dispatchEvent(new Event(isText ? 'input' : 'change'));
  }

  // ----- Styles charts
  function renderStyleCharts() {
    var p = $('styleCharts'); if (!isAdmin() || !VZ.open.styles) return;
    clear(p);
    var qty = VZ.measure === 'q', val = function (r) { return qty ? (r.qty || 0) : 1; };
    var fmt = qty ? fmtK : function (n) { return fmtN(Math.round(n)); };
    var unit = qty ? 'PO Qty' : 'styles';
    var add = function (m, k, r) { m[k] = (m[k] || 0) + val(r); };
    var byKpi = function (list) { var m = {}; list.forEach(function (r) { add(m, kpiKey(r.kpi), r); }); return m; };
    var tools = seg([['n', 'Styles'], ['q', 'PO Qty']], VZ.measure, function (v) { VZ.measure = v; renderStyleCharts(); });
    p.appendChild(el('div', { cls: 'vtop' }, [legend(VZ.kpi), el('div', { cls: 'vtop-r' }, [el('span', { cls: 'vsub', text: 'Measure' }), tools])]));
    var grid = el('div', { cls: 'vgrid' }); p.appendChild(grid);
    // 1. pipeline: every step in process order
    var base = filtered('status');
    var steps = S.boot.steps;
    grid.appendChild(card('Process flow pipeline', 'Where the ' + unit + ' are now, in process order', hbars(steps.map(function (st) {
      return { label: st, vals: byKpi(base.filter(function (r) { return r.status === st; })), sel: S.filters.status === st, onclick: function () { pickFilter('fstatus', st); } };
    }).filter(function (r) { return Object.keys(r.vals).length; }), VZ.kpi, fmt)));
    // 2. launch month by KPI
    var lb = filtered('launch');
    var months = S.boot.options.launch.filter(function (m) { return lb.some(function (r) { return r.launch === m; }); });
    grid.appendChild(card('Launch month by KPI', 'Which launch is at risk', vbars(months.map(function (m) {
      var list = lb.filter(function (r) { return r.launch === m; });
      return { label: m, vals: byKpi(list), sel: S.filters.launch === m, onclick: function () { pickFilter('flaunch', m); } };
    }), VZ.kpi, fmt)));
    // 3. upcoming deliveries by week (open styles with a date)
    var rows = filtered(), today = new Date(); today.setHours(0, 0, 0, 0);
    var mon = new Date(today); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
    var weeks = [];
    for (var i = 0; i < 8; i++) { var a = new Date(mon); a.setDate(a.getDate() + 7 * i); weeks.push(a); }
    var open = rows.filter(function (r) { var k = kpiKey(r.kpi); return k !== 'Completed' && k !== 'Cancelled' && /^\d{4}-\d{2}-\d{2}$/.test(r.delivery); });
    var noDate = rows.filter(function (r) { var k = kpiKey(r.kpi); return k !== 'Completed' && k !== 'Cancelled' && !/^\d{4}-\d{2}-\d{2}$/.test(r.delivery); });
    var dOf = function (r) { var d = new Date(r.delivery + 'T00:00:00'); return d; };
    var dd = function (d) { return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }); };
    var KW = [{ key: 'past', label: 'Date already passed', c: '#dc3c3d' }, { key: 'wk', label: 'Due in the week', c: '#257de0' }, { key: 'later', label: 'Later', c: '#84b9f3' }];
    var colsD = [];
    var past = open.filter(function (r) { return dOf(r) < mon; });
    colsD.push({ label: 'Date passed', title: 'Delivery date before this week', vals: { past: past.reduce(function (s, r) { return s + val(r); }, 0) },
      extra: past.length ? [[null, 'Styles', fmtN(past.length)]] : [] });
    weeks.forEach(function (w, i) {
      var e = new Date(w); e.setDate(e.getDate() + 7);
      var list = open.filter(function (r) { var d = dOf(r); return d >= w && d < e; });
      var last = new Date(e); last.setDate(last.getDate() - 1);
      colsD.push({ label: i === 0 ? 'This week' : 'Wk of ' + dd(w), title: 'Week ' + dd(w) + ' – ' + dd(last), vals: { wk: list.reduce(function (s, r) { return s + val(r); }, 0) },
        extra: qty ? [[null, 'Styles', fmtN(list.length)]] : [[null, 'PO Qty', fmtK(list.reduce(function (s, r) { return s + (r.qty || 0); }, 0))]] });
    });
    var endW = new Date(weeks[7]); endW.setDate(endW.getDate() + 7);
    var later = open.filter(function (r) { return dOf(r) >= endW; });
    colsD.push({ label: 'Later', title: 'After ' + dd(new Date(endW.getTime() - 86400000)), vals: { later: later.reduce(function (s, r) { return s + val(r); }, 0) } });
    grid.appendChild(card('Upcoming deliveries', 'Open ' + unit + ' by delivery week' + (noDate.length ? ' · ' + fmtN(noDate.length) + ' open styles have no delivery date' : ''),
      el('div', null, [legend(KW), vbars(colsD, KW, fmt)]), null, true));
    // 4. merchandiser load
    var mb = filtered('merch');
    var merchs = uniq(mb.map(function (r) { return r.merch; }));
    var mrows = merchs.map(function (m) {
      var v = byKpi(mb.filter(function (r) { return r.merch === m; })); delete v.Cancelled;
      return { label: m, vals: v, sel: S.filters.merch === m, onclick: function () { pickFilter('fmerch', m); } };
    }).filter(function (r) { return Object.keys(r.vals).length; })
      .sort(function (a, b) { return (b.vals.Overdue || 0) - (a.vals.Overdue || 0) || b.label.localeCompare(a.label) * -1; });
    grid.appendChild(card('Merchandiser load', 'Active ' + unit + ' per merchandiser, most overdue first (cancelled left out)', hbars(mrows, VZ.kpi, fmt)));
    // 5. mix
    var mixKeys = { category: ['category', 'Category', 'origin'], origin: ['origin', 'Origin', 'origin'], gender: ['gender', 'Gender'], factory: ['factory', 'Factory'] };
    var mk = mixKeys[VZ.mix];
    var mixBase = VZ.mix === 'origin' ? filtered('origin') : rows;
    var m = {}; mixBase.forEach(function (r) { var k = r[mk[0]] || '(blank)'; m[k] = (m[k] || 0) + val(r); });
    var all = Object.keys(m).sort(function (a, b) { return m[b] - m[a]; });
    var top = all.slice(0, 10), rest = all.slice(10);
    var mixRows = top.map(function (k) {
      var click = VZ.mix === 'origin' && k !== '(blank)' ? function () { pickFilter('forigin', k); } : VZ.mix === 'factory' && k !== '(blank)' ? function () { pickFilter('fq', k.toLowerCase() === $('fq').value.toLowerCase() ? $('fq').value : k, true); } : null;
      return { label: k, vals: { v: m[k] }, onclick: click, sel: (VZ.mix === 'origin' && S.filters.origin === k) || (VZ.mix === 'factory' && S.filters.q === k.toLowerCase()) };
    });
    if (rest.length) mixRows.push({ label: 'Other (' + rest.length + ')', vals: { v: rest.reduce(function (s, k) { return s + m[k]; }, 0) } });
    var mixTot = all.reduce(function (s, k) { return s + m[k]; }, 0);
    mixRows.forEach(function (r) { r.end = fmt(r.vals.v) + ' · ' + Math.round(100 * r.vals.v / (mixTot || 1)) + '%'; });
    grid.appendChild(card('Mix', 'Share of ' + unit + ' by ' + mk[1].toLowerCase() + (all.length > 10 ? ' (top 10)' : ''),
      hbars(mixRows, [{ key: 'v', label: unit === 'styles' ? 'Styles' : 'PO Qty', c: '#257de0' }], fmt, { wideEnd: true }),
      seg([['category', 'Category'], ['origin', 'Origin'], ['gender', 'Gender'], ['factory', 'Factory']], VZ.mix, function (v) { VZ.mix = v; renderStyleCharts(); })));
  }

  // ----- Payments charts
  function renderPayCharts() {
    var p = $('payCharts'); if (!isAdmin() || !VZ.open.pay || !S.pay) return;
    clear(p);
    var rows = payFiltered();
    var num = function (v) { return Number(v) || 0; };
    var PK = [{ key: 'net', label: 'Net (amount less debit)', c: '#257de0' }, { key: 'deb', label: 'Debit', c: '#f47230' }];
    var grid = el('div', { cls: 'vgrid' }); p.appendChild(grid);
    // 1. by month
    var mb = payFiltered('month');
    var months = uniq(mb.map(function (r) { return r.month; })).sort();
    grid.appendChild(card('Payments by month', 'Amount = net + debit, in PKR', el('div', null, [legend(PK), vbars(months.map(function (mo) {
      var list = mb.filter(function (r) { return r.month === mo; });
      var amt = list.reduce(function (s, r) { return s + num(r.amount); }, 0), deb = list.reduce(function (s, r) { return s + num(r.totalDebit); }, 0);
      return { label: monthLabel(mo).replace(/-(\d\d)$/, " '$1"), title: monthLabel(mo), vals: { net: amt - deb, deb: deb },
        extra: [[null, 'Amount', fmtK(amt)], [null, 'Debit %', amt ? (100 * deb / amt).toFixed(1) + '%' : '—'], [null, 'Payments', fmtN(list.length)]],
        sel: S.pf.month === mo, onclick: function () { pickFilter('pmonth', mo); } };
    }), PK, fmtK)])));
    // 2. top suppliers
    var sup = {};
    rows.forEach(function (r) { var k = r.supplier || '(blank)'; sup[k] = sup[k] || { amt: 0, deb: 0, n: 0 }; sup[k].amt += num(r.amount); sup[k].deb += num(r.totalDebit); sup[k].n++; });
    var sk = Object.keys(sup).sort(function (a, b) { return sup[b].amt - sup[a].amt; });
    grid.appendChild(card('Top suppliers', 'By amount (top 10), with the share debited', hbars(sk.slice(0, 10).map(function (k) {
      var s = sup[k];
      return { label: k, vals: { net: s.amt - s.deb, deb: s.deb }, end: fmtK(s.amt) + ' · ' + (s.amt ? (100 * s.deb / s.amt).toFixed(1) : '0') + '% debit',
        sel: S.pf.q === k.toLowerCase(), onclick: k === '(blank)' ? null : function () { pickFilter('pq', S.pf.q === k.toLowerCase() ? $('pq').value : k, true); } };
    }), PK, fmtK)));
    // 3. status
    var sb = payFiltered('status');
    var STK = [{ key: 'Pending Approval', label: 'Pending approval', c: '#b7d6f9' }, { key: 'Pending Merchandiser', label: 'Pending merchandiser', c: '#84b9f3' }, { key: 'Pending QC', label: 'Pending QC', c: '#519ced' },
      { key: 'Pending DN', label: 'Pending DN', c: '#1b64be' }, { key: 'Complete', label: 'Complete', c: '#0aac23' }];
    var amtMode = VZ.payMeasure === 'amt';
    grid.appendChild(card('Payment status', 'Where the payments stand' + (amtMode ? ' (PKR)' : ' (count)'), hbars(STK.map(function (k) {
      var list = sb.filter(function (r) { return r.status === k.key; });
      var v = {}; v[k.key] = amtMode ? list.reduce(function (s, r) { return s + num(r.amount); }, 0) : list.length;
      return { label: k.label, vals: v, end: (amtMode ? fmtK(v[k.key]) + ' · ' : '') + fmtN(list.length) + ' payments', sel: S.pf.status === k.key,
        onclick: list.length || S.pf.status === k.key ? function () { pickFilter('pstatus', k.key); } : null };
    }), STK, amtMode ? fmtK : fmtN),
      seg([['amt', 'Amount'], ['n', 'Count']], VZ.payMeasure, function (v) { VZ.payMeasure = v; renderPayCharts(); })));
    // 4. QC quality by supplier
    var QK = [{ key: 'fail', label: 'Fail', c: '#dc3c3d' }, { key: 'pass', label: 'Pass', c: '#257de0' }, { key: 'none', label: 'Not inspected yet', c: '#d9d9d9' }];
    var q = {};
    rows.forEach(function (r) {
      var k = r.supplier || '(blank)'; q[k] = q[k] || { fail: 0, pass: 0, none: 0 };
      (r.lines || []).forEach(function (l) { if (l.result === 'Fail') q[k].fail++; else if (l.result === 'Pass') q[k].pass++; else q[k].none++; });
    });
    var qk = Object.keys(q).filter(function (k) { return q[k].fail + q[k].pass > 0; })
      .sort(function (a, b) { return q[b].fail - q[a].fail || (q[b].fail + q[b].pass) - (q[a].fail + q[a].pass); }).slice(0, 10);
    grid.appendChild(card('QC quality by supplier', 'SKU lines inspected; most failed lines first (top 10)', el('div', null, [legend(QK), hbars(qk.map(function (k) {
      var s = q[k], ins = s.fail + s.pass;
      return { label: k, vals: s, end: 'Fail ' + Math.round(100 * s.fail / ins) + '% · ' + fmtN(ins) + (ins === 1 ? ' line' : ' lines'),
        sel: S.pf.q === k.toLowerCase(), onclick: k === '(blank)' ? null : function () { pickFilter('pq', S.pf.q === k.toLowerCase() ? $('pq').value : k, true); } };
    }), QK, function (n) { return fmtN(n) + (n === 1 ? ' line' : ' lines'); }, { pct: true })])));
  }

  var setStyleCharts = chartToggle('styles', $('btnCharts'), $('styleCharts'), renderStyleCharts);
  var setPayCharts = chartToggle('pay', $('btnPayCharts'), $('payCharts'), renderPayCharts);

  // ---------- AI Activity (Admin) ----------
  var AIA = { rows: [], f: { q: '', period: '', user: '', type: '', screen: '' } };
  function aiTypeCls(t) { return /^Failed/.test(t) ? 'fail' : t === 'Sent to Admin' ? 'sent' : t === 'Opened by itself' ? 'auto' : ''; }
  function aiScreenOf(r) {
    var tab = r.tab ? r.tab.charAt(0).toUpperCase() + r.tab.slice(1) : '';
    return (tab && r.screen ? tab + ' · ' + r.screen : tab || r.screen || '—');
  }
  function loadAiAct() {
    clear($('aiBody')); $('aiBody').appendChild(el('tr', null, [el('td', { cls: 'loading', colspan: '9', text: 'Loading…' })]));
    api('getAiActivity', S.token).then(function (d) {
      AIA.rows = d.rows;
      AIA.rows.forEach(function (r) { r.scr = aiScreenOf(r); });
      var off = $('aiOff');
      off.textContent = d.switchedOff.length ? 'AI Assistant is switched off for: ' + d.switchedOff.join(', ') + '. Turn it on in Users → Edit.' : '';
      off.classList.toggle('hidden', !d.switchedOff.length);
      aiBuildFilters(); renderAiAct();
    }).catch(function (e) { toast(e.message, true); });
  }
  function aiBuildFilters() {
    fillSelect($('aiUser'), 'All users', uniq(AIA.rows.map(function (r) { return r.name; })).sort());
    fillSelect($('aiType'), 'All types', ['Question', 'Opened by itself', 'Sent to Admin', 'Failed']);
    fillSelect($('aiScreen'), 'All screens', uniq(AIA.rows.map(function (r) { return r.scr; })).sort());
    $('aiPeriod').value = AIA.f.period; $('aiUser').value = AIA.f.user; $('aiType').value = AIA.f.type; $('aiScreen').value = AIA.f.screen;
  }
  function aiFiltered(skip) {
    var f = Object.assign({}, AIA.f); if (skip) f[skip] = '';
    var from = f.period === '' ? 0 : new Date(new Date().toDateString()).getTime() - Number(f.period) * 86400000;
    var q = f.q.toLowerCase();
    return AIA.rows.filter(function (r) {
      if (from && r.at < from) return false;
      if (f.user && r.name !== f.user) return false;
      if (f.type && (f.type === 'Failed' ? !/^Failed/.test(r.type) : r.type !== f.type)) return false;
      if (f.screen && r.scr !== f.screen) return false;
      if (q && (r.question + ' ' + r.answer + ' ' + r.errors + ' ' + r.note).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  function setAiFilter(k, v) { AIA.f[k] = AIA.f[k] === v ? '' : v; aiBuildFilters(); renderAiAct(); }
  function renderAiAct() {
    var rows = aiFiltered();
    var f = AIA.f, per = { '0': 'today', '7': 'last 7 days', '30': 'last 30 days' };
    var on = [per[f.period], f.user, f.type, f.screen, f.q ? 'search "' + f.q + '"' : ''].filter(Boolean);
    $('aiFilterNote').textContent = on.length ? 'Figures for: ' + on.join(' · ') : '';
    // tiles
    var t = $('aiTiles'); clear(t);
    var cnt = function (fn) { return rows.filter(fn).length; };
    var ok = rows.filter(function (r) { return r.type === 'Question' || r.type === 'Opened by itself'; });
    var avg = ok.length ? ok.reduce(function (s, r) { return s + r.secs; }, 0) / ok.length : 0;
    var people = uniq(rows.map(function (r) { return r.name; })).length;
    [['All activity', rows.length, '', '', function () { setAiFilter('type', ''); }],
     ['Questions', cnt(function (r) { return r.type === 'Question'; }), '', 'asked by users', function () { setAiFilter('type', 'Question'); }],
     ['Opened by itself', cnt(function (r) { return r.type === 'Opened by itself'; }), 'warn', 'after 3 errors', function () { setAiFilter('type', 'Opened by itself'); }],
     ['Sent to Admin', cnt(function (r) { return r.type === 'Sent to Admin'; }), '', 'still stuck', function () { setAiFilter('type', 'Sent to Admin'); }],
     ['Failed', cnt(function (r) { return /^Failed/.test(r.type); }), 'bad', 'no answer (busy)', function () { setAiFilter('type', 'Failed'); }],
     ['Users', people, '', 'who used it', null],
     ['Average answer', avg ? avg.toFixed(1) + ' s' : '—', '', 'time to answer', null]
    ].forEach(function (x) {
      t.appendChild(el('div', { cls: 'tile ' + x[2] + (x[4] && AIA.f.type && x[0].indexOf(AIA.f.type) === 0 ? ' sel' : ''), onclick: x[4] || null, style: x[4] ? null : 'cursor:default' }, [
        el('div', { cls: 'k', text: x[0] }), el('div', { cls: 'v', text: typeof x[1] === 'number' ? fmtN(x[1]) : x[1] }), el('div', { cls: 's', text: x[3] })]));
    });
    // rankings: who uses it most, where people get stuck
    var rk = $('aiRank'); clear(rk);
    var rank = function (title, list, key, filterKey) {
      var m = {}; list.forEach(function (r) { m[r[key]] = (m[r[key]] || 0) + 1; });
      var top = Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 5);
      var max = top.length ? top[0][1] : 1;
      var box = el('div', { cls: 'rk' }, [el('h4', { text: title })]);
      if (!top.length) box.appendChild(el('div', { cls: 'np-empty', text: 'Nothing yet.' }));
      top.forEach(function (x) {
        box.appendChild(el('div', { cls: 'rr' + (AIA.f[filterKey] === x[0] ? ' on' : ''), title: 'Click to filter', onclick: function () { setAiFilter(filterKey, x[0]); } }, [
          el('span', { cls: 'rn', text: x[0] }), el('span', { cls: 'rbar', style: 'width:' + Math.round(80 * x[1] / max) + 'px' }), el('span', { cls: 'rc', text: String(x[1]) })]));
      });
      rk.appendChild(box);
    };
    rank('Who uses it most', aiFiltered('user'), 'name', 'user');
    rank('Screens with the most questions', aiFiltered('screen'), 'scr', 'screen');
    rank('Stuck most (opened by itself or sent to Admin)', aiFiltered('user').filter(function (r) { return r.type === 'Opened by itself' || r.type === 'Sent to Admin'; }), 'name', 'user');
    // table
    $('aiCount').textContent = 'Showing ' + fmtN(rows.length) + ' of ' + fmtN(AIA.rows.length) + ' entries · click a row for the full question and answer';
    var tb = $('aiBody'); clear(tb);
    var frag = document.createDocumentFragment();
    if (!rows.length) frag.appendChild(el('tr', null, [el('td', { colspan: '9', cls: 'loading', text: AIA.rows.length ? 'Nothing matches the filters.' : 'No AI Assistant activity yet.' })]));
    rows.forEach(function (r) {
      var d = new Date(r.at);
      frag.appendChild(el('tr', { onclick: function () { aiDetail(r); } }, [
        el('td', { text: d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-') }),
        el('td', { text: d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) }),
        el('td', { text: r.name }), el('td', { text: r.role }),
        el('td', null, [el('span', { cls: 'aitype ' + aiTypeCls(r.type), text: r.type })]),
        el('td', { cls: 'clip', title: r.scr, text: r.scr }),
        el('td', { cls: 'clip', title: r.question, text: r.question || (r.errors ? '(error) ' + r.errors : '') }),
        el('td', { cls: 'clip', title: r.answer, text: r.answer }),
        el('td', { cls: 'num', text: r.secs ? r.secs.toFixed(1) : '' })]));
    });
    tb.appendChild(frag);
  }
  function aiDetail(r) {
    var part = function (label, text, cls) { return text ? [el('div', { cls: 'lbl', text: label }), el('div', { cls: 'box' + (cls ? ' ' + cls : ''), text: text })] : []; };
    var msgBtn = el('button', { cls: 'btn', type: 'button', text: 'Message ' + r.name, onclick: function () { MSGS.want = r.username; closeModal(); setTimeout(function () { openTab('messages'); }, 250); } });
    openModal(el('div', { cls: 'aidet' }, [
      el('h2', { text: r.type + ' · ' + r.name }),
      el('div', { cls: 'sub', text: new Date(r.at).toLocaleString('en-GB') + ' · ' + r.role + ' · ' + r.scr + (r.model ? ' · ' + r.model : '') + (r.secs ? ' · ' + r.secs.toFixed(1) + ' s' : '') })]
      .concat(part('Errors on the screen', r.errors ? r.errors.split(' | ').join('\n') : '', 'err'), part('Question', r.question),
        part(/^Failed/.test(r.type) ? 'Why it failed' : 'AI answer', r.answer), part('Message to the Admin', r.note),
        [el('div', { cls: 'note info', style: 'margin-top:12px', text: 'Amounts, cheque numbers and supplier names were masked before the question was sent to the AI.' }),
         el('div', { cls: 'actions' }, [el('button', { cls: 'btn secondary', type: 'button', text: 'Close', onclick: closeModal }), msgBtn])])), true);
  }
  $('aiQ').addEventListener('input', function () { AIA.f.q = $('aiQ').value.trim(); renderAiAct(); });
  [['aiPeriod', 'period'], ['aiUser', 'user'], ['aiType', 'type'], ['aiScreen', 'screen']].forEach(function (x) {
    $(x[0]).addEventListener('change', function () { AIA.f[x[1]] = $(x[0]).value; renderAiAct(); });
  });
  $('aiClear').addEventListener('click', function () { AIA.f = { q: '', period: '', user: '', type: '', screen: '' }; $('aiQ').value = ''; aiBuildFilters(); renderAiAct(); });
  $('aiReload').addEventListener('click', loadAiAct);

  // ---------- start ----------
  S.season = recall('season') || '';
  api('getPublicSeason').then(function (cs) {   // the sign-in page shows the Current season
    if (cs && cs.code) { $('loginTitle').textContent = cs.code + ' Style Tracker'; if (!S.boot) document.title = cs.code + ' Style Tracker'; }
  }).catch(function () {});
  // Supabase: the sign-in is kept by Supabase in this browser
  Bridge.onSignedOut = function (msg) { toLogin(msg); };
  // Supabase: a tab shows its last data at once; when the fresh copy differs, show that too (not while a dialog is open)
  Bridge.onFresh = function (fn) {
    if ($('modalRoot').children.length) return;
    var m = { getPayments: ['payments', loadPayments], listRequests: ['approvals', loadRequests], getMessageThreads: ['messages', loadThreads],
      listUsers: ['users', loadUsers], getLogs: ['logs', loadLogs], getAiActivity: ['aiact', loadAiAct] }[fn];
    if (m && curTab() === m[0]) m[1]();
  };
  Bridge.start().then(function (st) {
    if (st === 'app') { S.token = 'supabase'; loadApp(); }
    else if (st === 'pwd') { S.token = 'supabase'; showPwd(true); }
    else toLogin(st && st !== 'login' ? st : '');
  });
})();
