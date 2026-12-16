// Style Tracker: Styles tab (list, summary, add / edit, projects, bulk import, download).
'use strict';

var Styles = {
  rows: [], projects: [], kpi: {}, remarks: {}, pending: {}, loadedFor: null,
  f: { q: '', team: '', merch: '', step: '', kpi: '', project: '', deleted: false, tile: '' },

  canEdit() { return isAdmin() || App.me.styles_access === 'edit'; },
  isHead() { return App.me.role === 'head'; },

  async show(box) {
    if (!box.dataset.built) { this.build(box); box.dataset.built = '1'; }
    if (this.loadedFor !== App.season) await this.load();
    else this.draw();
  },
  seasonChanged() { this.loadedFor = null; },
  async refresh() { this.loadedFor = null; await this.load(); },

  build(box) {
    var self = this, F = this.f;
    this.el = {
      asof: h('span'), tiles: h('div', { class: 'tiles' }), count: h('span', { class: 'count' }),
      q: h('input', { type: 'text', placeholder: 'Style, theme, category…' }),
      team: h('select'), merch: h('select'), step: h('select'), kpi: h('select'), project: h('select'),
      deleted: h('input', { type: 'checkbox' })
    };
    var E = this.el;
    E.q.addEventListener('input', function () { F.q = this.value.trim().toLowerCase(); self.draw(); });
    ['team', 'merch', 'step', 'kpi', 'project'].forEach(function (k) { E[k].addEventListener('change', function () { F[k] = this.value; self.draw(); }); });
    E.deleted.addEventListener('change', function () { F.deleted = this.checked; self.draw(); });
    this.cols = [
      { k: 'id', t: 'SR#', num: true },
      { k: 'project', t: 'Project', get: function (r) { var p = self.projectOf(r.project_id); return p ? p.project_number : h('span', { class: 'pmiss', text: 'Project missing' }); } },
      { k: 'style_code', t: 'Style', get: function (r) {
        return h('span', null, r.style_code, self.pending[r.id] ? h('span', { class: 'pend', text: 'Pending' }) : null, r.deleted_at ? h('span', { class: 'pend', text: 'Deleted' }) : null);
      }, xget: function (r) { return r.style_code; } },
      { k: 'gender', t: 'Gender' }, { k: 'origin', t: 'Origin' }, { k: 'category', t: 'Category' }, { k: 'sub_category', t: 'Sub-Category' },
      { k: 'po_qty', t: 'PO Qty', num: true, get: function (r) { return fmtNum(r.po_qty); }, sortGet: function (r) { return r.po_qty; }, xget: function (r) { return r.po_qty; } },
      { k: 'rec_qty', t: 'Rec Qty', num: true, get: function (r) { return fmtNum(r.rec_qty); }, sortGet: function (r) { return r.rec_qty; }, xget: function (r) { return r.rec_qty; } },
      { k: 'excess_short', t: 'Excess / Short', num: true, get: function (r) { return fmtNum(r.excess_short); }, sortGet: function (r) { return r.excess_short; }, xget: function (r) { return r.excess_short; } },
      { k: 'merch', t: 'Merchandiser', get: function (r) { return nameOf(r.merchandiser_id); } },
      { k: 'team', t: 'Team', get: function (r) { return teamName(r.team_id); } },
      { k: 'factory', t: 'Factory', get: function (r) { return factoryName(r.factory_id); } },
      { k: 'step', t: 'Process flow status', get: function (r) { var s = stepOf(r.step_id); return s ? s.name : ''; }, sortGet: function (r) { var s = stepOf(r.step_id); return s ? s.sort_order : 99; } },
      { k: 'theme', t: 'Theme' },
      { k: 'launch_month', t: 'Launch Month', get: function (r) { return r.launch_month ? MONTHS[r.launch_month - 1] : ''; }, sortGet: function (r) { return r.launch_month; } },
      { k: 'fabric_type', t: 'Fabric Type' },
      { k: 'delivery', t: 'Delivery Date', get: function (r) { return r.delivered ? 'Delivered' : fmtDate(r.delivery_date); }, sortGet: function (r) { return r.delivered ? '9999' : r.delivery_date; } }
    ];
    if (isAdmin()) {
      this.cols.push({ k: 'kpi', t: 'KPI', get: function (r) { var k = self.kpi[r.id]; return k ? pill(k.kpi === 'Delivery Schedule Pending' ? 'Schedule pending' : k.kpi, k.kpi === 'Delivery Schedule Pending' ? 'Schedule' : pillClass(k.kpi)) : ''; },
        xget: function (r) { var k = self.kpi[r.id]; return k ? k.kpi : ''; } });
      this.cols.push({ k: 'due', t: 'Due days', num: true, get: function (r) { var k = self.kpi[r.id]; return k && k.due_days != null ? k.due_days : ''; } });
    }
    this.cols.push({ k: 'remark', t: 'Last remark', cls: 'rmk', get: function (r) { var m = self.remarks[r.id]; return m ? m.text : ''; } });
    this.table = makeTable(this.cols, function (r) { self.openEdit(r); }, { sort: 'id', empty: 'No styles for these filters.' });

    var tools = h('div', { class: 'toolbar' }, E.count,
      this.canEdit() && App.me.role !== 'qc' ? h('button', { class: 'btn small', type: 'button', text: 'Add style', onclick: function () { self.openAdd(); } }) : null,
      (isAdmin() || (this.isHead() && this.canEdit())) ? h('button', { class: 'btn small secondary', type: 'button', text: 'Bulk import', onclick: function () { self.openBulk(); } }) : null,
      h('button', { class: 'btn small secondary', type: 'button', text: 'Projects', onclick: function () { self.openProjects(); } }),
      h('button', { class: 'btn small secondary', type: 'button', text: 'Download Excel', onclick: function () {
        exportXlsx('Styles ' + seasonCode(App.season) + ' ' + todayKarachi() + '.xlsx', 'Styles', self.cols, self.filtered());
      } }),
      h('button', { class: 'btn small secondary', type: 'button', text: 'Refresh', onclick: function () { self.refresh(); } }));
    add(box, [h('div', { class: 'asof' }, E.asof), E.tiles,
      h('div', { class: 'filters' },
        h('div', null, h('label', { text: 'Search' }), E.q),
        isAdmin() ? h('div', null, h('label', { text: 'Team' }), E.team) : null,
        h('div', null, h('label', { text: 'Merchandiser' }), E.merch),
        h('div', null, h('label', { text: 'Project' }), E.project),
        h('div', null, h('label', { text: 'Process flow status' }), E.step),
        isAdmin() ? h('div', null, h('label', { text: 'KPI' }), E.kpi) : null,
        isAdmin() ? h('div', null, h('label', { class: 'checkline' }, E.deleted, 'Show deleted styles')) : null),
      tools, this.table.el]);
  },

  async load() {
    var self = this, season = App.season;
    this.el.count.textContent = 'Loading…';
    try {
      var res = await Promise.all([
        selectAll(function () { var q = sb.from('styles').select('*').eq('season_id', season).order('id'); return q; }),
        selectAll(function () { return sb.from('projects').select('*').eq('season_id', season).order('project_number'); }),
        selectAll(function () { return sb.from('style_remarks').select('style_id,text,written_at').is('deleted_at', null).order('written_at'); }),
        selectAll(function () { return sb.from('change_requests').select('id,style_id,status').not('style_id', 'is', null).in('status', ['pending_head', 'pending_admin']); }),
        isAdmin() ? selectAll(function () { return sb.rpc('styles_kpi', { p_season_id: season }); }) : Promise.resolve([])
      ]);
      this.rows = res[0]; this.projects = res[1];
      this.remarks = {}; res[2].forEach(function (r) { self.remarks[r.style_id] = r; });
      this.pending = {}; res[3].forEach(function (r) { self.pending[r.style_id] = true; });
      this.kpi = {}; res[4].forEach(function (k) { self.kpi[k.style_id] = k; });
      this.loadedFor = season;
      this.el.asof.textContent = 'Season ' + seasonCode(season) + ' · as of ' + fmtTime(new Date().toISOString());
      this.fillFilters();
      this.draw();
    } catch (e) { this.el.count.textContent = ''; toast(errText(e), true); }
  },

  projectOf(id) { return this.projects.find(function (p) { return p.id === id; }); },

  fillFilters() {
    var E = this.el, F = this.f, rows = this.rows;
    var merchIds = Array.from(new Set(rows.map(function (r) { return r.merchandiser_id; })));
    clear(E.merch); add(E.merch, options(merchIds.map(function (i) { return { v: i, t: nameOf(i) }; }).sort(function (a, b) { return a.t.localeCompare(b.t); }), F.merch, 'All'));
    clear(E.team); add(E.team, options(App.lists.teams.map(function (t) { return { v: t.id, t: t.name }; }), F.team, 'All'));
    clear(E.step); add(E.step, options(App.lists.steps.map(function (s) { return { v: s.id, t: s.name }; }), F.step, 'All'));
    clear(E.project); add(E.project, options(this.projects.map(function (p) { return { v: p.id, t: p.project_number + (isAdmin() ? ' (' + teamName(p.team_id) + ')' : '') }; }), F.project, 'All'));
    clear(E.kpi); add(E.kpi, options(['Overdue', 'Due Today', 'Due', 'Delivery Schedule Pending', 'Completed', 'Cancelled', 'Status Missing'].map(function (k) { return { v: k, t: k }; }), F.kpi, 'All'));
  },

  filtered(skipTile) {
    var F = this.f, self = this;
    return this.rows.filter(function (r) {
      if (!F.deleted && r.deleted_at) return false;
      if (F.team && String(r.team_id) !== F.team) return false;
      if (F.merch && r.merchandiser_id !== F.merch) return false;
      if (F.step && String(r.step_id) !== F.step) return false;
      if (F.project && String(r.project_id) !== F.project) return false;
      if (F.kpi && (!self.kpi[r.id] || self.kpi[r.id].kpi !== F.kpi)) return false;
      if (!skipTile && F.tile && !self.tileTest(F.tile, r)) return false;
      if (F.q) {
        var p = self.projectOf(r.project_id);
        var hay = [r.style_code, r.theme, r.category, r.sub_category, r.gender, r.origin, r.fabric_type, p && p.project_number, nameOf(r.merchandiser_id), factoryName(r.factory_id)].join(' ').toLowerCase();
        if (hay.indexOf(F.q) < 0) return false;
      }
      return true;
    });
  },
  tileTest(t, r) {
    var st = stepOf(r.step_id), k = this.kpi[r.id];
    if (isAdmin()) return t === 'all' || (k && k.kpi === t);
    var today = todayKarachi(), in7 = new Date(Date.now() + 7 * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
    if (t === 'all') return true;
    if (t === 'due7') return !r.delivered && r.delivery_date && r.delivery_date >= today && r.delivery_date <= in7 && !(st && st.is_cancel);
    if (t === 'delivered') return r.delivered;
    if (t === 'cancelled') return st && st.is_cancel;
    if (t === 'pending') return !!this.pending[r.id];
    return true;
  },

  draw() {
    var self = this, F = this.f, base = this.filtered(true), rows = this.filtered();
    var tiles = isAdmin()
      ? [['all', 'All styles', ''], ['Overdue', 'Overdue', 'bad'], ['Due Today', 'Due today', 'warn'], ['Due', 'Due', 'ok'],
         ['Delivery Schedule Pending', 'Schedule pending', ''], ['Completed', 'Completed', ''], ['Cancelled', 'Cancelled', '']]
      : [['all', 'My styles', ''], ['due7', 'Due in 7 days', 'warn'], ['delivered', 'Delivered', 'ok'], ['cancelled', 'Cancelled', ''], ['pending', 'Waiting for approval', 'warn']];
    var T = clear(this.el.tiles);
    tiles.forEach(function (t) {
      var n = base.filter(function (r) { return self.tileTest(t[0], r); }).length;
      T.appendChild(h('div', { class: 'tile ' + t[2] + (F.tile === t[0] ? ' sel' : ''), onclick: function () { F.tile = F.tile === t[0] || t[0] === 'all' ? '' : t[0]; self.draw(); } },
        h('div', { class: 'k', text: t[1] }), h('div', { class: 'v', text: fmtNum(n) }),
        h('div', { class: 's', text: base.length ? Math.round(n * 100 / base.length) + '%' : '' })));
    });
    this.el.count.textContent = fmtNum(rows.length) + ' style(s)';
    this.table.render(rows);
  },

  async openById(id) {
    if (this.loadedFor !== App.season) await this.load();
    var r = this.rows.find(function (x) { return x.id === id; });
    if (!r) {
      var q = await sb.from('styles').select('*').eq('id', id).maybeSingle();
      r = q.data;
      if (r && r.season_id !== App.season) { toast('This style is in season ' + seasonCode(r.season_id) + '. Choose that season to see it in the list.'); }
    }
    if (r) this.openEdit(r); else toast('This style is not available to you.', true);
  },

  merchChoices(teamOnly) {
    var me = App.me;
    var list = App.lists.people.filter(function (p) { return p.active && (p.role === 'merchandiser' || p.role === 'head'); });
    if (me.role === 'merchandiser') { var ok = [me.id].concat(me.also_handles || []); list = list.filter(function (p) { return ok.indexOf(p.id) >= 0; }); }
    else if (me.role === 'head') list = list.filter(function (p) { return p.team_id === me.team_id; });
    if (teamOnly) list = list.filter(function (p) { return p.team_id === teamOnly; });
    return list.map(function (p) { return { v: p.id, t: p.display_name + (isAdmin() ? ' (' + teamName(p.team_id) + ')' : '') }; });
  },
  projectChoices(teamId, current) {
    return this.projects.filter(function (p) { return p.team_id === teamId && (p.status !== 'rejected' || p.id === current); })
      .map(function (p) { return { v: p.id, t: p.project_number + (p.status === 'pending' ? ' (waiting for Admin)' : '') }; });
  },

  // builds the field inputs; d = current values (keys as the server uses)
  form(d, editable, isNew) {
    var self = this, I = {}, adm = isAdmin();
    function inp(k, type) { I[k] = h('input', { type: type || 'text', value: d[k] == null ? '' : d[k], disabled: !editable }); return I[k]; }
    function sel(k, list, blank) { I[k] = h('select', { disabled: !editable }, options(list, d[k], blank)); return I[k]; }
    var merchTeam = function () { var p = person(I.merchandiser_id.value); return p ? p.team_id : null; };
    sel('merchandiser_id', this.merchChoices(), 'Choose…');
    I.project_id = h('select', { disabled: !editable });
    function fillProjects() {
      var t = merchTeam(); clear(I.project_id);
      add(I.project_id, options(t ? self.projectChoices(t, d.project_id) : [], d.project_id, t ? 'Choose…' : 'Choose the merchandiser first'));
    }
    I.merchandiser_id.addEventListener('change', fillProjects); fillProjects();
    inp('style_code'); if (!isNew && !adm) I.style_code.disabled = true;
    var stepList = App.lists.steps.filter(function (s) { return s.active || s.id === d.step_id; }).map(function (s) { return { v: s.id, t: s.name }; });
    sel('step_id', stepList, 'Choose…');
    sel('factory_id', App.lists.factories.filter(function (f) { return f.active || f.id === d.factory_id; }).map(function (f) { return { v: f.id, t: f.name }; }), 'Choose…');
    sel('launch_month', MONTHS.map(function (m, i) { return { v: i + 1, t: m }; }), 'Choose…');
    I.delivery_date = h('input', { type: 'date', value: d.delivered ? '' : (d.delivery_date || ''), disabled: !editable || d.delivered });
    I.delivered = h('input', { type: 'checkbox', checked: !!d.delivered, disabled: !editable });
    I.delivered.addEventListener('change', function () { I.delivery_date.disabled = this.checked || !editable; });
    var F = function (label, el, need) { return h('div', null, h('label', null, label, need ? h('span', { class: 'tag req', text: 'required' }) : null), el); };
    var grid = h('div', { class: 'grid2' },
      F('Merchandiser', I.merchandiser_id, isNew), F('Project Number', I.project_id, isNew), F('Style', I.style_code, isNew),
      F('Gender', inp('gender'), isNew), F('Origin', inp('origin'), isNew), F('Category', inp('category'), isNew),
      F('Sub-Category', inp('sub_category'), isNew), F('PO Qty', inp('po_qty', 'number'), isNew), F('Rec Qty', inp('rec_qty', 'number')),
      F('Factory', I.factory_id, isNew), F('Process flow status', I.step_id, isNew), F('Theme', inp('theme'), isNew),
      F('Launch Month', I.launch_month, isNew), F('Fabric Type', inp('fabric_type'), isNew),
      h('div', null, h('label', { text: 'Delivery Date' }), I.delivery_date, h('label', { class: 'checkline' }, I.delivered, 'Delivered')));
    I.value = function (k) {
      if (k === 'delivery') return I.delivered.checked ? 'Delivered' : (I.delivery_date.value || '');
      return I[k].value;
    };
    return { el: grid, I: I };
  },

  original(r) {
    return {
      project_id: r.project_id == null ? '' : String(r.project_id), style_code: r.style_code || '', gender: r.gender || '', origin: r.origin || '',
      category: r.category || '', sub_category: r.sub_category || '', po_qty: r.po_qty == null ? '' : String(r.po_qty),
      rec_qty: r.rec_qty == null ? '' : String(r.rec_qty), merchandiser_id: r.merchandiser_id || '', factory_id: r.factory_id == null ? '' : String(r.factory_id),
      step_id: r.step_id == null ? '' : String(r.step_id), theme: r.theme || '', launch_month: r.launch_month == null ? '' : String(r.launch_month),
      fabric_type: r.fabric_type || '', delivery: r.delivered ? 'Delivered' : (r.delivery_date || '')
    };
  },

  openAdd() {
    var self = this;
    if (!seasonOpen()) { toast('This season is closed.', true); return; }
    var d = { merchandiser_id: App.me.role === 'merchandiser' ? App.me.id : '' };
    var f = this.form(d, true, true);
    var remark = h('textarea', { placeholder: 'Optional first remark' });
    var err = h('div', { class: 'error' });
    var ov = openModal('Add style', 'Season ' + seasonCode(App.season), h('div', null, f.el, h('label', { text: 'Remark' }), remark, err,
      h('div', { class: 'actions' },
        h('button', { class: 'btn secondary', type: 'button', text: 'Cancel', onclick: function () { ov.close(); } }),
        h('button', { class: 'btn', type: 'button', text: 'Save style', onclick: async function () {
          err.textContent = '';
          var p = { season_id: App.season, remark: remark.value };
          Object.keys(self.original({})).forEach(function (k) { p[k] = f.I.value(k); });
          try {
            await rpc('style_add', { p: p });
            ov.close(); toast('Style ' + p.style_code.toUpperCase() + ' added.'); self.refresh();
          } catch (e) { err.textContent = errText(e); }
        } }))), { size: 'wide' });
  },

  async openEdit(r) {
    var self = this, adm = isAdmin();
    var st = stepOf(r.step_id);
    var locked = (st && st.is_cancel && !adm) || !!r.deleted_at;
    var editable = this.canEdit() && !locked && seasonOpen();
    var orig = this.original(r);
    var f = this.form(Object.assign({}, r, { project_id: r.project_id, merchandiser_id: r.merchandiser_id }), editable, false);
    var newRemark = h('textarea', { placeholder: 'Add a new remark (saved with the changes)', disabled: !editable });
    var reason = h('textarea', { placeholder: 'Why? Needed when a change goes for approval, and for cancel, status back or a delivery date change.', disabled: !editable });
    var err = h('div', { class: 'error' });
    var remarks = await sb.from('style_remarks').select('*').eq('style_id', r.id).order('written_at');
    var reqs = await sb.from('change_requests').select('*').eq('style_id', r.id).in('status', ['pending_head', 'pending_admin']);
    var pendNote = reqs.data && reqs.data.length ? h('div', { class: 'note warn' }, 'Waiting for approval: ', reqs.data.map(function (q) { return q.summary + ' (' + words(q.status) + ')'; }).join('; ')) : null;
    var lockNote = locked ? h('div', { class: 'note info', text: r.deleted_at ? 'This style was deleted' + (r.delete_reason ? ': ' + r.delete_reason : '.') : 'This style is cancelled and locked. Only the Admin can reactivate or edit it.' }) : null;
    var hist = adm ? await this.historyBlock(r.id) : null;
    var body = h('div', null, lockNote, pendNote, f.el,
      h('label', { text: 'Remarks' }), remarksBlock(remarks.data || []), editable ? newRemark : null,
      editable ? h('div', { class: 'reasonbox' }, h('label', { text: 'Reason' }), reason) : null, err,
      h('div', { class: 'actions' },
        adm && !r.deleted_at ? h('button', { class: 'btn danger left', type: 'button', text: 'Delete style', onclick: async function () {
          var why = await confirmBox('Delete style ' + r.style_code, 'The style is hidden from everyone except the Admin and can be restored.', 'Delete', 'Reason');
          if (!why) return;
          try { await rpc('style_delete', { p_id: r.id, p_reason: why }); ov.close(); toast('Style deleted.'); self.refresh(); } catch (e) { toast(errText(e), true); }
        } }) : null,
        adm && r.deleted_at ? h('button', { class: 'btn secondary left', type: 'button', text: 'Restore style', onclick: async function () {
          try { await rpc('style_restore', { p_id: r.id }); ov.close(); toast('Style restored.'); self.refresh(); } catch (e) { toast(errText(e), true); }
        } }) : null,
        h('button', { class: 'btn secondary', type: 'button', text: 'Close', onclick: function () { ov.close(); } }),
        editable ? h('button', { class: 'btn', type: 'button', text: 'Save', onclick: async function () {
          err.textContent = '';
          var changes = {};
          Object.keys(orig).forEach(function (k) { var v = f.I.value(k); if (String(v) !== String(orig[k])) changes[k] = v; });
          if (!Object.keys(changes).length && !newRemark.value.trim()) { err.textContent = 'No changes to save.'; return; }
          try {
            var res = await rpc('style_save', { p_id: r.id, p_changes: changes, p_new_remark: newRemark.value, p_reason: reason.value, p_version: r.version });
            var msg = [];
            if (res.applied && res.applied.length) msg.push('Saved: ' + res.applied.join(', '));
            if (newRemark.value.trim()) msg.push('Remark added');
            (res.requests || []).forEach(function (q) { msg.push('Sent for approval (' + (q.level === 'head' ? 'Team Head' : q.level === 'head_admin' ? 'Team Head, then Admin' : 'Admin') + '): ' + q.summary); });
            ov.close(); toast(msg.join(' · ') || 'Saved.'); self.refresh(); Badges.load();
          } catch (e) { err.textContent = errText(e); }
        } }) : null),
      hist, await commentsBlock('style', r.id));
    var ov = openModal('Style ' + r.style_code, 'SR# ' + r.id + ' · ' + teamName(r.team_id) + ' · last changed ' + fmtTime(r.updated_at) + (r.updated_by ? ' by ' + nameOf(r.updated_by) : ''), body, { size: 'wide' });
  },

  async historyBlock(id) {
    var r = await sb.from('activity_log').select('*').eq('entity', 'style').eq('entity_id', String(id)).order('at', { ascending: false }).limit(100);
    var box = h('div', { class: 'history' }, h('h3', { text: 'History' }));
    if (r.error || !r.data.length) { box.appendChild(h('div', { class: 'muted', text: 'No history yet.' })); return box; }
    r.data.filter(function (a) { return a.field !== 'last_change_reason' && a.field !== 'version'; }).forEach(function (a) {
      var rule = App.lists.rules.find(function (x) { return x.field === a.field; });
      var fl = a.field ? (rule ? rule.label : words(a.field)) : '';
      box.appendChild(h('div', { class: 'item' }, h('b', { text: a.change_type }), fl ? ' · ' + fl : '',
        a.field ? ': ' + (a.old_value || '(blank)') + ' → ' + (a.new_value || '(blank)') : '',
        a.reason ? h('div', { class: 'm', text: 'Reason: ' + a.reason }) : null,
        h('div', { class: 'm', text: (nameOf(a.user_id) || 'System') + ' · ' + fmtTime(a.at) })));
    });
    return box;
  },

  // ---------- projects ----------
  async openProjects() {
    var self = this, adm = isAdmin(), me = App.me;
    var canManage = adm || (me.role === 'head' && me.styles_access === 'edit');
    var body = h('div');
    var ov = openModal('Projects · ' + seasonCode(App.season), canManage ? 'A new project from a Team Head waits for the Admin.' : 'Projects of your team.', body, { size: 'wide' });
    async function draw() {
      var r = await selectAll(function () { return sb.from('projects').select('*').eq('season_id', App.season).order('project_number'); });
      self.projects = r;
      clear(body);
      if (canManage) {
        var num = h('input', { type: 'text', placeholder: 'New project number' });
        var team = h('select', null, options(App.lists.teams.map(function (t) { return { v: t.id, t: t.name }; }), adm ? '' : me.team_id, adm ? 'Team…' : null));
        if (!adm) team.disabled = true;
        body.appendChild(h('div', { class: 'inline' }, h('div', null, h('label', { text: 'Project number' }), num), h('div', null, h('label', { text: 'Team' }), team),
          h('button', { class: 'btn', type: 'button', text: 'Add project', onclick: async function () {
            try { await rpc('project_add', { p_season: App.season, p_team: +team.value, p_number: num.value }); toast(adm ? 'Project added.' : 'Project sent to the Admin for approval.'); draw(); Badges.load(); }
            catch (e) { toast(errText(e), true); }
          } })));
      }
      var cols = [
        { k: 'project_number', t: 'Project Number' }, { k: 'team', t: 'Team', get: function (p) { return teamName(p.team_id); } },
        { k: 'status', t: 'Status', get: function (p) { return pill(words(p.status)); } },
        { k: 'styles', t: 'Styles', num: true, get: function (p) { return self.rows.filter(function (s) { return s.project_id === p.id && !s.deleted_at; }).length; } },
        { k: 'by', t: 'Added by', get: function (p) { return nameOf(p.created_by); } },
        { k: 'act', t: '', get: function (p) {
          if (!canManage || (!adm && p.team_id !== me.team_id)) return '';
          return h('span', null,
            adm && p.status === 'pending' ? h('button', { class: 'btn small ok', type: 'button', text: 'Approve', onclick: async function () {
              try { await rpc('project_set_status', { p_id: p.id, p_approve: true }); draw(); Badges.load(); } catch (e) { toast(errText(e), true); }
            } }) : null, ' ',
            adm && p.status === 'pending' ? h('button', { class: 'btn small danger', type: 'button', text: 'Reject', onclick: async function () {
              var n = await confirmBox('Reject project ' + p.project_number, '', 'Reject', 'Why?'); if (!n) return;
              try { await rpc('project_set_status', { p_id: p.id, p_approve: false, p_note: n }); draw(); Badges.load(); } catch (e) { toast(errText(e), true); }
            } }) : null, ' ',
            p.status !== 'rejected' ? h('button', { class: 'btn small secondary', type: 'button', text: 'Rename', onclick: async function () {
              var n = prompt('New project number for ' + p.project_number + ':', p.project_number); if (!n) return;
              var why = adm ? '' : prompt('Reason (at least 10 characters):', '');
              try { var res = await rpc('project_rename', { p_id: p.id, p_number: n, p_reason: why }); toast(res.status === 'applied' ? 'Renamed.' : 'Sent to the Admin for approval.'); draw(); }
              catch (e) { toast(errText(e), true); }
            } }) : null, ' ',
            p.status !== 'rejected' ? h('button', { class: 'btn small danger', type: 'button', text: 'Remove', onclick: async function () {
              var why = await confirmBox('Remove project ' + p.project_number, 'Only a project that no style uses can be removed.', 'Remove', 'Reason'); if (!why) return;
              try { var res = await rpc('project_remove', { p_id: p.id, p_reason: why }); toast(res.status === 'applied' ? 'Removed.' : 'Sent to the Admin for approval.'); draw(); }
              catch (e) { toast(errText(e), true); }
            } }) : null);
        } }];
      var t = makeTable(cols, null, { sort: 'project_number', empty: 'No projects yet.' });
      body.appendChild(t.el); t.render(r);
      body.appendChild(h('div', { class: 'actions' }, h('button', { class: 'btn secondary', type: 'button', text: 'Close', onclick: function () { ov.close(); self.draw(); } })));
    }
    draw().catch(function (e) { toast(errText(e), true); });
  },

  // ---------- bulk import ----------
  bulkKeys: {
    'project number': 'project', 'project': 'project', 'style': 'style_code', 'updated final style': 'style_code', 'gender': 'gender', 'origin': 'origin',
    'category': 'category', 'sub-category': 'sub_category', 'sub category': 'sub_category', 'po qty': 'po_qty', 'rec qty': 'rec_qty',
    'merchandiser': 'merchandiser', 'factory': 'factory', 'process flow status': 'status', 'status': 'status', 'theme': 'theme',
    'launch month': 'launch_month', 'fabric type': 'fabric_type', 'delivery date': 'delivery', 'remarks': 'remark', 'remark': 'remark'
  },
  openBulk() {
    var self = this;
    var header = ['Project Number', 'Style', 'Gender', 'Origin', 'Category', 'Sub-Category', 'PO Qty', 'Rec Qty', 'Merchandiser', 'Factory',
      'Process flow status', 'Theme', 'Launch Month', 'Fabric Type', 'Delivery Date', 'Remarks'];
    var ta = h('textarea', { class: 'paste', placeholder: 'Copy the rows from Excel (with the header row) and paste them here.' });
    var reason = h('textarea', { placeholder: 'Reason for the bulk import (at least 10 characters)' });
    var out = h('div'), err = h('div', { class: 'error' });
    var rows = null;
    var sendBtn = h('button', { class: 'btn', type: 'button', text: isAdmin() ? 'Add the styles' : 'Send to the Admin', disabled: true, onclick: async function () {
      err.textContent = '';
      try {
        var res = await rpc('bulk_import_send', { p_season: App.season, p_rows: rows, p_reason: reason.value });
        ov.close(); toast(res.status === 'added' ? res.added + ' styles added.' : 'Sent to the Admin for approval.'); self.refresh(); Badges.load();
      } catch (e) { err.textContent = errText(e); }
    } });
    var ov = openModal('Bulk import of styles', 'Season ' + seasonCode(App.season) + '. Columns (any order): ' + header.join(', ') + '.',
      h('div', null, h('div', { class: 'toolbar' }, h('button', { class: 'btn small secondary', type: 'button', text: 'Copy the header row', onclick: function () {
        navigator.clipboard.writeText(header.join('\t')).then(function () { toast('Header row copied. Paste it in Excel.'); });
      } })), ta, h('label', { text: 'Reason' }), reason, err, out,
        h('div', { class: 'actions' }, h('button', { class: 'btn secondary', type: 'button', text: 'Close', onclick: function () { ov.close(); } }),
          h('button', { class: 'btn secondary', type: 'button', text: 'Check the rows', onclick: async function () {
            err.textContent = ''; clear(out); sendBtn.disabled = true;
            try {
              rows = parsePaste(ta.value, self.bulkKeys);
              var res = await rpc('bulk_import_check', { p_season: App.season, p_rows: rows });
              var bad = res.filter(function (x) { return !x.ok; }).length;
              out.appendChild(h('div', { class: 'note ' + (bad ? 'bad' : 'info'), text: bad ? bad + ' of ' + res.length + ' rows have errors. Fix them in Excel and paste again.' : 'All ' + res.length + ' rows are fine.' }));
              var t = makeTable([{ k: 'line', t: 'Row', num: true }, { k: 'style', t: 'Style', get: function (x) { return x.data.style_label; } },
                { k: 'm', t: 'Merchandiser', get: function (x) { return x.data.merchandiser || ''; } },
                { k: 'ok', t: 'Check', get: function (x) { return x.ok ? h('span', { class: 'okc', text: 'OK' }) : h('span', { class: 'errs', text: x.errors.join('; ') }); } }], null, { perPage: 500 });
              out.appendChild(t.el); t.render(res);
              sendBtn.disabled = bad > 0;
            } catch (e) { err.textContent = errText(e); }
          } }), sendBtn)), { size: 'wide', sticky: true });
  }
};
App.tabs.styles = Styles;
