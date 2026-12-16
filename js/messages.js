// Style Tracker: Messages tab (talk to the Admin, announcements, groups; the Admin side sees all).
'use strict';

var Messages = {
  convs: [], current: null, msgs: [], pins: {},

  async show(box) {
    if (!box.dataset.built) { this.build(box); box.dataset.built = '1'; }
    if (!isAdmin() && !this.ensured) { await rpc('my_admin_conversation').catch(function () {}); this.ensured = true; }
    await this.loadList();
    if (this.current) await this.openConv(this.current);
  },
  seasonChanged() {},
  async refresh() { await this.loadList(); if (this.current) await this.loadMsgs(); },

  build(box) {
    var self = this;
    this.el = {
      list: h('div', { class: 'convlist' }), head: h('div', { class: 'mc-head' }), pins: h('div', { class: 'mc-pins' }),
      body: h('div', { class: 'mc-body' }), text: h('textarea', { placeholder: 'Write a message… (Enter sends, Shift+Enter for a new line)' }),
      send: h('button', { class: 'btn', type: 'button', text: 'Send' }), foot: h('div', { class: 'seen' })
    };
    var E = this.el;
    E.send.addEventListener('click', function () { self.send(); });
    E.text.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); self.send(); } });
    var tools = isAdmin() ? h('div', { class: 'convnew' },
      h('button', { class: 'btn small', type: 'button', text: 'New conversation', onclick: function () { self.openNew(); } }),
      h('button', { class: 'btn small secondary', type: 'button', text: 'New group', onclick: function () { self.editGroup(null); } })) : null;
    add(box, h('div', { class: 'msgwrap' },
      h('div', { class: 'msgside' }, tools, E.list),
      h('div', { class: 'msgconv' }, E.head, E.pins, E.body, h('div', { class: 'mc-compose' }, E.text, E.send), E.foot)));
    this.empty();
  },

  empty() {
    clear(this.el.head).appendChild(h('div', { class: 'muted', text: 'Choose a conversation.' }));
    clear(this.el.body); clear(this.el.pins); clear(this.el.foot);
    this.el.text.disabled = true; this.el.send.disabled = true;
  },

  async loadList() {
    try { this.convs = await rpc('messages_overview'); } catch (e) { toast(errText(e), true); return; }
    var self = this, L = clear(this.el.list);
    if (!this.convs.length) L.appendChild(h('div', { class: 'muted', text: 'No conversations yet.' }));
    this.convs.forEach(function (c) {
      L.appendChild(h('div', { class: 'mth' + (c.id === self.current ? ' on' : '') + (c.active === false ? ' closed' : ''), onclick: function () { self.openConv(c.id); } },
        h('div', { class: 'mth-top' }, h('span', { class: 'mth-title', text: c.title || 'Conversation' }), c.unread ? h('span', { class: 'badge', text: c.unread }) : null),
        h('div', { class: 'mth-last', text: c.last_text ? (c.last_sender ? c.last_sender + ': ' : '') + c.last_text : 'No messages yet.' }),
        c.last_at ? h('div', { class: 'mth-sub', text: fmtTime(c.last_at) }) : null));
    });
  },

  conv(id) { return this.convs.find(function (c) { return c.id === id; }); },

  async openConv(id) {
    this.current = id;
    if (App.current !== 'messages') { showTab('messages'); return; }
    if (!this.conv(id)) await this.loadList();
    var c = this.conv(id);
    if (!c) { this.empty(); toast('This conversation is not available.', true); return; }
    var self = this, H = clear(this.el.head);
    var kindText = { user_admin: isAdmin() ? 'Conversation with the user' : 'Your conversation with the Admin', admin_dm: 'Private (Admin side)', announcement: 'For everyone', group: c.team_id ? 'Team group' : 'Group' }[c.kind];
    H.appendChild(h('div', null, h('b', { text: c.title }), h('span', { class: 'muted', text: '  ' + kindText + (c.active === false ? ' · closed' : '') })));
    if (isAdmin() && c.kind === 'group') H.appendChild(h('button', { class: 'btn small secondary', type: 'button', text: 'Group settings', onclick: function () { self.editGroup(c); } }));
    var canWrite = (c.kind !== 'announcement' || isAdmin()) && c.active !== false;
    this.el.text.disabled = !canWrite; this.el.send.disabled = !canWrite;
    this.el.text.placeholder = canWrite ? 'Write a message… (Enter sends, Shift+Enter for a new line)' : (c.kind === 'announcement' ? 'Only the Admin side posts announcements.' : 'This group is closed.');
    Array.prototype.forEach.call(this.el.list.children, function (x) { x.classList.remove('on'); });
    await this.loadMsgs();
    await rpc('conversation_mark_read', { p_conv: id }).catch(function () {});
    this.loadList(); Badges.load();
  },

  async loadMsgs() {
    var id = this.current, self = this;
    var res = await Promise.all([
      selectAll(function () { return sb.from('messages').select('*').eq('conversation_id', id).order('sent_at'); }),
      sb.from('message_reads').select('*').eq('conversation_id', id)
    ]);
    if (id !== this.current) return;
    this.msgs = res[0];
    var ids = this.msgs.map(function (m) { return m.id; });
    this.pins = {};
    if (ids.length) {
      var p = await sb.from('message_pins').select('*').in('message_id', ids.slice(-500));
      (p.data || []).forEach(function (x) { self.pins[x.message_id] = x; });
    }
    this.drawMsgs(res[1].data || []);
  },

  drawMsgs(reads) {
    var self = this, me = App.me, c = this.conv(this.current) || {};
    var B = clear(this.el.body);
    var live = this.msgs.filter(function (m) { return !m.deleted_at || isAdmin(); });
    if (!live.length) B.appendChild(h('div', { class: 'muted', text: 'No messages yet. Say hello.' }));
    live.forEach(function (m) {
      var mineMsg = m.sender_id === me.id;
      var acts = h('span', { class: 'macts' });
      if (!m.deleted_at && (isAdmin() || (c.kind === 'user_admin' && c.user_id === me.id))) {
        acts.appendChild(h('button', { class: 'bact', type: 'button', text: self.pins[m.id] ? 'Unpin' : 'Pin', onclick: async function () {
          try { await rpc('message_pin', { p_id: m.id, p_pin: !self.pins[m.id] }); self.loadMsgs(); } catch (e) { toast(errText(e), true); }
        } }));
      }
      if (!m.deleted_at && isAdmin() && (c.kind !== 'admin_dm' || mineMsg)) {
        acts.appendChild(h('button', { class: 'bact', type: 'button', text: 'Edit', onclick: async function () {
          var t = prompt('Edit the message:', m.text); if (t === null || !t.trim()) return;
          try { await rpc('message_edit', { p_id: m.id, p_text: t }); self.loadMsgs(); } catch (e) { toast(errText(e), true); }
        } }));
        acts.appendChild(h('button', { class: 'bact', type: 'button', text: 'Delete', onclick: async function () {
          var ok = await confirmBox('Delete message', m.text.slice(0, 200), 'Delete'); if (!ok) return;
          try { await rpc('message_delete', { p_id: m.id }); self.loadMsgs(); } catch (e) { toast(errText(e), true); }
        } }));
      }
      B.appendChild(h('div', { class: 'bub' + (mineMsg ? ' mine' : '') + (m.deleted_at ? ' del' : '') },
        h('div', { class: 'bt', text: (self.pins[m.id] ? '📌 ' : '') + m.text }),
        m.context && m.context.kind === 'ai_help' && isAdmin() ? h('div', { class: 'ctxbox', text: helpContextText(m.context) })
          : m.context && m.context.screen && m.context.screen !== 'Messages' ? h('div', { class: 'ctxbox', text: 'From screen: ' + m.context.screen }) : null,
        h('div', { class: 'bm' }, (mineMsg ? 'You' : (nameOf(m.sender_id) || 'User')) + ' · ' + fmtTime(m.sent_at) + (m.edited_at ? ' (edited)' : '') + (m.deleted_at ? ' (deleted)' : ''), acts)));
    });
    B.scrollTop = B.scrollHeight;
    var P = clear(this.el.pins);
    var pinned = this.msgs.filter(function (m) { return self.pins[m.id] && !m.deleted_at; });
    if (pinned.length) P.appendChild(h('div', null, h('b', { text: 'Pinned: ' }), pinned.map(function (m) { return h('div', { class: 'pin', text: '📌 ' + m.text.slice(0, 140) }); })));
    var F = clear(this.el.foot);
    var lastMine = live.filter(function (m) { return m.sender_id === me.id && !m.deleted_at; }).pop();
    if (lastMine) {
      var seen = reads.filter(function (r) { return r.user_id !== me.id && r.last_read_at >= lastMine.sent_at; }).map(function (r) { return nameOf(r.user_id); }).filter(Boolean);
      if (seen.length) F.appendChild(h('span', { class: 'muted', text: 'Seen by ' + seen.join(', ') }));
    }
  },

  async send() {
    var t = this.el.text.value.trim();
    if (!t || !this.current) return;
    this.el.send.disabled = true;
    try {
      await rpc('message_send', { p_conv: this.current, p_text: t, p_context: { screen: 'Messages' } });
      this.el.text.value = '';
      await this.loadMsgs(); this.loadList();
    } catch (e) { toast(errText(e), true); }
    this.el.send.disabled = false;
    this.el.text.focus();
  },

  // realtime: a message was added or changed somewhere the user can see
  onLive(p) {
    var row = p && (p.new || p.old) || {};
    if (App.current !== 'messages') return;
    if (row.conversation_id === this.current) {
      var self = this;
      this.loadMsgs().then(function () { if (document.visibilityState === 'visible') rpc('conversation_mark_read', { p_conv: self.current }).catch(function () {}); });
    }
    this.loadList();
  },

  openNew() {
    var self = this;
    var sel = h('select', null, options(App.lists.people.filter(function (p) { return p.active && p.id !== App.me.id; })
      .map(function (p) { return { v: p.id, t: p.display_name + ' (' + words(p.role) + ')' }; }), '', 'Choose a person…'));
    var ov = openModal('New conversation', 'Opens the conversation with this person (a private one for another Admin / Sub Admin).', h('div', null, sel,
      h('div', { class: 'actions' }, h('button', { class: 'btn secondary', type: 'button', text: 'Cancel', onclick: function () { ov.close(); } }),
        h('button', { class: 'btn', type: 'button', text: 'Open', onclick: async function () {
          if (!sel.value) return;
          try { var id = await rpc('admin_open_conversation', { p_user: sel.value }); ov.close(); await self.loadList(); self.convs.find(function (c) { return c.id === id; }) || self.convs.push({ id: id, kind: 'user_admin', title: nameOf(sel.value), active: true }); self.openConv(id); }
          catch (e) { toast(errText(e), true); }
        } }))), { size: 'narrow' });
  },

  async editGroup(c) {
    var self = this;
    var members = [];
    if (c) { var r = await sb.from('conversation_members').select('user_id').eq('conversation_id', c.id); members = (r.data || []).map(function (x) { return x.user_id; }); }
    var name = h('input', { type: 'text', value: c ? c.title : '', placeholder: 'Group name' });
    var active = h('input', { type: 'checkbox', checked: !c || c.active !== false });
    var auto = c && c.team_id;
    var boxes = {};
    var list = h('div', { class: 'checks' }, App.lists.people.filter(function (p) { return p.active || members.indexOf(p.id) >= 0; }).map(function (p) {
      boxes[p.id] = h('input', { type: 'checkbox', checked: members.indexOf(p.id) >= 0, disabled: !!auto });
      return h('label', { class: 'checkline' }, boxes[p.id], p.display_name + ' (' + words(p.role) + (p.team_id ? ', ' + teamName(p.team_id) : '') + ')');
    }));
    var ov = openModal(c ? 'Group settings' : 'New group', auto ? 'Team group: members follow the team automatically.' : 'Choose the members.', h('div', null,
      h('label', { text: 'Name' }), name, c ? h('label', { class: 'checkline' }, active, 'Group open (untick to close it)') : null,
      h('label', { text: 'Members' }), list,
      h('div', { class: 'actions' }, h('button', { class: 'btn secondary', type: 'button', text: 'Cancel', onclick: function () { ov.close(); } }),
        h('button', { class: 'btn', type: 'button', text: 'Save group', onclick: async function () {
          var p = { id: c ? c.id : null, name: name.value, active: active.checked };
          if (!auto) p.member_ids = Object.keys(boxes).filter(function (k) { return boxes[k].checked; });
          try { var id = await rpc('group_save', { p: p }); ov.close(); toast('Group saved.'); await self.loadList(); self.openConv(id); }
          catch (e) { toast(errText(e), true); }
        } }))), { size: 'wide' });
  }
};
App.tabs.messages = Messages;

// a help request sent from the AI Assistant: what the Admin sees under the message
function helpContextText(c) {
  return ['Help request from the AI Assistant', c.screen ? 'Screen: ' + (c.tab ? words(c.tab) + ' · ' : '') + c.screen : (c.tab ? 'Tab: ' + words(c.tab) : ''),
    c.errors && c.errors.length ? 'Error: ' + c.errors.join(' | ') : '', c.question ? 'Asked the AI: ' + c.question : '',
    c.answer ? 'AI said: ' + c.answer : ''].filter(Boolean).join('\n');
}
