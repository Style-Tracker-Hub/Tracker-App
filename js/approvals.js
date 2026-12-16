// Style Tracker: Approvals tab (waiting for you, your own requests, history).
'use strict';

var Approvals = {
  rows: [], view: 'waiting',
  kindText: {
    style_change: 'Style change', style_cancel: 'Style cancel', style_status_back: 'Status back', style_delivery_remove: 'Delivery date removed',
    project_new: 'New project', project_rename: 'Project rename', project_remove: 'Project remove', style_bulk_import: 'Bulk import of styles',
    payment_change: 'Payment change', payment_partial: 'Partial payment'
  },
  levelText: { head: 'Team Head', admin: 'Admin', head_admin: 'Team Head, then Admin' },
  styleKinds: ['style_change', 'style_cancel', 'style_status_back', 'style_delivery_remove'],

  canDecide(q) {
    var m = App.me;
    if (q.status !== 'pending_head' && q.status !== 'pending_admin') return false;
    if (m.is_admin) return true;
    return m.role === 'head' && q.status === 'pending_head' && q.team_id === m.team_id && q.requested_by !== m.id && this.styleKinds.indexOf(q.kind) >= 0;
  },

  // number for the tab badge
  async waitingCount() {
    if (!App.me || App.me.role === 'qc') return 0;
    var q = sb.from('change_requests').select('id,status,team_id,requested_by,kind').in('status', App.me.is_admin ? ['pending_head', 'pending_admin'] : ['pending_head']);
    var r = await q;
    if (r.error) return 0;
    var self = this;
    return r.data.filter(function (x) { return self.canDecide(x); }).length;
  },

  async show(box) {
    if (!box.dataset.built) { this.build(box); box.dataset.built = '1'; }
    await this.load();
  },
  seasonChanged() {},
  async refresh() { await this.load(); },

  build(box) {
    var self = this;
    this.el = { views: h('div', { class: 'tiles' }), count: h('span', { class: 'count' }), list: h('div') };
    add(box, [this.el.views, h('div', { class: 'toolbar' }, this.el.count,
      h('button', { class: 'btn small secondary', type: 'button', text: 'Refresh', onclick: function () { self.refresh(); } })), this.el.list]);
  },

  async load() {
    try {
      var open = await selectAll(function () { return sb.from('change_requests').select('*').in('status', ['pending_head', 'pending_admin']).order('requested_at'); });
      var done = await sb.from('change_requests').select('*').not('status', 'in', '(pending_head,pending_admin)').order('requested_at', { ascending: false }).limit(300);
      if (done.error) throw done.error;
      this.open = open; this.done = done.data;
      this.draw();
    } catch (e) { toast(errText(e), true); }
  },

  draw() {
    var self = this, me = App.me;
    var groups = {
      waiting: this.open.filter(function (q) { return self.canDecide(q); }),
      mine: this.open.filter(function (q) { return q.requested_by === me.id; }),
      others: me.is_admin || me.role === 'head' ? this.open.filter(function (q) { return !self.canDecide(q) && q.requested_by !== me.id; }) : [],
      history: this.done
    };
    var V = clear(this.el.views);
    [['waiting', 'Waiting for you', 'warn'], ['mine', 'My open requests', ''], ['others', 'Other open requests', ''], ['history', 'History (last 300)', '']].forEach(function (v) {
      if (v[0] === 'others' && !(me.is_admin || me.role === 'head')) return;
      V.appendChild(h('div', { class: 'tile ' + v[2] + (self.view === v[0] ? ' sel' : ''), onclick: function () { self.view = v[0]; self.draw(); } },
        h('div', { class: 'k', text: v[1] }), h('div', { class: 'v', text: fmtNum(groups[v[0]].length) })));
    });
    var rows = groups[this.view] || [];
    this.el.count.textContent = rows.length + ' request(s)';
    var L = clear(this.el.list);
    if (!rows.length) { L.appendChild(h('div', { class: 'muted', text: this.view === 'waiting' ? 'Nothing waiting for you.' : 'No requests.' })); return; }
    rows.forEach(function (q) { L.appendChild(self.card(q)); });
  },

  card(q) {
    var self = this, me = App.me;
    var link = null;
    if (q.style_id) link = h('a', { href: '#', text: 'Open style', onclick: function (e) { e.preventDefault(); showTab('styles'); Styles.openById(q.style_id); } });
    else if (q.payment_id) link = h('a', { href: '#', text: 'Open payment', onclick: function (e) { e.preventDefault(); showTab('payments'); Payments.openById(q.payment_id); } });
    var changes = Array.isArray(q.changes) && q.changes.length && q.changes[0].label ? h('table', { class: 'mini' },
      h('thead', null, h('tr', null, h('th', { text: 'Field' }), h('th', { text: 'Now' }), h('th', { text: 'Asked' }))),
      h('tbody', null, q.changes.map(function (c) { return h('tr', null, h('td', { text: c.label }), h('td', { text: c.old_text || c.old || '(blank)' }), h('td', { text: c.new_text || c.new || '(blank)' })); }))) : null;
    var decided = q.decided_at ? h('div', { class: 'm', text: words(q.status) + ' by ' + nameOf(q.decided_by) + ' · ' + fmtTime(q.decided_at) + (q.decision_note ? ' · Note: ' + q.decision_note : '') }) : null;
    var headStep = q.head_decided_at ? h('div', { class: 'm', text: 'Team Head ' + nameOf(q.head_decided_by) + ' approved · ' + fmtTime(q.head_decided_at) + (q.head_note ? ' · ' + q.head_note : '') }) : null;
    var acts = h('div', { class: 'actions' });
    if (this.canDecide(q)) {
      acts.appendChild(h('button', { class: 'btn small danger', type: 'button', text: 'Reject', onclick: async function () {
        var n = await confirmBox('Reject request', q.summary || '', 'Reject', 'Why are you rejecting it?'); if (!n) return;
        self.decide(q, false, n);
      } }));
      acts.appendChild(h('button', { class: 'btn small ok', type: 'button', text: q.kind === 'style_bulk_import' ? 'Choose rows…' : 'Approve', onclick: function () {
        if (q.kind === 'style_bulk_import') self.openBatch(q); else self.decide(q, true, '');
      } }));
    }
    if (q.requested_by === me.id && (q.status === 'pending_head' || q.status === 'pending_admin')) {
      acts.appendChild(h('button', { class: 'btn small secondary', type: 'button', text: 'Withdraw', onclick: async function () {
        var ok = await confirmBox('Withdraw request', q.summary || '', 'Withdraw'); if (!ok) return;
        try { await rpc('request_withdraw', { p_id: q.id }); toast('Request withdrawn.'); self.refresh(); Badges.load(); if (q.style_id) Styles.loadedFor = null; if (q.payment_id) Payments.loadedFor = null; }
        catch (e) { toast(errText(e), true); }
      } }));
    }
    return h('div', { class: 'reqcard' },
      h('div', { class: 'rq-head' }, h('b', { text: (this.kindText[q.kind] || words(q.kind)) + ' · ' + (q.label || '') }), ' ', pill(words(q.status)),
        h('span', { class: 'muted', text: '  #' + q.id + ' · ' + seasonCode(q.season_id) + (q.team_id ? ' · ' + teamName(q.team_id) : '') + ' · needs ' + (this.levelText[q.level] || q.level) })),
      h('div', { text: q.summary || '' }), changes,
      h('div', { class: 'm', text: 'Asked by ' + nameOf(q.requested_by) + ' · ' + fmtTime(q.requested_at) + ' · Reason: ' + q.reason }),
      headStep, decided, h('div', { class: 'rq-foot' }, link, acts));
  },

  async decide(q, approve, note, lines) {
    try {
      var res = await rpc('request_decide', { p_id: q.id, p_approve: approve, p_note: note || null, p_lines: lines || null });
      var msg = { approved: 'Approved.', rejected: 'Rejected.', forwarded: 'Approved and sent to the Admin.', outdated: res.message || 'Closed as Outdated.' }[res.status] || 'Done.';
      if (res.added != null) msg = res.added + ' style(s) added' + (res.not_added ? ', ' + res.not_added + ' not added (see the batch)' : '') + '.';
      toast(msg, res.status === 'outdated');
      Styles.loadedFor = null; Payments.loadedFor = null;
      this.refresh(); Badges.load();
    } catch (e) { toast(errText(e), true); }
  },

  async openBatch(q) {
    var self = this;
    var r = await sb.from('style_import_rows').select('*').eq('batch_id', q.batch_id).order('line');
    if (r.error) { toast(errText(r.error), true); return; }
    var boxes = {};
    var t = h('table', null, h('thead', null, h('tr', null, h('th', { text: 'Add' }), h('th', { text: 'Row' }), h('th', { text: 'Style' }),
      h('th', { text: 'Merchandiser' }), h('th', { text: 'Project' }), h('th', { text: 'PO Qty' }))),
      h('tbody', null, r.data.map(function (x) {
        boxes[x.line] = h('input', { type: 'checkbox', checked: x.status === 'waiting', disabled: x.status !== 'waiting' });
        var d = x.data || {};
        return h('tr', null, h('td', null, boxes[x.line]), h('td', { class: 'num', text: x.line }), h('td', { text: d.style_label || d.style_code || '' }),
          h('td', { text: d.merchandiser || '' }), h('td', { text: d.project || '' }), h('td', { class: 'num', text: d.po_qty || '' }));
      })));
    var ov = openModal('Bulk import · ' + (q.label || ''), r.data.length + ' rows. Untick the rows that should not be added.', h('div', null,
      h('div', { class: 'tablewrap' }, t),
      h('div', { class: 'actions' }, h('button', { class: 'btn secondary', type: 'button', text: 'Close', onclick: function () { ov.close(); } }),
        h('button', { class: 'btn', type: 'button', text: 'Add the ticked rows', onclick: function () {
          var lines = Object.keys(boxes).filter(function (k) { return boxes[k].checked && !boxes[k].disabled; }).map(Number);
          if (!lines.length) { toast('Tick at least one row, or reject the batch.', true); return; }
          ov.close(); self.decide(q, true, '', lines);
        } }))), { size: 'wide' });
  }
};
App.tabs.approvals = Approvals;
