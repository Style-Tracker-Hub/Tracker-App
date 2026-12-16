// Style Tracker: shared parts (connection, sign-in, lists, small screen helpers).
// Every change goes through a database function; the database checks the rights again.
'use strict';

var CFG = window.TRACKER_CONFIG;
var sb = supabase.createClient(CFG.supabaseUrl, CFG.publishableKey, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'style-tracker-auth' }
});

var App = {
  me: null,          // from session_start
  season: null,      // selected season id
  lists: { seasons: [], teams: [], steps: [], factories: [], people: [], rules: [], settings: {} },
  tabs: {},          // tab name -> { show(), refresh() }
  current: null
};

// ---------- small helpers ----------
function $(id) { return document.getElementById(id); }
function h(tag, attrs) {
  var el = document.createElement(tag);
  if (attrs) Object.keys(attrs).forEach(function (k) {
    var v = attrs[k];
    if (v == null || v === false) return;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  });
  for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
  return el;
}
function add(el, c) {
  if (c == null || c === false) return;
  if (Array.isArray(c)) { c.forEach(function (x) { add(el, x); }); return; }
  el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
}
function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(d) {   // 2026-09-07 -> 07-Sep-2026
  if (!d) return '';
  var p = String(d).slice(0, 10).split('-');
  return p.length === 3 ? p[2] + '-' + MONTHS[+p[1] - 1] + '-' + p[0] : String(d);
}
function fmtMonth(d) { if (!d) return ''; var p = String(d).split('-'); return MONTHS[+p[1] - 1] + '-' + p[0]; }
function fmtTime(ts) {
  if (!ts) return '';
  var d = new Date(ts);
  return d.toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '');
}
function fmtNum(n) { return n == null || n === '' ? '' : Number(n).toLocaleString('en-US'); }
function fmtAmt(n) { return n == null || n === '' ? '' : Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function todayKarachi() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }); }
function words(s) { return String(s || '').replace(/_/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }
function pillClass(s) { return String(s || '').replace(/[^A-Za-z]/g, ''); }
function pill(text, cls) { return h('span', { class: 'pill ' + (cls || pillClass(text)), text: text }); }

function toast(msg, bad) {
  var t = $('toast');
  t.textContent = msg; t.className = bad ? 'bad' : '';
  clearTimeout(toast._t); toast._t = setTimeout(function () { t.className = 'hidden'; }, bad ? 7000 : 3500);
}
function errText(e) {
  if (!e) return 'Something went wrong.';
  var m = e.message || e.error || String(e);
  return m.replace(/^.*?ERROR:\s*/, '');
}

// ---------- modal ----------
function openModal(title, sub, body, opts) {
  opts = opts || {};
  var ov = h('div', { class: 'overlay' });
  var box = h('div', { class: 'modal ' + (opts.size || '') },
    h('h2', { text: title }), sub ? h('div', { class: 'sub', text: sub }) : null, body);
  ov.appendChild(box);
  ov.addEventListener('mousedown', function (e) { if (e.target === ov && !opts.sticky) closeModal(ov); });
  document.body.appendChild(ov);
  ov.close = function () { closeModal(ov); };
  return ov;
}
function closeModal(ov) {
  var all = document.querySelectorAll('.overlay');
  ov = ov || all[all.length - 1];
  if (!ov) return;
  ov.classList.add('closing');
  setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 180);
}
function confirmBox(title, text, okText, needNote) {
  return new Promise(function (resolve) {
    var note = needNote ? h('textarea', { placeholder: needNote }) : null;
    var err = h('div', { class: 'error' });
    var ov = openModal(title, text, h('div', null, note ? h('label', { text: needNote }) : null, note, err,
      h('div', { class: 'actions' },
        h('button', { class: 'btn secondary', type: 'button', text: 'Cancel', onclick: function () { ov.close(); resolve(null); } }),
        h('button', { class: 'btn', type: 'button', text: okText || 'OK', onclick: function () {
          if (note && note.value.trim().length < 5) { err.textContent = 'Please write a few words.'; return; }
          ov.close(); resolve(note ? note.value.trim() : true);
        } }))), { size: 'narrow' });
  });
}
function showTemp(title, who, temp) {
  var ov = openModal(title, 'Give this temporary password to ' + who + ' in person or by phone. It is shown only once. ' +
    'They must change it at the first sign-in.', h('div', null, h('div', { class: 'temp', text: temp }),
    h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', text: 'Done', onclick: function () { ov.close(); } }))),
    { size: 'narrow', sticky: true });
}

// ---------- calls ----------
async function rpc(fn, args) {
  var r = await sb.rpc(fn, args || {});
  if (r.error) throw r.error;
  return r.data;
}
// reads every row (PostgREST gives at most 1000 per call)
async function selectAll(build) {
  var out = [], size = 1000;
  for (var from = 0; ; from += size) {
    var r = await build().range(from, from + size - 1);
    if (r.error) throw r.error;
    out = out.concat(r.data || []);
    if (!r.data || r.data.length < size) break;
  }
  return out;
}
async function callFunction(name, body, withAuth) {
  var headers = { 'Content-Type': 'application/json', apikey: CFG.publishableKey };
  if (withAuth) {
    var s = (await sb.auth.getSession()).data.session;
    if (s) headers.Authorization = 'Bearer ' + s.access_token;
  }
  var res = await fetch(CFG.supabaseUrl + '/functions/v1/' + name, { method: 'POST', headers: headers, body: JSON.stringify(body) });
  var data = {};
  try { data = await res.json(); } catch (e) { data = { error: 'The server did not answer. Try again.' }; }
  if (!res.ok || data.error) throw new Error(data.error || data.message || ('Error ' + res.status));
  return data;
}

// ---------- lists ----------
async function loadLists() {
  var L = App.lists;
  var r = await Promise.all([
    sb.from('seasons').select('*').order('id'),
    sb.from('teams').select('*').order('id'),
    sb.from('process_steps').select('*').order('sort_order'),
    sb.from('factories').select('*').order('name'),
    selectAll(function () { return sb.from('people').select('*').order('display_name'); }),
    sb.from('approval_rules').select('*').order('label'),
    sb.from('app_settings').select('*')
  ]);
  [0, 1, 2, 3, 5, 6].forEach(function (i) { if (r[i].error) throw r[i].error; });
  L.seasons = r[0].data; L.teams = r[1].data; L.steps = r[2].data; L.factories = r[3].data;
  L.people = r[4]; L.rules = r[5].data;
  L.settings = {}; r[6].data.forEach(function (s) { L.settings[s.key] = s.value; });
}
function person(id) { return App.lists.people.find(function (p) { return p.id === id; }); }
function nameOf(id) { var p = person(id); return p ? p.display_name : ''; }
function teamName(id) { var t = App.lists.teams.find(function (x) { return x.id === id; }); return t ? t.name : ''; }
function stepOf(id) { return App.lists.steps.find(function (s) { return s.id === id; }); }
function factoryName(id) { var f = App.lists.factories.find(function (x) { return x.id === id; }); return f ? f.name : ''; }
function seasonCode(id) { var s = App.lists.seasons.find(function (x) { return x.id === id; }); return s ? s.code : ''; }
function isAdmin() { return App.me && App.me.is_admin; }
function seasonOpen() {
  var s = App.lists.seasons.find(function (x) { return x.id === App.season; });
  return !s || s.status === 'open' || isAdmin();
}
function options(list, value, blank) {
  var out = blank != null ? [h('option', { value: '', text: blank })] : [];
  list.forEach(function (o) { out.push(h('option', { value: o.v, text: o.t, selected: String(o.v) === String(value == null ? '' : value) })); });
  return out;
}

// ---------- tables ----------
// cols: [{k, t, num, get(row), cls}] ; returns {el, render(rows)}
function makeTable(cols, onRow, opts) {
  opts = opts || {};
  var sortKey = opts.sort || null, asc = opts.asc !== false, page = 0, perPage = opts.perPage || 200, rows = [];
  var wrap = h('div', { class: 'tablewrap' });
  var pager = h('div', { class: 'pager' });
  function val(c, r) { return c.get ? c.get(r) : r[c.k]; }
  function sortVal(c, r) { var v = c.sortGet ? c.sortGet(r) : val(c, r); if (v && v.nodeType) v = v.textContent; return v; }
  function draw() {
    var data = rows.slice();
    if (sortKey) {
      var c = cols.find(function (x) { return x.k === sortKey; });
      data.sort(function (a, b) {
        var x = sortVal(c, a), y = sortVal(c, b);
        if (x == null || x === '') return 1; if (y == null || y === '') return -1;
        var n = (typeof x === 'number' && typeof y === 'number') ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
        return asc ? n : -n;
      });
    }
    var pages = Math.max(1, Math.ceil(data.length / perPage));
    if (page >= pages) page = pages - 1;
    var shown = data.slice(page * perPage, (page + 1) * perPage);
    var thead = h('tr', null, cols.map(function (c) {
      return h('th', { class: c.num ? 'num' : '', onclick: function () { if (sortKey === c.k) asc = !asc; else { sortKey = c.k; asc = true; } draw(); } },
        c.t, h('span', { class: 'sarr' + (sortKey === c.k ? ' on' : ''), text: sortKey === c.k ? (asc ? '▲' : '▼') : '↕' }));
    }));
    var tbody = h('tbody');
    if (!shown.length) tbody.appendChild(h('tr', null, h('td', { colspan: cols.length, class: 'muted', text: opts.empty || 'Nothing to show.' })));
    shown.forEach(function (r) {
      var tr = h('tr', { onclick: onRow ? function (e) { if (!e.target.closest('button,input,a')) onRow(r); } : null },
        cols.map(function (c) {
          var v = val(c, r);
          return h('td', { class: (c.num ? 'num ' : '') + (c.cls ? (typeof c.cls === 'function' ? c.cls(r) : c.cls) : '') },
            v && v.nodeType ? v : (v == null ? '' : String(v)));
        }));
      tbody.appendChild(tr);
    });
    clear(wrap).appendChild(h('table', null, h('thead', null, thead), tbody));
    clear(pager);
    if (pages > 1) {
      pager.appendChild(h('span', { text: 'Rows ' + (page * perPage + 1) + '–' + Math.min(data.length, (page + 1) * perPage) + ' of ' + data.length }));
      pager.appendChild(h('button', { class: 'btn small secondary', type: 'button', text: 'Previous', disabled: page === 0, onclick: function () { page--; draw(); } }));
      pager.appendChild(h('button', { class: 'btn small secondary', type: 'button', text: 'Next', disabled: page >= pages - 1, onclick: function () { page++; draw(); } }));
    }
  }
  return { el: h('div', null, wrap, pager), render: function (r) { rows = r; page = 0; draw(); }, redraw: draw };
}

function exportXlsx(fileName, sheet, cols, rows) {
  var data = [cols.map(function (c) { return c.t; })];
  rows.forEach(function (r) {
    data.push(cols.map(function (c) {
      var v = c.xget ? c.xget(r) : (c.get ? c.get(r) : r[c.k]);
      if (v && v.nodeType) v = v.textContent;
      return v == null ? '' : v;
    }));
  });
  var wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(data), sheet);
  XLSX.writeFile(wb, fileName);
  rpc('log_download', { p_what: fileName, p_rows: rows.length }).catch(function () {});
}

