// Style Tracker: AI Assistant panel and the Admin's AI Activity tab (same behaviour as the old tracker).
// The panel sends the question, the role-free screen summary (tab, form title, error and note texts, the
// visible buttons and fields with their state, never typed text) and the last chat lines to the
// "ai-helper" Edge Function, which masks amounts, cheque numbers and supplier names and asks Gemini.
'use strict';

var Helper = {
  ready: false, built: false, busy: false, history: [], map: {}, last: null,

  // called after sign-in: shows the button when the switch is on and the key is set (the Admin sees it anyway)
  async init() {
    this.ready = false;
    $('helpFab').classList.add('hidden');
    if (!App.me || App.me.ai_enabled === false) return;
    try {
      var r = await callFunction('ai-helper', { action: 'status' }, true);
      this.ready = !!r.ready;
    } catch (e) { this.ready = false; }
    if (this.ready && $('helpPanel').classList.contains('hidden')) $('helpFab').classList.remove('hidden');
  },

  // ---------- what is on the screen ----------
  curTab: function () { return App.current || ''; },
  visible: function (n) { return !!(n && (n.offsetWidth || n.offsetHeight || n.getClientRects().length)) && getComputedStyle(n).visibility !== 'hidden'; },
  txt: function (n) { return String(n && n.textContent || '').replace(/\s+/g, ' ').trim(); },
  labText: function (lb) {   // label text with its tag (e.g. "needs approval") in brackets
    var c = lb.cloneNode(true);
    c.querySelectorAll('.tag, .req, .pend').forEach(function (t) { t.textContent = ' [' + Helper.txt(t) + ']'; });
    c.querySelectorAll('input, select, textarea').forEach(function (t) { t.remove(); });
    return Helper.txt(c);
  },
  labelOf: function (n) {
    var tag = n.tagName.toLowerCase(), T = this;
    if (tag === 'button' || tag === 'a') return n.getAttribute('aria-label') || T.txt(n) || n.title || '';
    var wrap = n.closest('label'); if (wrap && T.labText(wrap)) return T.labText(wrap);
    if (n.id) { var f = document.querySelector('label[for="' + n.id + '"]'); if (f) return T.labText(f); }
    for (var a = n.parentElement, d = 0; a && d < 3; a = a.parentElement, d++) {
      var lb = Array.prototype.filter.call(a.children, function (c) { return c.tagName === 'LABEL' && !c.classList.contains('checkline') && !c.contains(n); })[0];
      if (lb && T.labText(lb)) return T.labText(lb);
      var prev = n.previousElementSibling;
      if (d === 0 && prev && prev.tagName === 'LABEL' && T.labText(prev)) return T.labText(prev);
    }
    var th = n.closest('td') && n.closest('table') && n.closest('table').querySelector('thead');
    if (th) {
      var idx = Array.prototype.indexOf.call(n.closest('tr').children, n.closest('td')); var hd = th.querySelectorAll('th')[idx];
      var line = n.closest('tr').querySelector('td'); if (hd) return T.txt(hd) + (line ? ' (row ' + T.txt(line) + ')' : '');
    }
    return n.placeholder || n.title || n.name || '';
  },
  stateOf: function (e) {   // what the control holds now, without sending typed text
    if (e.tagName === 'BUTTON') return e.disabled ? 'disabled' : '';
    if (e.type === 'checkbox') return e.checked ? 'ticked' : 'not ticked';
    if (e.tagName === 'SELECT') { var o = e.options[e.selectedIndex]; return o && e.value ? this.txt(o) : 'nothing chosen'; }
    var v = String(e.value || '').trim();
    if (!v) return 'empty';
    if (e.type === 'date' || e.type === 'month') return v;
    return 'filled (' + v.length + ' characters)';
  },
  topModal: function () {
    var all = document.querySelectorAll('.overlay:not(.closing) .modal');
    return all.length ? all[all.length - 1] : null;
  },
  screenInfo: function () {
    var T = this, n = 0, targets = [];
    T.map = {};
    var modal = T.topModal(), scopes = [];
    document.querySelectorAll('#tabs button[data-tab]').forEach(function (b) {
      if (!T.visible(b)) return; var id = 'h' + (++n); T.map[id] = b;
      var c = b.cloneNode(true); c.querySelectorAll('.badge').forEach(function (x) { x.remove(); });
      targets.push({ id: id, kind: 'tab', label: T.txt(c) + ' tab' + (b.classList.contains('active') ? ' (open)' : '') });
    });
    if (modal) scopes.push(modal); else { scopes.push(document.querySelector('#appView header')); var t = $('t-' + T.curTab()); if (t) scopes.push(t); }
    scopes.forEach(function (sc) {
      if (!sc) return;
      sc.querySelectorAll('button, select, input, textarea').forEach(function (e) {
        if (targets.length >= 140 || !T.visible(e) || e.type === 'hidden' || (!modal && e.closest('.tablewrap tbody'))) return;
        var lab = T.labelOf(e); if (!lab) return;
        var kind = e.tagName === 'BUTTON' ? 'button' : e.tagName === 'SELECT' ? 'dropdown' : e.type === 'checkbox' ? 'checkbox' : 'field';
        var id = 'h' + (++n); T.map[id] = e;
        targets.push({ id: id, kind: kind, label: lab.slice(0, 80) + (e.disabled ? ' [locked]' : ''), state: T.stateOf(e) });
      });
    });
    // main buttons of the other tabs (only those already drawn), so the helper can point there too (the tab opens first)
    if (!modal) {
      document.querySelectorAll('#tabs button[data-tab]').forEach(function (tb) {
        var name = tb.getAttribute('data-tab'), box = $('t-' + name);
        if (!box || tb.classList.contains('active') || !T.visible(tb)) return;
        box.querySelectorAll('.toolbar button').forEach(function (e) {
          if (targets.length >= 140) return;
          var lab = T.txt(e); if (!lab) return;
          var id = 'h' + (++n); T.map[id] = e;
          targets.push({ id: id, kind: 'button', label: lab.slice(0, 60) + ' (on the ' + T.txt(tb).replace(/\d+$/, '').trim() + ' tab)' });
        });
      });
    }
    var root = modal || document.querySelector('main');
    var errs = [];
    root.querySelectorAll('.error, .errs, .note.bad, td.badc, tr.bad td.err').forEach(function (e) { if (T.visible(e) && T.txt(e)) errs.push(T.txt(e)); });
    var to = $('toast'); if (to && to.classList.contains('bad') && T.txt(to)) errs.push(T.txt(to));
    var notes = [];
    root.querySelectorAll('.note.warn, .note.info').forEach(function (e) { if (T.visible(e) && T.txt(e)) notes.push(T.txt(e)); });
    var h2 = modal && modal.querySelector('h2');
    return { tab: T.curTab(), dialog: h2 ? T.txt(h2) : '', errors: errs.slice(0, 8), notes: notes.slice(0, 6), targets: targets };
  },
  suggestions: function (sc) {
    var out = [];
    if (sc.errors.length) out.push('Why am I getting this error?');
    if (sc.dialog) out.push('What can I do in this form?');
    var t = sc.tab;
    if (t === 'styles') out.push('How do I change a delivery date?', 'How do I cancel a style?', 'Why is my change waiting for approval?');
    if (t === 'payments') out.push('How do I bulk upload payments?', 'How do I write SKUs?', 'Why can\'t QC see my payment?');
    if (t === 'approvals') out.push('How do I approve or reject a request?', 'What does Outdated mean?');
    if (t === 'users') out.push('How do I reset a password?', 'How do I give someone Payments access?');
    return out.slice(0, 4);
  },

  // ---------- the panel ----------
  build: function () {
    var T = this, p = clear($('helpPanel'));
    T.body = h('div', { class: 'hp-body' });
    T.input = h('textarea', { placeholder: 'Ask how to do something, or why something is blocked…', maxlength: '600' });
    T.send = h('button', { class: 'btn small', type: 'submit', text: 'Ask' });
    var form = h('form', null, T.input, T.send);
    form.addEventListener('submit', function (e) { e.preventDefault(); T.ask(T.input.value); });
    T.input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); T.ask(T.input.value); } });
    T.sub = h('small', { text: 'Step-by-step guidance on using the tracker' });
    var head = h('div', { class: 'hp-head' }, h('b', null, 'AI Assistant', T.sub),
      h('button', { type: 'button', title: 'Minimise', text: '–', onclick: function (e) { e.stopPropagation(); T.min(!p.classList.contains('min')); } }),
      h('button', { type: 'button', title: 'Close', text: '×', onclick: function (e) { e.stopPropagation(); T.close(); } }));
    head.addEventListener('click', function () { if (p.classList.contains('min')) T.min(false); });
    add(p, [head, T.body, form]);
    if (!isAdmin()) p.appendChild(h('div', { class: 'hp-foot', style: 'padding-top:2px' }, h('button', { class: 'hp-link', type: 'button', text: 'Still stuck? Send this to the Admin', onclick: function () { T.escalate(); } })));
    p.appendChild(h('div', { class: 'hp-foot', text: 'AI guidance only — it cannot change data. Do not type passwords or confidential details.' }));
    T.built = true;
    T.addAi({ answer: 'Hi ' + (App.me ? App.me.display_name.split(' ')[0] : '') + '! Ask me how to do something in the tracker, or why something is not working. I will point to the right button on your screen.', steps: [], followups: [] });
  },
  open: function () {
    if (!this.built) this.build();
    this.min(false);
    $('helpPanel').classList.remove('hidden'); $('helpFab').classList.add('hidden');
    var old = this.body.querySelector('.hp-chips.ctx'); if (old) old.remove();
    var sg = this.suggestions(this.screenInfo());
    if (sg.length) this.body.appendChild(this.chips(sg, 'ctx'));
    this.body.scrollTop = this.body.scrollHeight; this.input.focus();
  },
  close: function () { this.min(false); $('helpPanel').classList.add('hidden'); if (this.ready) $('helpFab').classList.remove('hidden'); },
  min: function (on) {
    $('helpPanel').classList.toggle('min', on);
    if (this.sub) this.sub.textContent = on ? 'Click here to open the help again' : 'Step-by-step guidance on using the tracker';
    if (!on && this.body) this.body.scrollTop = this.body.scrollHeight;
  },
  underPanel: function (node) {
    var p = $('helpPanel'); if (p.classList.contains('hidden') || p.classList.contains('min')) return false;
    var a = node.getBoundingClientRect(), b = p.getBoundingClientRect();
    return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
  },
  chips: function (list, extra) {
    var T = this;
    return h('div', { class: 'hp-chips' + (extra ? ' ' + extra : '') }, list.map(function (q) {
      return h('button', { class: 'hp-chip', type: 'button', text: q, onclick: function () { T.ask(q); } });
    }));
  },
  addMe: function (q) { this.body.appendChild(h('div', { class: 'hp-msg me', text: q })); },
  addAi: function (r, bad) {
    var T = this, box = h('div', { class: 'hp-msg ai' + (bad ? ' err' : '') }, T.renderAnswer(r.answer || ''));
    if (r.steps && r.steps.length) {
      var ol = h('ol', { class: 'hp-steps' });
      r.steps.forEach(function (st) {
        var node = st.target && T.map[st.target];
        ol.appendChild(h('li', null, st.text, node ? h('button', { class: 'hp-show', type: 'button',
          text: node.getAttribute('data-tab') ? 'Open' : 'Show me', onclick: function () { T.point(node); } }) : null));
      });
      box.appendChild(ol);
    }
    T.body.appendChild(box);
    if (r.followups && r.followups.length) T.body.appendChild(T.chips(r.followups));
    T.body.scrollTop = T.body.scrollHeight;
    var first = (r.steps || []).filter(function (st) { return st.target && T.map[st.target]; })[0];
    if (first && !T.map[first.target].getAttribute('data-tab') && T.visible(T.map[first.target])) T.highlight(T.map[first.target]);
  },
  // the answer as paragraphs and lists: "1. …" lines → numbered list, "- …" lines → bullets, **word** → bold
  inline: function (t) {
    var out = [];
    String(t).split(/\*\*(.+?)\*\*/).forEach(function (part, i) { if (part) out.push(i % 2 ? h('b', { text: part }) : part); });
    return out;
  },
  renderAnswer: function (text) {
    var T = this, t = String(text || '').replace(/\r/g, '').trim();
    if ((t.match(/(^|\s)\d{1,2}[.)]\s/g) || []).length >= 2) t = t.replace(/\s+(\d{1,2}[.)]\s)/g, '\n$1');
    if ((t.match(/\s[•]\s/g) || []).length >= 2) t = t.replace(/\s+•\s/g, '\n- ');
    var box = h('div'), list = null, kind = '';
    t.split(/\n+/).map(function (l) { return l.trim(); }).filter(Boolean).forEach(function (l) {
      var mo = l.match(/^\d{1,2}[.)]\s+(.*)$/), mu = l.match(/^[-•*]\s+(.*)$/);
      var k = mo ? 'ol' : mu ? 'ul' : '';
      if (!k) { list = null; kind = ''; box.appendChild(h('p', null, T.inline(l))); return; }
      if (kind !== k) { list = h(k); box.appendChild(list); kind = k; }
      list.appendChild(h('li', null, T.inline((mo || mu)[1])));
    });
    return box;
  },
  // the AI could not solve it: send the problem to the Admin with what was on the screen
  escalate: function () {
    var T = this;
    if (!T.built) return;
    var old = T.body.querySelector('.hp-escal'); if (old) { old.querySelector('textarea').focus(); return; }
    var sc = (T.last && T.last.sc) || T.screenInfo();
    var ta = h('textarea', { maxlength: '2000', placeholder: 'Describe the problem for the Admin…' });
    ta.value = T.last && T.last.q && !/^I have tried \d+ times/.test(T.last.q) ? T.last.q : (sc.errors[0] ? 'I keep getting this error: ' + sc.errors[0] : '');
    var send = h('button', { class: 'btn small', type: 'button', text: 'Send to Admin' });
    var box = h('div', { class: 'hp-auto hp-escal' },
      h('div', { text: 'The Admin will see your message together with the screen you are on, the error and what the AI said. The reply comes to Messages (you get a notification).', style: 'margin-bottom:6px' }),
      ta, h('div', { style: 'margin-top:6px;display:flex;gap:6px' }, send, h('button', { class: 'btn small secondary', type: 'button', text: 'Cancel', onclick: function () { box.remove(); } })));
    T.body.appendChild(box); T.body.scrollTop = T.body.scrollHeight; ta.focus();
    send.addEventListener('click', async function () {
      var v = ta.value.trim(); if (!v) { ta.focus(); return; }
      send.disabled = true;
      try {
        await rpc('ai_help_request', { p_text: v, p_context: { tab: sc.tab, screen: sc.dialog, errors: sc.errors, question: T.last ? T.last.q : '', answer: T.last ? T.last.a : '' } });
        box.remove();
        T.addAi({ answer: 'Sent to the Admin. You will get a notification when they reply, and the conversation is in the Messages tab.', steps: [], followups: [] });
      } catch (e) { toast(errText(e), true); send.disabled = false; }
    });
  },
  point: function (node) {
    var T = this;
    if (!document.body.contains(node)) { toast('That part of the screen has changed. Ask again.', true); return; }
    if (node.getAttribute('data-tab')) { while (T.topModal()) { closeModal(); break; } showTab(node.getAttribute('data-tab')); T.highlight(node); return; }
    var box = node.closest('main > .tab');
    if (box && box.classList.contains('hidden')) {   // on another tab: open it first
      showTab(box.id.slice(2));
      var tries = 0;
      (function wait() { if (T.visible(node) || ++tries > 20) T.highlight(node); else setTimeout(wait, 150); })();
      return;
    }
    T.highlight(node);
  },
  highlight: function (node) {
    var T = this;
    document.querySelectorAll('.hl-target').forEach(function (x) { x.classList.remove('hl-target'); });
    var target = T.visible(node) ? node : (node.closest('div') || node);
    try { target.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { target.scrollIntoView(); }
    target.classList.add('hl-target');
    setTimeout(function () { if (T.underPanel(target)) T.min(true); }, 450);
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName) && !target.disabled) setTimeout(function () { try { target.focus({ preventScroll: true }); } catch (e) {} }, 400);
    setTimeout(function () { target.classList.remove('hl-target'); }, 4500);
  },
  ask: function (q, auto, retry) {
    var T = this;
    q = String(q || '').trim(); if (!q || T.busy) return;
    T.busy = true; T.send.disabled = true; if (!retry) T.input.value = '';
    T.body.querySelectorAll('.hp-chips').forEach(function (c) { c.remove(); });
    if (!retry) { if (auto) T.body.appendChild(h('div', { class: 'hp-auto', text: auto })); else T.addMe(q); }
    var typing = h('div', { class: 'hp-typing', text: 'Looking at your screen…' }); T.body.appendChild(typing); T.body.scrollTop = T.body.scrollHeight;
    var sc = T.screenInfo();
    callFunction('ai-helper', { action: 'ask', question: q, screen: sc, history: T.history.slice(-6), auto: !!auto }, true).then(function (r) {
      typing.remove(); T.addAi(r);
      T.last = { q: q, a: r.answer + (r.steps.length ? ' ' + r.steps.map(function (x, i) { return (i + 1) + '. ' + x.text; }).join(' ') : ''), sc: sc };
      if (auto && !isAdmin()) T.body.appendChild(h('div', { class: 'hp-chips' }, h('button', { class: 'hp-chip', type: 'button', text: '✉ Send this problem to the Admin', onclick: function () { T.escalate(); } })));
      T.history.push({ role: 'user', text: q }, { role: 'model', text: r.answer + (r.steps.length ? ' Steps: ' + r.steps.map(function (s2) { return s2.text; }).join(' / ') : '') });
    }).catch(function (e) {
      var m = errText(e);
      typing.remove(); T.addAi({ answer: m, steps: [], followups: [] }, true);
      if (!/switched off|not set up|not valid|not allowed|questions this hour/i.test(m)) {
        T.body.appendChild(h('div', { class: 'hp-chips' }, h('button', { class: 'hp-chip', type: 'button', text: '↻ Try again',
          onclick: function () { T.ask(q, auto, true); } })));
        T.body.scrollTop = T.body.scrollHeight;
      }
    }).then(function () { T.busy = false; T.send.disabled = false; T.input.focus(); });
  }
};
$('helpFab').addEventListener('click', function () { Helper.open(); });

