// Style Tracker: Admin tabs (Users, Settings, Activity Log).
'use strict';

var ROLE_TEXT = { admin: 'Admin', sub_admin: 'Sub Admin', head: 'Team Head', merchandiser: 'Merchandiser', qc: 'QC' };

// ---------- Users ----------
var Users = {
  rows: [], handles: [],
  async show(box) {
    if (!box.dataset.built) { this.build(box); box.dataset.built = '1'; }
    await this.load();
  },
  seasonChanged() {},
  async refresh() { await this.load(); },

  build(box) {
    var self = this;
    this.q = h('input', { type: 'text', placeholder: 'Name, username, email…' });
    this.q.addEventListener('input', function () { self.draw(); });
    this.count = h('span', { class: 'count' });
    this.cols = [
      { k: 'display_name', t: 'Display Name' }, { k: 'username', t: 'Username' }, { k: 'email', t: 'Email' },
      { k: 'role', t: 'Role', get: function (u) { return ROLE_TEXT[u.role] || u.role; } },
      { k: 'team', t: 'Team', get: function (u) { return u.team_id ? teamName(u.team_id) : 'All'; } },
      { k: 'styles_access', t: 'Styles', get: function (u) { return words(u.styles_access); } },
      { k: 'payments_role', t: 'Payments', get: function (u) { return words(u.payments_role) + (u.payments_role !== 'off' && u.payments_role !== 'qc' ? ' (' + u.payments_scope + ')' : ''); } },
      { k: 'state', t: 'State', get: function (u) {
        if (!u.active) return pill('Inactive', 'Cancelled');
        if (u.locked_until && new Date(u.locked_until) > new Date()) return pill('Locked', 'Overdue');
        if (u.must_change_password) return pill('Must change password', 'warn');
        return pill('Active', 'Completed');
      }, xget: function (u) { return u.active ? 'Active' : 'Inactive'; } },
      { k: 'last_login_at', t: 'Last sign-in', get: function (u) { return fmtTime(u.last_login_at); }, sortGet: function (u) { return u.last_login_at || ''; } }
    ];
    this.table = makeTable(this.cols, function (u) { self.openUser(u); }, { sort: 'display_name', empty: 'No users.' });
    add(box, [h('div', { class: 'filters' }, h('div', null, h('label', { text: 'Search' }), this.q)),
      h('div', { class: 'toolbar' }, this.count,
        h('button', { class: 'btn small', type: 'button', text: 'Add user', onclick: function () { self.openUser(null); } }),
        h('button', { class: 'btn small secondary', type: 'button', text: 'Download Excel', onclick: function () { exportXlsx('Users ' + todayKarachi() + '.xlsx', 'Users', self.cols, self.rows); } }),
        h('button', { class: 'btn small secondary', type: 'button', text: 'Refresh', onclick: function () { self.refresh(); } })),
      this.table.el]);
  },

  async load() {
    try {
      var r = await Promise.all([selectAll(function () { return sb.from('profiles').select('*').order('display_name'); }),
        selectAll(function () { return sb.from('user_also_handles').select('*'); })]);
      this.rows = r[0]; this.handles = r[1];
      this.draw();
    } catch (e) { toast(errText(e), true); }
  },
  draw() {
    var q = this.q.value.trim().toLowerCase();
    var rows = this.rows.filter(function (u) { return !q || [u.display_name, u.username, u.email, ROLE_TEXT[u.role]].join(' ').toLowerCase().indexOf(q) >= 0; });
    this.count.textContent = rows.length + ' user(s)';
    this.table.render(rows);
  },

  openUser(u) {
    var self = this, isNew = !u, me = App.me;
    u = u || { role: 'merchandiser', active: true, styles_access: 'edit', payments_role: 'off', payments_scope: 'own', payments_bulk_upload: false, ai_enabled: true };
    var I = {};
    var inp = function (k, ph) { I[k] = h('input', { type: 'text', value: u[k] || '', placeholder: ph || null }); return I[k]; };
    var sel = function (k, list) { I[k] = h('select', null, options(list, u[k])); return I[k]; };
    var chk = function (k, text) { I[k] = h('input', { type: 'checkbox', checked: !!u[k] }); return h('label', { class: 'checkline' }, I[k], text); };
    var roles = Object.keys(ROLE_TEXT).filter(function (r) { return me.role === 'admin' || (r !== 'admin' && r !== 'sub_admin'); });
    sel('role', roles.map(function (r) { return { v: r, t: ROLE_TEXT[r] }; }));
    I.team_id = h('select', null, options(App.lists.teams.map(function (t) { return { v: t.id, t: t.name }; }), u.team_id, 'All'));
    sel('styles_access', ['off', 'view', 'edit'].map(function (x) { return { v: x, t: words(x) }; }));
    sel('payments_role', ['off', 'view', 'entry', 'merchandiser', 'qc'].map(function (x) { return { v: x, t: words(x) }; }));
    sel('payments_scope', [{ v: 'own', t: 'Own payments' }, { v: 'team', t: 'Team' }, { v: 'all', t: 'All' }]);
    var handlesNow = this.handles.filter(function (x) { return x.user_id === u.id; }).map(function (x) { return x.handles_user_id; });
    var hBoxes = {};
    var hList = h('div', { class: 'checks' });
    function fillHandles() {
      clear(hList); hBoxes = {};
      var team = +I.team_id.value || null;
      App.lists.people.filter(function (p) { return p.id !== u.id && p.active && (p.role === 'merchandiser' || p.role === 'head') && (!team || p.team_id === team); })
        .forEach(function (p) {
          hBoxes[p.id] = h('input', { type: 'checkbox', checked: handlesNow.indexOf(p.id) >= 0 });
          hList.appendChild(h('label', { class: 'checkline' }, hBoxes[p.id], p.display_name));
        });
      if (!hList.children.length) hList.appendChild(h('span', { class: 'muted', text: 'Nobody to choose.' }));
    }
    I.team_id.addEventListener('change', fillHandles); fillHandles();
    function roleRules() {
      var r = I.role.value, qc = r === 'qc';
      if (qc) { I.styles_access.value = 'off'; if (I.payments_role.value !== 'off') I.payments_role.value = 'qc'; }
      I.styles_access.disabled = qc;
      Array.prototype.forEach.call(I.payments_role.options, function (o) { o.disabled = qc ? (o.value !== 'off' && o.value !== 'qc') : o.value === 'qc'; });
      if (!qc && I.payments_role.value === 'qc') I.payments_role.value = 'off';
    }
    I.role.addEventListener('change', roleRules); roleRules();
    var F = function (label, el, need) { return h('div', null, h('label', null, label, need ? h('span', { class: 'tag req', text: 'required' }) : null), el); };
    var err = h('div', { class: 'error' });
    var grid = h('div', { class: 'grid2' },
      F('Display Name', inp('display_name', 'As shown in the tracker'), true), F('Username', inp('username', 'small letters, e.g. ali.khan'), true),
      F('Email', inp('email'), true), F('Role', I.role, true), F('Team', I.team_id), F('Styles tab', I.styles_access),
      F('Payments tab', I.payments_role), F('Payments they see', I.payments_scope),
      h('div', null, chk('payments_bulk_upload', 'Can bulk upload payments'), chk('ai_enabled', 'AI Assistant on'), chk('active', 'Active')));
    function collect() {
      var p = { display_name: I.display_name.value, username: I.username.value, email: I.email.value, role: I.role.value, team_id: I.team_id.value,
        styles_access: I.styles_access.value, payments_role: I.payments_role.value, payments_scope: I.payments_scope.value,
        payments_bulk_upload: I.payments_bulk_upload.checked, ai_enabled: I.ai_enabled.checked, active: I.active.checked,
        also_handles: Object.keys(hBoxes).filter(function (k) { return hBoxes[k].checked; }) };
      if (!isNew) p.id = u.id;
      return p;
    }
    var acts = h('div', { class: 'actions' });
    if (!isNew) {
      acts.appendChild(h('button', { class: 'btn secondary left', type: 'button', text: 'Reset password', onclick: async function () {
        var ok = await confirmBox('Reset password of ' + u.display_name, 'A new temporary password is made. They must change it at the next sign-in.', 'Reset'); if (!ok) return;
        try { var r = await callFunction('admin-users', { action: 'reset_password', user_id: u.id }, true); ov.close(); showTemp('New temporary password', u.display_name, r.temp_password); self.refresh(); }
        catch (e) { err.textContent = errText(e); }
      } }));
      if (u.locked_until && new Date(u.locked_until) > new Date()) acts.appendChild(h('button', { class: 'btn secondary left', type: 'button', text: 'Unlock', onclick: async function () {
        try { await rpc('admin_user_unlock', { p_user: u.id }); toast('Unlocked.'); ov.close(); self.refresh(); } catch (e) { err.textContent = errText(e); }
      } }));
      acts.appendChild(h('button', { class: 'btn secondary left', type: 'button', text: 'Send welcome note again', onclick: async function () {
        try { await rpc('admin_user_resend_welcome', { p_user: u.id }); toast('The welcome note will be posted at their next sign-in.'); } catch (e) { err.textContent = errText(e); }
      } }));
      acts.appendChild(h('button', { class: 'btn secondary left', type: 'button', text: 'Message', onclick: async function () {
        try { var id = await rpc('admin_open_conversation', { p_user: u.id }); ov.close(); Messages.openConv(id); } catch (e) { err.textContent = errText(e); }
      } }));
    }
    acts.appendChild(h('button', { class: 'btn secondary', type: 'button', text: 'Close', onclick: function () { ov.close(); } }));
    acts.appendChild(h('button', { class: 'btn', type: 'button', text: isNew ? 'Create user' : 'Save', onclick: async function () {
      err.textContent = '';
      try {
        var r = await callFunction('admin-users', { action: isNew ? 'create' : 'update', user: collect() }, true);
        ov.close();
        if (isNew) showTemp('User created', r.user.display_name, r.temp_password); else toast('Saved.');
        await loadLists(); self.refresh();
      } catch (e) { err.textContent = errText(e); }
    } }));
    var ov = openModal(isNew ? 'Add user' : u.display_name, isNew ? 'The tracker makes a temporary password; give it to the person yourself.' :
      'Created ' + fmtTime(u.created_at) + (u.last_login_at ? ' · last sign-in ' + fmtTime(u.last_login_at) : ' · never signed in'),
      h('div', null, grid, h('label', { text: 'Also handles (their styles and payments)' }), hList, err, acts), { size: 'wide' });
  }
};