// tab-separated text pasted from Excel -> array of objects, by the header row
function parsePaste(text, keyMap) {
  var lines = String(text || '').replace(/\r/g, '').split('\n').filter(function (l) { return l.trim() !== ''; });
  if (lines.length < 2) throw new Error('Paste the header row and at least one data row.');
  var head = lines[0].split('\t').map(function (x) { return x.trim().toLowerCase(); });
  var keys = head.map(function (x) { return keyMap[x] || null; });
  var missing = Object.keys(keyMap).length && head.filter(function (x, i) { return !keys[i]; });
  if (missing && missing.length) throw new Error('Unknown column(s): ' + missing.join(', '));
  return lines.slice(1).map(function (l) {
    var cells = l.split('\t'), o = {};
    keys.forEach(function (k, i) { if (k) o[k] = (cells[i] || '').trim(); });
    return o;
  });
}

// ---------- remarks and comments block (styles and payments) ----------
function remarksBlock(list) {
  var box = h('div', { class: 'rhist' });
  if (!list.length) box.appendChild(h('div', { class: 'none', text: 'No remarks yet.' }));
  list.forEach(function (r) {
    box.appendChild(h('div', null, r.deleted_at ? h('i', { class: 'muted', text: '(deleted)' }) : r.text,
      h('span', { class: 'muted', text: '  · ' + nameOf(r.written_by) + ', ' + fmtTime(r.written_at) + (r.edited_at ? ' (edited)' : '') })));
  });
  return box;
}
async function commentsBlock(kind, id) {
  var box = h('div', { class: 'cmt' }, h('h3', { class: 'section', text: 'Comments' }));
  var list = h('div');
  var ta = h('textarea', { placeholder: 'Write a comment. Use @Name to mention someone.' });
  var info = h('div', { class: 'muted' });
  async function load() {
    var q = sb.from('comments').select('*').is('deleted_at', null).order('sent_at');
    q = kind === 'style' ? q.eq('style_id', id) : q.eq('payment_id', id);
    var r = await q;
    clear(list);
    if (r.error) { list.appendChild(h('div', { class: 'errs', text: errText(r.error) })); return; }
    if (!r.data.length) list.appendChild(h('div', { class: 'muted', text: 'No comments yet.' }));
    r.data.forEach(function (c) {
      list.appendChild(h('div', { class: 'item' }, c.text, h('div', { class: 'm', text: nameOf(c.sender_id) + ' · ' + fmtTime(c.sent_at) + (c.edited_at ? ' (edited)' : '') }),
        isAdmin() ? h('button', { class: 'bact', type: 'button', text: 'Edit', onclick: async function () {
          var t = prompt('Edit the comment (leave empty to delete it):', c.text);
          if (t === null) return;
          try { await rpc('comment_edit', { p_id: c.id, p_text: t }); load(); } catch (e) { toast(errText(e), true); }
        } }) : null));
    });
  }
  box.appendChild(list);
  box.appendChild(ta);
  box.appendChild(h('div', { class: 'actions' }, info, h('button', { class: 'btn small', type: 'button', text: 'Post comment', onclick: async function () {
    if (!ta.value.trim()) return;
    try {
      var res = await rpc('comment_post', { p_style: kind === 'style' ? id : null, p_payment: kind === 'payment' ? id : null, p_text: ta.value });
      ta.value = '';
      info.textContent = res.not_told && res.not_told.length ? 'Not told (no access): ' + res.not_told.join(', ') : '';
      load();
    } catch (e) { toast(errText(e), true); }
  } })));
  await load();
  return box;
}