// ---------- the AI Assistant opens by itself after 3 errors on the same screen (no time limit) ----------
var MW = { log: {}, buf: [], timer: null, last: new WeakMap(), LIMIT: 3,
  SKIP: /SESSION|sign in again|AI (helper|Assistant)|Gemini|busy|could not answer|questions this hour|Failed to fetch|NetworkError|network/i };
try { MW.log = JSON.parse(localStorage.getItem('st-mw') || '{}') || {}; } catch (e) { MW.log = {}; }   // survives a page refresh
function mwScreen() {
  var m = Helper.topModal(), h2 = m && m.querySelector('h2');
  return (Helper.curTab() || 'app') + ' | ' + (h2 ? Helper.txt(h2) : '-');
}
function mwNote(node) {
  if (!App.me || !Helper.ready || App.me.ai_enabled === false) return;
  if (node.closest('#helpPanel, #loginView, #pwdView')) return;
  var t = Helper.txt(node); if (!t || MW.SKIP.test(t)) return;
  var now = Date.now(), prev = MW.last.get(node);
  if (prev && prev.t === t && now - prev.at < 250) return;      // same write, counted already
  MW.last.set(node, { t: t, at: now });
  MW.buf.push(t);
  clearTimeout(MW.timer); MW.timer = setTimeout(mwFlush, 350);  // one event per burst (e.g. many red rows)
}
function mwFlush() {
  if (!MW.buf.length) return;
  var texts = MW.buf.filter(function (x, i, a) { return a.indexOf(x) === i; }); MW.buf = [];
  var key = mwScreen();
  var count = (MW.log[key] || 0) + 1; MW.log[key] = count;
  if (count >= MW.LIMIT && !Helper.busy) MW.log[key] = 0;
  localStorage.setItem('st-mw', JSON.stringify(MW.log));
  if (count >= MW.LIMIT && !Helper.busy) {
    var latest = texts.slice(0, 2).join(' | ').slice(0, 400);
    if (!Helper.built) Helper.build();
    $('helpPanel').classList.remove('hidden'); $('helpFab').classList.add('hidden'); Helper.min(false);
    Helper.ask('I have tried ' + count + ' times on this screen and keep getting this error: "' + latest +
      '". What am I doing wrong, and how should I do this step correctly?',
      'It looks like you are stuck: the same screen showed an error ' + count + ' times. Here is what is going wrong and how to do it:');
  }
}
function mwIsError(n) {
  return n && n.nodeType === 1 && (n.classList.contains('error') || n.classList.contains('errs') || n.classList.contains('badc') ||
    (n.classList.contains('note') && n.classList.contains('bad')) || (n.id === 'toast' && n.classList.contains('bad')));
}
new MutationObserver(function (recs) {
  recs.forEach(function (r) {
    var t = r.target.nodeType === 3 ? r.target.parentNode : r.target;
    if (!t || t.nodeType !== 1) return;
    if (r.type === 'attributes') { if (t.id === 'toast' && t.classList.contains('bad')) mwNote(t); return; }
    if (mwIsError(t)) { if (Helper.txt(t)) mwNote(t); return; }
    Array.prototype.forEach.call(r.addedNodes || [], function (a) {
      if (a.nodeType !== 1) return;
      if (mwIsError(a)) { if (Helper.txt(a)) mwNote(a); }
      else if (a.querySelectorAll) a.querySelectorAll('.error, .errs, td.badc, .note.bad').forEach(function (x) { if (Helper.txt(x)) mwNote(x); });
    });
  });
}).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });

// ---------- AI Activity tab (Admin) ----------
var AiActivity = {
  rows: [], f: { q: '', period: '', user: '', type: '', screen: '' },
  typeCls: function (t) { return /^Failed/.test(t) ? 'fail' : t === 'Sent to Admin' ? 'sent' : t === 'Opened by itself' ? 'auto' : ''; },
  screenOf: function (r) {
    var tab = r.tab ? r.tab.charAt(0).toUpperCase() + r.tab.slice(1) : '';
    return (tab && r.screen ? tab + ' · ' + r.screen : tab || r.screen || '—');
  },
  show: function (box) {
    var A = this;
    if (!A.el) {
      A.el = {
        note: h('span', { class: 'asoff' }), tiles: h('div', { class: 'tiles' }), rank: h('div', { class: 'airank' }),
        q: h('input', { type: 'text', placeholder: 'e.g. delivery date' }),
        period: h('select', null, options([{ v: '0', t: 'Today' }, { v: '7', t: 'Last 7 days' }, { v: '30', t: 'Last 30 days' }], '', 'All time')),
        user: h('select'), type: h('select'), screen: h('select'),
        count: h('span', { class: 'count' }), off: h('div', { class: 'note info hidden' })
      };
      A.el.q.addEventListener('input', function () { A.f.q = A.el.q.value.trim(); A.render(); });
      ['period', 'user', 'type', 'screen'].forEach(function (k) { A.el[k].addEventListener('change', function () { A.f[k] = A.el[k].value; A.render(); }); });
      A.table = makeTable([
        { k: 'date', t: 'Date', get: function (r) { return fmtDate(new Date(r.at).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' })); }, sortGet: function (r) { return r.at; } },
        { k: 'time', t: 'Time', get: function (r) { return new Date(r.at).toLocaleTimeString('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit' }); }, sortGet: function (r) { return r.at; } },
        { k: 'name', t: 'User' }, { k: 'roleText', t: 'Role' },
        { k: 'type', t: 'Type', get: function (r) { return h('span', { class: 'aitype ' + A.typeCls(r.type), text: r.type }); }, sortGet: function (r) { return r.type; } },
        { k: 'scr', t: 'Screen', cls: 'clip' },
        { k: 'question', t: 'Question', cls: 'clip', get: function (r) { return r.question || (r.errors ? '(error) ' + r.errors : ''); } },
        { k: 'answer', t: 'AI answer', cls: 'clip' },
        { k: 'secs', t: 'Seconds', num: true, get: function (r) { return r.secs ? (+r.secs).toFixed(1) : ''; }, sortGet: function (r) { return +r.secs; } }
      ], function (r) { A.detail(r); }, { sort: 'date', asc: false, perPage: 200, empty: 'No AI Assistant activity yet.' });
      var F = function (l, el) { return h('div', null, h('label', { text: l }), el); };
      A.root = h('div', null,
        h('div', { class: 'asof' }, h('span', { text: 'AI Assistant: questions, times it opened by itself after 3 errors, problems sent to the Admin, and answers that failed.' }), A.el.note),
        A.el.tiles, A.el.rank,
        h('div', { class: 'filters' }, F('Search question / answer / error', A.el.q), F('Period', A.el.period), F('User', A.el.user), F('Type', A.el.type), F('Screen', A.el.screen)),
        h('div', { class: 'toolbar' }, A.el.count,
          h('button', { class: 'btn small secondary', type: 'button', text: 'Clear filters', onclick: function () {
            A.f = { q: '', period: '', user: '', type: '', screen: '' }; A.el.q.value = ''; A.render(); } }),
          h('button', { class: 'btn small secondary', type: 'button', text: 'Reload', onclick: function () { A.load(); } })),
        A.el.off, A.table.el);
    }
    if (A.root.parentNode !== box) { clear(box).appendChild(A.root); }
    A.load();
  },
  refresh: function () { this.load(); },
  seasonChanged: function () {},
  load: async function () {
    var A = this;
    A.el.count.textContent = 'Loading…';
    try {
      var d = await rpc('ai_activity', { p_limit: 3000 });
      A.rows = (d.rows || []).map(function (r) {
        r.at = new Date(r.at).getTime(); r.scr = A.screenOf(r); r.roleText = (ROLE_TEXT && ROLE_TEXT[r.role]) || words(r.role); r.secs = +r.secs || 0;
        return r;
      });
      var off = d.switched_off || [];
      A.el.off.textContent = off.length ? 'AI Assistant is switched off for: ' + off.join(', ') + '. Turn it on in Users → Edit.' : '';
      A.el.off.classList.toggle('hidden', !off.length);
      A.render();
    } catch (e) { A.el.count.textContent = ''; toast(errText(e), true); }
  },
  uniq: function (a) { return a.filter(function (x, i) { return x && a.indexOf(x) === i; }); },
  fill: function (sel, blank, list, val) {
    clear(sel); add(sel, options(list.map(function (x) { return { v: x, t: x }; }), val, blank));
  },
  filtered: function (skip) {
    var f = Object.assign({}, this.f); if (skip) f[skip] = '';
    var from = f.period === '' ? 0 : new Date(todayKarachi() + 'T00:00:00+05:00').getTime() - Number(f.period) * 86400000;
    var q = f.q.toLowerCase();
    return this.rows.filter(function (r) {
      if (from && r.at < from) return false;
      if (f.user && r.name !== f.user) return false;
      if (f.type && (f.type === 'Failed' ? !/^Failed/.test(r.type) : r.type !== f.type)) return false;
      if (f.screen && r.scr !== f.screen) return false;
      if (q && (r.question + ' ' + r.answer + ' ' + r.errors + ' ' + r.note).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  },
  set: function (k, v) { this.f[k] = this.f[k] === v ? '' : v; this.render(); },
  render: function () {
    var A = this, E = A.el, f = A.f, rows = A.filtered();
    A.fill(E.user, 'All users', A.uniq(A.rows.map(function (r) { return r.name; })).sort(), f.user);
    A.fill(E.type, 'All types', ['Question', 'Opened by itself', 'Sent to Admin', 'Failed'], f.type);
    A.fill(E.screen, 'All screens', A.uniq(A.rows.map(function (r) { return r.scr; })).sort(), f.screen);
    E.period.value = f.period;
    var per = { '0': 'today', '7': 'last 7 days', '30': 'last 30 days' };
    var on = [per[f.period], f.user, f.type, f.screen, f.q ? 'search "' + f.q + '"' : ''].filter(Boolean);
    E.note.textContent = on.length ? 'Figures for: ' + on.join(' · ') : '';
    // tiles
    var T = clear(E.tiles);
    var cnt = function (fn) { return rows.filter(fn).length; };
    var ok = rows.filter(function (r) { return r.type === 'Question' || r.type === 'Opened by itself'; });
    var avg = ok.length ? ok.reduce(function (s, r) { return s + r.secs; }, 0) / ok.length : 0;
    var people = A.uniq(rows.map(function (r) { return r.name; })).length;
    [['All activity', rows.length, '', '', function () { A.f.type = ''; A.render(); }],
     ['Questions', cnt(function (r) { return r.type === 'Question'; }), '', 'asked by users', function () { A.set('type', 'Question'); }],
     ['Opened by itself', cnt(function (r) { return r.type === 'Opened by itself'; }), 'warn', 'after 3 errors', function () { A.set('type', 'Opened by itself'); }],
     ['Sent to Admin', cnt(function (r) { return r.type === 'Sent to Admin'; }), '', 'still stuck', function () { A.set('type', 'Sent to Admin'); }],
     ['Failed', cnt(function (r) { return /^Failed/.test(r.type); }), 'bad', 'no answer (busy)', function () { A.set('type', 'Failed'); }],
     ['Users', people, '', 'who used it', null],
     ['Average answer', avg ? avg.toFixed(1) + ' s' : '—', '', 'time to answer', null]
    ].forEach(function (x) {
      T.appendChild(h('div', { class: 'tile ' + x[2] + (x[4] && f.type && x[0].indexOf(f.type) === 0 ? ' sel' : ''), onclick: x[4] || null, style: x[4] ? null : 'cursor:default' },
        h('div', { class: 'k', text: x[0] }), h('div', { class: 'v', text: typeof x[1] === 'number' ? fmtNum(x[1]) : x[1] }), h('div', { class: 's', text: x[3] })));
    });
    // rankings: who uses it most, where people get stuck
    var rk = clear(E.rank);
    var rank = function (title, list, key, filterKey) {
      var m = {}; list.forEach(function (r) { m[r[key]] = (m[r[key]] || 0) + 1; });
      var top = Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 5);
      var max = top.length ? top[0][1] : 1;
      var box = h('div', { class: 'rk' }, h('h4', { text: title }));
      if (!top.length) box.appendChild(h('div', { class: 'np-empty', text: 'Nothing yet.' }));
      top.forEach(function (x) {
        box.appendChild(h('div', { class: 'rr' + (f[filterKey] === x[0] ? ' on' : ''), title: 'Click to filter', onclick: function () { A.set(filterKey, x[0]); } },
          h('span', { class: 'rn', text: x[0] }), h('span', { class: 'rbar', style: 'width:' + Math.round(80 * x[1] / max) + 'px' }), h('span', { class: 'rc', text: String(x[1]) })));
      });
      rk.appendChild(box);
    };
    rank('Who uses it most', A.filtered('user'), 'name', 'user');
    rank('Screens with the most questions', A.filtered('screen'), 'scr', 'screen');
    rank('Stuck most (opened by itself or sent to Admin)', A.filtered('user').filter(function (r) { return r.type === 'Opened by itself' || r.type === 'Sent to Admin'; }), 'name', 'user');
    E.count.textContent = 'Showing ' + fmtNum(rows.length) + ' of ' + fmtNum(A.rows.length) + ' entries · click a row for the full question and answer';
    A.table.render(rows);
  },
  detail: function (r) {
    var part = function (label, text, cls) { return text ? [h('div', { class: 'lbl', text: label }), h('div', { class: 'box' + (cls ? ' ' + cls : ''), text: text })] : []; };
    var ov;
    var acts = h('div', { class: 'actions' }, h('button', { class: 'btn secondary', type: 'button', text: 'Close', onclick: function () { ov.close(); } }),
      r.user_id ? h('button', { class: 'btn', type: 'button', text: 'Message ' + r.name, onclick: async function () {
        try { var id = await rpc('admin_open_conversation', { p_user: r.user_id }); ov.close(); Messages.openConv(id); } catch (e) { toast(errText(e), true); }
      } }) : null);
    ov = openModal(r.type + ' · ' + r.name,
      fmtTime(r.at) + ' · ' + r.roleText + ' · ' + r.scr + (r.model ? ' · ' + r.model : '') + (r.secs ? ' · ' + r.secs.toFixed(1) + ' s' : ''),
      h('div', { class: 'aidet' }, part('Errors on the screen', r.errors ? r.errors.split(' | ').join('\n') : '', 'err'), part('Question', r.question),
        part(/^Failed/.test(r.type) ? 'Why it failed' : 'AI answer', r.answer), part('Message to the Admin', r.note),
        h('div', { class: 'note info', style: 'margin-top:12px', text: 'Amounts, cheque numbers and supplier names were masked before the question was sent to the AI.' }),
        acts));
  }
};
App.tabs.aiact = AiActivity;
