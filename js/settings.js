// Style Tracker: the Admin's Settings tab (seasons, process steps, approval rules, factories).
// The old tracker kept these in the Sheet; on Supabase the Admin changes them here.
'use strict';

function fillSeasonSelect() {
  var sel = $('seasonSel'); if (!sel) return;
  clear(sel);
  App.lists.seasons.forEach(function (x) { sel.appendChild(h('option', { value: x.id, text: x.code + (x.status === 'closed' ? ' (closed)' : ''), selected: x.id === App.season })); });
}

// ---------- Settings ----------
var Settings = {
  async show(box) {
    clear(box);
    try { await loadLists(); } catch (e) { toast(errText(e), true); }
    add(box, h('div', { class: 'setgrid' }, this.seasons(), this.steps(), this.rules(), this.factories(), this.backup(), this.info()));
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

  // Supabase: data backup to Google Drive (every night at 12 AM, or now)
  backup() {
    var out = h('div', { class: 'muted' });
    var btn = h('button', { class: 'btn small', type: 'button', text: 'Backup now', onclick: async function () {
      btn.disabled = true; btn.textContent = 'Backing up…'; clear(out); out.textContent = 'This takes up to a minute.';
      try {
        var r = await callFunction('drive-backup', { action: 'run' }, true);
        clear(out); add(out, [h('span', { text: 'Backup saved in Google Drive. ' }), h('a', { href: r.url, target: '_blank', rel: 'noopener', text: 'Open the backup' })]);
        toast('Backup saved in Google Drive');
      } catch (e) { out.textContent = ''; toast(errText(e), true); }
      btn.disabled = false; btn.textContent = 'Backup now';
    } });
    return this.card('Backup to Google Drive', 'Every night at 12 AM (Pakistan time) all data is saved as a Google Sheet in the "Style Tracker Backups" folder of the Salt Ideas Google Drive. Backups older than 30 days are removed. If a backup fails, an email goes to that account.',
      h('div', null, h('div', { class: 'actions' }, btn), out));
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