// ---------- Settings ----------
var Settings = {
  async show(box) {
    clear(box);
    try { await loadLists(); } catch (e) { toast(errText(e), true); }
    add(box, h('div', { class: 'setgrid' }, this.seasons(), this.steps(), this.rules(), this.factories(), this.info()));
  },
  seasonChanged() {},
  refresh() { this.show($('t-settings')); },
  again() { var self = this; return function () { self.refresh(); }; },

  card(title, sub, body) { return h('div', { class: 'card' }, h('h3', { text: title }), sub ? h('div', { class: 'muted', text: sub }) : null, body); },

  seasons() {
    var self = this;
    var t = h('table', null, h('thead', null, h('tr', null, ['Code', 'Name', 'Starts', 'Ends', 'Status', 'Default', ''].map(function (x) { return h('th', { text: x }); }))),
      h('tbody', null, App.lists.seasons.map(function (s) {
        return h('tr', null, h('td', { text: s.code }), h('td', { text: s.name }), h('td', { text: fmtDate(s.starts_on) }), h('td', { text: fmtDate(s.ends_on) }),
          h('td', null, pill(words(s.status), s.status === 'open' ? 'Completed' : 'Cancelled')), h('td', { text: s.is_default ? 'Yes' : '' }),
          h('td', null, h('button', { class: 'btn small secondary', type: 'button', text: 'Edit', onclick: function () { self.editSeason(s); } })));
      })));
    return this.card('Seasons', 'A closed season can be read but only the Admin can change it. The default season opens first.', h('div', null, h('div', { class: 'tablewrap' }, t),
      h('div', { class: 'actions' }, h('button', { class: 'btn small', type: 'button', text: 'Add season', onclick: function () { self.editSeason(null); } }))));
  },
  editSeason(s) {
    var self = this; s = s || { status: 'open' };
    var I = { code: h('input', { type: 'text', value: s.code || '', placeholder: 'SS-27' }), name: h('input', { type: 'text', value: s.name || '', placeholder: 'Summer Sale 2027' }),
      starts_on: h('input', { type: 'date', value: s.starts_on || '' }), ends_on: h('input', { type: 'date', value: s.ends_on || '' }),
      status: h('select', null, options([{ v: 'open', t: 'Open' }, { v: 'closed', t: 'Closed' }], s.status)), is_default: h('input', { type: 'checkbox', checked: !!s.is_default }) };
    var err = h('div', { class: 'error' });
    var ov = openModal(s.id ? 'Season ' + s.code : 'Add season', '', h('div', null, h('div', { class: 'grid2' },
      h('div', null, h('label', { text: 'Code' }), I.code), h('div', null, h('label', { text: 'Name' }), I.name),
      h('div', null, h('label', { text: 'Starts' }), I.starts_on), h('div', null, h('label', { text: 'Ends' }), I.ends_on),
      h('div', null, h('label', { text: 'Status' }), I.status), h('div', null, h('label', { class: 'checkline' }, I.is_default, 'Default season'))), err,
      h('div', { class: 'actions' }, h('button', { class: 'btn secondary', type: 'button', text: 'Cancel', onclick: function () { ov.close(); } }),
        h('button', { class: 'btn', type: 'button', text: 'Save', onclick: async function () {
          try {
            await rpc('season_save', { p: { id: s.id || null, code: I.code.value, name: I.name.value, starts_on: I.starts_on.value, ends_on: I.ends_on.value, status: I.status.value, is_default: I.is_default.checked } });
            ov.close(); toast('Season saved.'); await loadLists(); fillSeasonSelect(); self.refresh();
          } catch (e) { err.textContent = errText(e); }
        } }))), { size: 'narrow' });
  },

  steps() {
    var self = this;
    var t = h('table', null, h('thead', null, h('tr', null, ['#', 'Process flow step', 'Lead days', 'Active', ''].map(function (x) { return h('th', { text: x }); }))),
      h('tbody', null, App.lists.steps.map(function (s) {
        var days = h('input', { type: 'number', min: 0, max: 365, value: s.lead_days, class: 'small' });
        var act = h('input', { type: 'checkbox', checked: s.active });
        var flags = [s.is_cancel ? 'cancel step' : '', s.is_delivery ? 'delivery date step' : '', s.is_completed_from ? 'completed from here' : ''].filter(Boolean).join(', ');
        return h('tr', null, h('td', { class: 'num', text: s.sort_order }), h('td', null, s.name, flags ? h('span', { class: 'muted', text: ' (' + flags + ')' }) : null),
          h('td', null, days), h('td', null, act),
          h('td', null, h('button', { class: 'btn small secondary', type: 'button', text: 'Save', onclick: async function () {
            try { await rpc('process_step_save', { p_id: s.id, p_lead_days: +days.value, p_active: act.checked }); toast('Saved.'); await loadLists(); }
            catch (e) { toast(errText(e), true); }
          } })));
      })));
    return this.card('Process flow steps', 'Lead days count back from the Delivery Date for the KPI. The same for all seasons.', h('div', { class: 'tablewrap' }, t));
  },

  rules() {
    var lv = [{ v: 'none', t: 'No approval' }, { v: 'head', t: 'Team Head' }, { v: 'admin', t: 'Admin' }, { v: 'head_admin', t: 'Team Head, then Admin' }];
    var t = h('table', null, h('thead', null, h('tr', null, ['Field', 'Who approves a change', ''].map(function (x) { return h('th', { text: x }); }))),
      h('tbody', null, App.lists.rules.map(function (r) {
        var s = h('select', { disabled: r.is_fixed }, options(lv, r.level));
        return h('tr', null, h('td', { text: r.label + (r.is_fixed ? ' (fixed)' : '') }), h('td', null, s),
          h('td', null, r.is_fixed ? '' : h('button', { class: 'btn small secondary', type: 'button', text: 'Save', onclick: async function () {
            try { await rpc('approval_rule_save', { p_field: r.field, p_level: s.value }); toast('Saved.'); await loadLists(); } catch (e) { toast(errText(e), true); }
          } })));
      })));
    return this.card('Approval rules (Styles)', 'Which change to a filled style field needs approval. The Admin\'s own changes never wait.', h('div', { class: 'tablewrap' }, t));
  },

  factories() {
    var self = this;
    var name = h('input', { type: 'text', placeholder: 'New factory name' });
    var list = h('div', null, App.lists.factories.map(function (f) {
      return h('div', { class: 'inline' }, h('span', { class: f.active ? '' : 'muted', text: f.name + (f.active ? '' : ' (inactive)') }),
        h('button', { class: 'btn small secondary', type: 'button', text: f.active ? 'Deactivate' : 'Activate', onclick: async function () {
          try { await rpc('factory_set_active', { p_id: f.id, p_active: !f.active }); toast('Saved.'); self.refresh(); } catch (e) { toast(errText(e), true); }
        } }));
    }));
    return this.card('Factories', 'An inactive factory stays on old styles but cannot be chosen for new ones.', h('div', null,
      h('div', { class: 'inline' }, name, h('button', { class: 'btn small', type: 'button', text: 'Add factory', onclick: async function () {
        try { await rpc('factory_add', { p_name: name.value }); toast('Factory added.'); self.refresh(); } catch (e) { toast(errText(e), true); }
      } })), list));
  },

  info() {
    var S = App.lists.settings;
    var rows = [['Sign-in tries before lock', S.login_max_attempts], ['Lock time (minutes)', S.login_lock_minutes], ['Sign out after idle (hours)', S.idle_logout_hours],
      ['Reason: least characters', S.reason_min_length], ['Bulk import: most rows', S.bulk_import_max_rows], ['Payments upload: most rows', S.payments_bulk_max_rows],
      ['Notifications kept (days)', S.notifications_keep_days]];
    return this.card('Other settings', 'Shown for reference. Ask Claude to change them.', h('table', null, h('tbody', null,
      rows.map(function (r) { return h('tr', null, h('td', { text: r[0] }), h('td', { class: 'num', text: r[1] == null ? '' : String(r[1]) })); }))));
  }
};