// ---------- bell ----------
var Bell = {
  rows: [],
  async load() {
    var r = await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(60);
    if (r.error) return;
    var unread = r.data.filter(function (n) { return !n.read_at; }).length;
    if (unread > Bell.unread && Bell.unread != null) { $('btnBell').classList.add('ring'); setTimeout(function () { $('btnBell').classList.remove('ring'); }, 1000); }
    Bell.rows = r.data; Bell.unread = unread;
    $('bellCount').textContent = unread > 99 ? '99+' : unread;
    $('bellCount').classList.toggle('hidden', !unread);
    if (!$('notifPanel').classList.contains('hidden')) Bell.draw();
  },
  draw() {
    var list = clear($('npList'));
    if (!Bell.rows.length) list.appendChild(h('div', { class: 'np-empty', text: 'No notifications.' }));
    Bell.rows.forEach(function (n) {
      list.appendChild(h('div', { class: 'np-item' + (n.read_at ? '' : ' unread'), onclick: function () { Bell.open(n); } },
        h('span', { class: 'np-dot' }), h('div', null, h('div', { class: 'np-type', text: n.type }), h('div', { class: 'np-title', text: n.title }),
          n.body ? h('div', { class: 'np-body', text: n.body }) : null, h('div', { class: 'np-time', text: fmtTime(n.created_at) }))));
    });
  },
  async open(n) {
    $('notifPanel').classList.add('hidden');
    if (!n.read_at) { await rpc('notifications_mark_read', { p_ids: [n.id] }).catch(function () {}); Bell.load(); }
    var t = n.link_type, id = n.link_id;
    if (t === 'style' && App.tabs.styles) { showTab('styles'); App.tabs.styles.openById(+id); }
    else if (t === 'payment' && App.tabs.payments) { showTab('payments'); App.tabs.payments.openById(+id); }
    else if (t === 'request') showTab('approvals');
    else if (t === 'conversation') { showTab('messages'); App.tabs.messages.openConv(+id); }
    else if (t === 'stylesDue') showTab('styles');
    else if (t === 'tab' && id) showTab(id);
  }
};

// ---------- tabs ----------
function allowedTabs() {
  var m = App.me, t = [];
  if (!m) return t;
  if (m.is_admin || m.styles_access !== 'off') t.push('styles');
  if (m.is_admin || m.payments_role !== 'off') t.push('payments');
  if (m.role !== 'qc') t.push('approvals');
  t.push('messages');
  if (m.is_admin) t.push('users', 'settings', 'logs', 'aiact');
  return t;
}
function showTab(name) {
  var ok = allowedTabs();
  if (ok.indexOf(name) < 0) name = ok[0];
  document.querySelectorAll('#tabs button[data-tab]').forEach(function (b) {
    var n = b.getAttribute('data-tab');
    b.classList.toggle('hidden', ok.indexOf(n) < 0);
    b.classList.toggle('active', n === name);
  });
  document.querySelectorAll('main > .tab').forEach(function (d) { d.classList.toggle('hidden', d.id !== 't-' + name); });
  App.current = name;
  localStorage.setItem('st-tab', name);
  var t = App.tabs[name];
  if (t) t.show($('t-' + name));
}