// ---------- Activity Log ----------
var Logs = {
  async show(box) {
    if (!box.dataset.built) { this.build(box); box.dataset.built = '1'; }
    await this.load();
  },
  seasonChanged() {},
  async refresh() { await this.load(); },
  build(box) {
    var self = this;
    this.I = {
      entity: h('select', null, options(['style', 'payment', 'project', 'request', 'user', 'login', 'download', 'group', 'season', 'settings'].map(function (x) { return { v: x, t: words(x) }; }), '', 'All')),
      user: h('select', null, options(App.lists.people.map(function (p) { return { v: p.id, t: p.display_name }; }), '', 'Everyone')),
      from: h('input', { type: 'date', value: new Date(Date.now() - 7 * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }) }),
      to: h('input', { type: 'date', value: todayKarachi() }),
      q: h('input', { type: 'text', placeholder: 'Record id or label (style code, invoice #)' })
    };
    this.count = h('span', { class: 'count' });
    this.cols = [
      { k: 'at', t: 'When', get: function (a) { return fmtTime(a.at); }, sortGet: function (a) { return a.at; } },
      { k: 'user', t: 'User', get: function (a) { return nameOf(a.user_id) || 'System'; } }, { k: 'role', t: 'Role', get: function (a) { return ROLE_TEXT[a.role] || a.role || ''; } },
      { k: 'entity', t: 'Record', get: function (a) { return words(a.entity) + (a.entity_id ? ' ' + a.entity_id : ''); } }, { k: 'label', t: 'Label' },
      { k: 'change_type', t: 'Change' }, { k: 'field', t: 'Field' }, { k: 'old_value', t: 'Old value', cls: 'rmk' }, { k: 'new_value', t: 'New value', cls: 'rmk' },
      { k: 'reason', t: 'Reason', cls: 'rmk' }
    ];
    this.table = makeTable(this.cols, function (a) {
      if (a.entity === 'style' && a.entity_id) { showTab('styles'); Styles.openById(+a.entity_id); }
      else if (a.entity === 'payment' && a.entity_id) { showTab('payments'); Payments.openById(+a.entity_id); }
    }, { sort: 'at', asc: false, perPage: 200, empty: 'Nothing in this period.' });
    var F = function (l, el) { return h('div', null, h('label', { text: l }), el); };
    add(box, [h('div', { class: 'filters' }, F('Record type', this.I.entity), F('User', this.I.user), F('From', this.I.from), F('To', this.I.to), F('Search', this.I.q)),
      h('div', { class: 'toolbar' }, this.count,
        h('button', { class: 'btn small', type: 'button', text: 'Show', onclick: function () { self.load(); } }),
        h('button', { class: 'btn small secondary', type: 'button', text: 'Download Excel', onclick: function () { exportXlsx('Activity log ' + todayKarachi() + '.xlsx', 'Log', self.cols, self.rows || []); } })),
      this.table.el]);
  },
  async load() {
    var I = this.I, self = this;
    this.count.textContent = 'Loading…';
    try {
      var from = I.from.value ? new Date(I.from.value + 'T00:00:00+05:00').toISOString() : null;
      var to = I.to.value ? new Date(I.to.value + 'T23:59:59.999+05:00').toISOString() : null;
      var r = await sb.from('activity_log').select('*').order('at', { ascending: false }).limit(5000)
        .gte('at', from || '2000-01-01').lte('at', to || '2999-01-01')
        .match(Object.assign({}, I.entity.value ? { entity: I.entity.value } : {}, I.user.value ? { user_id: I.user.value } : {}));
      if (r.error) throw r.error;
      var q = I.q.value.trim().toLowerCase();
      this.rows = r.data.filter(function (a) { return !q || ((a.entity_id || '') + ' ' + (a.label || '')).toLowerCase().indexOf(q) >= 0; });
      this.count.textContent = this.rows.length + ' line(s)' + (r.data.length >= 5000 ? ' (first 5000; narrow the dates)' : '');
      this.table.render(this.rows);
    } catch (e) { self.count.textContent = ''; toast(errText(e), true); }
  }
};

App.tabs.users = Users;
App.tabs.settings = Settings;
App.tabs.logs = Logs;
