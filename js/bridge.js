// Style Tracker: the bridge between the old tracker screens (js/tracker.js) and Supabase.
// The old screens called the Apps Script server with google.script.run. Every one of those calls
// is answered here, from the Supabase database, in the same shape the old server gave.
// Every change still goes through a database function, and the database checks the rights again.
'use strict';

var Bridge = (function () {
  var ROLE = { admin: 'Admin', sub_admin: 'Admin', head: 'Head', merchandiser: 'Merchandiser', qc: 'QC', audit: 'Audit' };
  var ROLE_LABEL = { admin: 'Admin', sub_admin: 'Sub Admin', head: 'Head', merchandiser: 'Merchandiser', qc: 'QC', audit: 'Audit' };
  var ROLE_IN = { 'Merchandiser': 'merchandiser', 'Head': 'head', 'QC': 'qc', 'Audit': 'audit', 'Sub Admin': 'sub_admin', 'Admin': 'admin' };
  var CAP = { off: 'Off', view: 'View', edit: 'Edit', own: 'Own', team: 'Team', all: 'All' };
  var PAYROLE = { off: 'Off', view: 'View', entry: 'Entry', merchandiser: 'Merchandiser', qc: 'QC' };
  var PAYROLE_IN = { 'Off': 'off', 'View': 'view', 'Entry': 'entry', 'Merchandiser': 'merchandiser', 'QC': 'qc' };
  var LEVEL_RULE = { none: 'None', head: 'Head', admin: 'Admin', head_admin: 'Head+Admin' };
  var LEVEL_SHORT = { head: 'Head', admin: 'Admin', head_admin: 'Head + Admin' };
  var REQ_TYPE = { style_change: 'Master Data Change', style_cancel: 'Cancel', style_status_back: 'Backward',
    style_delivery_remove: 'Master Data Change', project_new: 'New Project', project_rename: 'Project Rename',
    project_remove: 'Project Removal', style_bulk_import: 'Bulk Style Addition', payment_change: 'Payment Change',
    payment_partial: 'Partial Payment' };
  var STYLE_KINDS = ['style_change', 'style_cancel', 'style_status_back', 'style_delivery_remove'];
  var PAY_STATUS = { pending_approval: 'Pending Approval', pending_merchandiser: 'Pending Merchandiser', pending_qc: 'Pending QC',
    pending_dn: 'Pending DN', complete: 'Complete' };
  // old style field key -> database field
  var SKEY = { style: 'style_code', gender: 'gender', origin: 'origin', category: 'category', subcat: 'sub_category', qty: 'po_qty',
    merch: 'merchandiser_id', factory: 'factory_id', status: 'step_id', theme: 'theme', launch: 'launch_month', delivery: 'delivery',
    fabric: 'fabric_type', project: 'project_id', recQty: 'rec_qty' };
  // database style field -> the old label (approval rules and history use these)
  var SLABEL = { style_code: 'Updated Final Style', gender: 'Gender', origin: 'Origin', category: 'Category', sub_category: 'Sub-Category',
    po_qty: 'PO Qty', merchandiser_id: 'Merchandiser', factory_id: 'Updated Factory', step_id: 'Process flow status', theme: 'Theme',
    launch_month: 'Launch Month', delivery: 'Delivery Date', fabric_type: 'Fabric Type', project_id: 'Project Number', rec_qty: 'Rec Qty' };
  // old payment field key -> database field
  var PKEY = { month: 'month', merch: 'merchandiser_id', supplier: 'supplier_name', invNo: 'invoice_no', invDate: 'invoice_date',
    amount: 'amount', chequeNo: 'cheque_no', chequeDate: 'cheque_date', bank: 'bank_name', chequeRecv: 'cheque_received_date', mDebit: 'merch_debit_amount',
    mDebitReason: 'merch_debit_reason', product: 'product_description', skus: 'skus' };
  // Dec-2026: QC gives no debit (only the merchandiser side gives a DN); Cheque Received Date goes with the cheque details
  var EDITABLE = {
    admin: ['month', 'merch', 'product', 'skus', 'invDate', 'invNo', 'supplier', 'amount', 'chequeNo', 'chequeDate', 'bank', 'chequeRecv', 'mDebit', 'mDebitReason', 'remarks'],
    entry: ['month', 'merch', 'supplier', 'invNo', 'invDate', 'amount', 'chequeNo', 'chequeDate', 'bank', 'chequeRecv', 'mDebit', 'mDebitReason'],
    merch: ['product', 'skus', 'mDebit', 'mDebitReason'],
    qc: [], view: [], audit: [] };

  var C = { kpi: {}, styles: {}, remarks: {}, payRemarks: {}, conv: {}, overview: null, aiReady: null, profiles: null };

  // ---------- small helpers ----------
  function fail(m) { throw new Error(m); }
  function chk(r) { if (r.error) throw r.error; return r.data; }
  function pad(id) { return id == null || id === '' ? '' : 'P' + ('000' + id).slice(-Math.max(4, String(id).length)); }
  function pid(s) { var n = Number(String(s || '').replace(/^P/i, '')); if (!n) fail('Payment not found.'); return n; }
  var KF = {};
  function kparts(ts) {   // date parts in Pakistan time
    var d = new Date(ts), f = KF.f || (KF.f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short', hourCycle: 'h23' }));
    var o = {}; f.formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
    return o;
  }
  function kDate(ts) { if (!ts) return ''; var p = kparts(ts); return p.day + '-' + MONTHS[+p.month - 1] + '-' + p.year; }
  function kTime(ts) { if (!ts) return ''; var p = kparts(ts); return p.hour + ':' + p.minute; }
  function kDateTime(ts) { return ts ? kDate(ts) + ' ' + kTime(ts) : ''; }
  function kIso(ts) { if (!ts) return ''; var p = kparts(ts); return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute + ':' + p.second; }
  function ms(ts) { return ts ? new Date(ts).getTime() : 0; }
  function num(v) { return v == null || v === '' ? '' : Number(v); }
  function s(v) { return v == null ? '' : String(v); }
  function uniqSorted(a) { var o = {}; a.forEach(function (x) { if (x != null && String(x).trim() !== '') o[String(x).trim()] = 1; }); return Object.keys(o).sort(); }
  function personBy(id) { return App.lists.people.find(function (p) { return p.id === id; }); }
  function personNamed(name) {
    var k = String(name || '').trim().toLowerCase();
    return App.lists.people.find(function (p) { return p.display_name.toLowerCase() === k; });
  }
  function teamId(name) { var k = String(name || '').trim().toLowerCase(); var t = App.lists.teams.find(function (x) { return x.name.toLowerCase() === k; }); return t ? t.id : null; }
  function stepName(id) { var st = stepOf(id); return st ? st.name : ''; }
  function remarkLine(r) { return kDate(r.written_at) + ' (' + (nameOf(r.written_by) || 'Admin') + '): ' + r.text; }
  function payRemarkLine(r) { return kDate(r.written_at).slice(0, 7) + kDate(r.written_at).slice(9) + ' (' + (nameOf(r.written_by) || 'Admin') + '): ' + r.text; }   // Payments dates: 12-Dec-26
  function stripLine(l) { return String(l).replace(/^\d{2}-[A-Za-z]{3}-(\d{4}|\d{2}) \([^)]*\):\s*/, ''); }
  function me() { return App.me; }
  async function lists(force) {   // the lists change rarely: read them again only when older than 20 seconds
    if (!force && C.listsAt && Date.now() - C.listsAt < 300000) return;   // every change made here clears this (see call)
    await loadLists(); C.listsAt = Date.now();
  }
  function adm() { return !!(App.me && App.me.is_admin); }
  function rpcs(fn, args) { return rpc(fn, args).catch(function (e) { throw new Error(errText(e)); }); }
  async function chunked(ids, build) {   // .in() with many ids, a few hundred at a time
    var parts = [];
    for (var i = 0; i < ids.length; i += 300) parts.push(ids.slice(i, i + 300));
    var got = await Promise.all(parts.map(function (part) { return selectAll(function () { return build(part); }); }));
    return [].concat.apply([], got);
  }

  // ---------- season ----------
  // The tracker screens own the season box; the bridge only turns a season code into the season row.
  function season() { return App.lists.seasons.find(function (x) { return x.id === App.season; }); }
  function seasonCode() { var x = season(); return x ? x.code : 'SS-27'; }
  function currentSeason() { var l = App.lists.seasons; return l.find(function (x) { return x.is_default; }) || l[0]; }
  function seasonOut(x) { return { code: x.code, name: x.name, status: x.status === 'closed' ? 'Closed' : 'Open', current: !!x.is_default }; }
  function useSeason(code) {   // '' = the Current season
    var c = String(code == null ? '' : code).trim().toUpperCase();
    var x = c ? App.lists.seasons.find(function (v) { return v.code === c; }) : currentSeason();
    if (!x) fail('Season "' + code + '" does not exist.');
    App.season = x.id;
    return x;
  }

  // ---------- sign-in, idle sign-out ----------
  function idleHours() { var v = App.lists.settings && App.lists.settings.idle_logout_hours; return v ? +v : 6; }
  function touch() { localStorage.setItem('st-last-active', String(Date.now())); }
  function idleTooLong() { var last = +localStorage.getItem('st-last-active'); return last && Date.now() - last > idleHours() * 3600 * 1000; }
  ['click', 'keydown'].forEach(function (ev) { document.addEventListener(ev, function () { if (App.me) touch(); }, { passive: true }); });
  setInterval(function () {
    if (App.me && idleTooLong()) {
      App.me = null; sb.auth.signOut().catch(function () {});
      if (API.onSignedOut) API.onSignedOut('You were signed out after ' + idleHours() + ' hours without use.');
    }
  }, 60000);

  async function session() {
    var ss = (await sb.auth.getSession()).data.session;
    if (!ss || !App.me) fail('SESSION_EXPIRED');
    if (idleTooLong()) { await sb.auth.signOut().catch(function () {}); App.me = null; fail('SESSION_EXPIRED'); }
    touch();
  }
  async function refreshMe() {
    App.me = await rpcs('session_start'); C.meAt = Date.now();
    return App.me;
  }

  async function start() {
    var ss = (await sb.auth.getSession()).data.session;
    if (!ss) return 'login';
    try { await lists(true); } catch (e) { /* signed out below */ }
    if (idleTooLong()) { await sb.auth.signOut().catch(function () {}); return 'You were signed out after ' + idleHours() + ' hours without use.'; }
    try { await refreshMe(); } catch (e) { await sb.auth.signOut().catch(function () {}); return errText(e); }
    touch();
    return App.me.must_change_password ? 'pwd' : 'app';
  }

  // ---------- lists the old screens expect ----------
  function publicUser(p, handles) {
    var a = p.role === 'admin' || p.role === 'sub_admin', au = p.role === 'audit';
    if (au) return { id: p.id, username: p.username, name: p.display_name, role: 'Audit', sub: false, roleLabel: 'Audit', team: 'All', active: p.active,
      mustChange: p.must_change_password, alsoHandles: [], stylesAccess: 'Off', paymentsAccess: 'View', paymentsScope: 'All', paymentsRole: 'View',
      payBulk: false, aiHelper: false, lastLogin: kDateTime(p.last_login_at), locked: !!(p.locked_until && ms(p.locked_until) > Date.now()) };
    return {
      id: p.id, username: p.username, name: p.display_name, role: ROLE[p.role], sub: p.role === 'sub_admin', roleLabel: ROLE_LABEL[p.role],
      team: a || !p.team_id ? 'All' : teamName(p.team_id), active: p.active, mustChange: p.must_change_password,
      alsoHandles: (handles || []).map(nameOf).filter(Boolean),
      stylesAccess: a ? 'Edit' : CAP[p.styles_access], paymentsAccess: a ? 'Edit' : (p.payments_role === 'off' ? 'Off' : p.payments_role === 'view' ? 'View' : 'Edit'),
      paymentsScope: a ? 'All' : CAP[p.payments_scope], paymentsRole: a ? 'Admin' : PAYROLE[p.payments_role], payBulk: !!p.payments_bulk_upload,
      aiHelper: p.ai_enabled !== false, lastLogin: kDateTime(p.last_login_at), locked: !!(p.locked_until && ms(p.locked_until) > Date.now())
    };
  }
  function merchPeople() {   // merchandisers and heads, active
    return App.lists.people.filter(function (p) { return p.active && (p.role === 'merchandiser' || p.role === 'head'); });
  }
  function myMerchNames() {   // whom this user can choose as the merchandiser of a style
    var m = me();
    if (m.is_admin) return merchPeople().map(function (p) { return p.display_name; }).sort();
    if (m.role === 'head') return merchPeople().filter(function (p) { return p.team_id === m.team_id; }).map(function (p) { return p.display_name; }).sort();
    return [m.id].concat(m.also_handles || []).map(nameOf).filter(Boolean).sort();
  }
  function merchTeams() {
    var o = {}; merchPeople().forEach(function (p) { o[p.display_name] = teamName(p.team_id); });
    App.lists.people.forEach(function (p) { if (!(p.display_name in o) && p.team_id && (p.role === 'merchandiser' || p.role === 'head')) o[p.display_name] = teamName(p.team_id); });
    return o;
  }
  function approvalRules() {
    var o = {}; App.lists.rules.forEach(function (r) { o[SLABEL[r.field] || r.label] = LEVEL_RULE[r.level] || 'None'; });
    return o;
  }

  // ---------- styles ----------
  async function loadProjects() {
    var list = await selectAll(function () { return sb.from('projects').select('*').eq('season_id', App.season).order('project_number'); });
    C.projects = list;
    return list;
  }
  function projectNumber(id) { var p = (C.projects || []).find(function (x) { return x.id === id; }); return p ? p.project_number : ''; }
  function rowOut(st, remarks, pending) {
    var k = C.kpi[st.id] || {};
    var o = {
      sr: st.id, style: s(st.style_code), gender: s(st.gender), origin: s(st.origin), category: s(st.category), subcat: s(st.sub_category),
      qty: st.po_qty == null ? '' : st.po_qty, merch: nameOf(st.merchandiser_id), factory: factoryName(st.factory_id), status: stepName(st.step_id),
      theme: s(st.theme), launch: st.launch_month ? MONTHS[st.launch_month - 1] : '', delivery: st.delivered ? 'Delivered' : s(st.delivery_date),
      remarks: (remarks || []).map(remarkLine).join('\n'), fabric: s(st.fabric_type), reason: s(st.last_change_reason), version: st.version,
      updBy: nameOf(st.updated_by), pending: !!pending, project: projectNumber(st.project_id),
      recQty: st.rec_qty == null ? '' : st.rec_qty, excess: st.excess_short == null ? '' : st.excess_short
    };
    if (adm()) { o.kpi = s(k.kpi); o.due = k.due_days == null ? '' : k.due_days; }
    return o;
  }
  async function loadStyles(ids, first) {   // ids: only these styles (after a save), else the whole season; first: wait for it too
    var all = await Promise.all([   // all four reads at the same time
      ids ? chunked(ids, function (part) { return sb.from('styles').select('*').in('id', part).order('id'); })
        : selectAll(function () { return sb.from('styles').select('*').eq('season_id', App.season).is('deleted_at', null).order('id'); }),
      ids ? chunked(ids, function (part) { return sb.from('style_remarks').select('id,style_id,text,written_at,written_by').in('style_id', part).is('deleted_at', null).order('written_at').order('id'); })
        : selectAll(function () { return sb.from('style_remarks').select('id,style_id,text,written_at,written_by,styles!inner(season_id)').eq('styles.season_id', App.season).is('deleted_at', null).order('written_at').order('id'); }),
      selectAll(function () { return sb.from('change_requests').select('id,style_id').eq('season_id', App.season).not('style_id', 'is', null).in('status', ['pending_head', 'pending_admin']); }),
      adm() ? rpcs('styles_kpi', { p_season_id: App.season }) : null, first || (C.projects ? null : loadProjects())]);
    var styles = all[0].filter(function (x) { return !x.deleted_at; }), rem = all[1], reqs = all[2];
    if (adm()) {
      if (!ids) C.kpi = {};
      (all[3] || []).forEach(function (x) { C.kpi[x.style_id] = x; });
    }
    var byStyle = {}; rem.forEach(function (r) { (byStyle[r.style_id] = byStyle[r.style_id] || []).push(r); });
    var pend = {}; reqs.forEach(function (r) { pend[r.style_id] = true; });
    return styles.map(function (st) { C.styles[st.id] = st; C.remarks[st.id] = byStyle[st.id] || []; return rowOut(st, byStyle[st.id], pend[st.id]); });
  }
  async function styleRow(id) { var r = await loadStyles([id]); if (!r.length) fail('The style no longer exists.'); return r[0]; }

  // old field values -> database fields (names become ids)
  function findProject(number, team) {
    var n = String(number || '').trim().toUpperCase();
    if (!n) return '';
    var list = (C.projects || []).filter(function (p) { return p.project_number.toUpperCase() === n && p.status !== 'rejected'; });
    var hit = list.find(function (p) { return p.team_id === team; }) || (team ? null : list[0]);
    if (!hit) fail('Project ' + n + ' is not in the ' + (teamName(team) || 'team') + ' project list.');
    return hit.id;
  }
  async function factoryIdFor(name) {
    var k = String(name || '').trim();
    if (!k) return '';
    var f = App.lists.factories.find(function (x) { return x.name.toLowerCase() === k.toLowerCase(); });
    if (f) return f.id;
    if (!adm()) fail('Factory "' + k + '" is not in the approved list. Ask the Admin to add it.');
    var id = await rpcs('factory_add', { p_name: k });   // the Admin may type a new factory, as in the old tracker
    await lists(true);
    return id || (App.lists.factories.find(function (x) { return x.name.toLowerCase() === k.toLowerCase(); }) || {}).id;
  }
  async function styleChanges(ch, cur) {
    var out = {}, team = cur ? cur.team_id : null;
    if ('merch' in ch) {
      var p = personNamed(ch.merch);
      if (ch.merch && !p) fail('Merchandiser "' + ch.merch + '" is not a user.');
      out.merchandiser_id = p ? p.id : '';
      if (p) team = p.team_id;
    }
    if (!team && !cur) team = me().team_id;
    for (var k in ch) {
      if (k === 'merch' || k === 'remarks' || k === 'reason' || !(k in SKEY)) continue;
      var v = ch[k];
      if (k === 'factory') v = await factoryIdFor(v);
      else if (k === 'status') { var st = App.lists.steps.find(function (x) { return x.name.toLowerCase() === String(v).trim().toLowerCase(); }); if (v && !st) fail('Unknown status "' + v + '".'); v = st ? st.id : ''; }
      else if (k === 'launch') { var mi = MONTHS.indexOf(String(v).slice(0, 3)); v = mi >= 0 ? mi + 1 : ''; }
      else if (k === 'project') v = findProject(v, team);
      out[SKEY[k]] = v === '' || v == null ? '' : String(v);
    }
    // a new merchandiser of another team: the project must follow
    if (cur && 'merchandiser_id' in out && !('project_id' in out) && cur.project_id && team !== cur.team_id) {
      out.project_id = String(findProject(projectNumber(cur.project_id), team));
    }
    return out;
  }
  function levelShort(l) { return LEVEL_SHORT[l] || l; }

  async function updateStyle(p) {
    var id = +p.sr, cur = C.styles[id];
    if (!cur) fail('The style no longer exists. Refresh the page.');
    var ch = Object.assign({}, p.changes || {}), remarksText = 'remarks' in ch ? ch.remarks : null;
    var changes = await styleChanges(ch, cur);
    var res = { applied: [], requests: [] };
    if (Object.keys(changes).length || String(p.newRemark || '').trim()) {
      res = await rpcs('style_save', { p_id: id, p_changes: changes, p_new_remark: p.newRemark || null, p_reason: p.reason || null, p_version: p.version });
    }
    if (remarksText != null && adm()) {   // the Admin edits earlier remark lines
      var old = C.remarks[id] || [], lines = String(remarksText).split('\n').filter(function (x) { return x.trim(); });
      for (var i = 0; i < old.length; i++) {
        var was = remarkLine(old[i]);
        if (lines[i] === was) continue;
        await rpcs('style_remark_edit', { p_id: old[i].id, p_text: lines[i] == null ? '' : stripLine(lines[i]) });
      }
      if (lines.length > old.length) await rpcs('style_save', { p_id: id, p_changes: {}, p_new_remark: lines.slice(old.length).map(stripLine).join(' '), p_reason: null, p_version: null });
      res.applied = (res.applied || []).concat(['Remarks']);
    }
    var row = await styleRow(id);
    return { row: row, applied: res.applied || [], requests: (res.requests || []).map(function (q) { return { level: levelShort(q.level), summary: q.summary }; }) };
  }
  async function addStyle(p) {
    var ch = Object.assign({}, p), team = null;
    var changes = await styleChanges(ch, null);
    changes.season_id = App.season;
    if (ch.remarks) changes.remark = ch.remarks;
    var id = await rpcs('style_add', { p: changes });
    return styleRow(id);
  }
  // ---------- history and log rows: database field names and values -> the old labels ----------
  var PLABEL = { month: 'Month', merchandiser_id: 'Merchandiser Name', product_description: 'Product Name / Description', skus: 'SKU / Item Code',
    invoice_date: 'Invoice Date', invoice_no: 'Invoice #', supplier_name: 'Supplier Name', amount: 'Amount', cheque_no: 'Cheque #',
    cheque_date: 'Cheque Date', bank_name: 'Bank Name', merch_debit_amount: 'Debit Amount (Merchandiser)',
    merch_debit_reason: 'Reason for Debit Note (Merchandiser)', qc_debit_amount: 'Debit Amount (QC)', qc_debit_reason: 'Reason for Debit Note (QC)',
    dn_no: 'DN No', dn_status: 'DN Status', status: 'Status', remark: 'Remarks', sku: 'SKU / Item Code', qc_date: 'QC Inspection Date',
    qc_result: 'QC Result', qc_remark: 'QC Remark' };
  var ULABEL = { active: 'Active', ai_enabled: 'AI Assistant', must_change_password: 'Must Change Password', styles_access: 'Styles Access',
    payments_access: 'Payments Access', display_name: 'Name', role: 'Role', team_id: 'Team', username: 'Username' };
  // internal bookkeeping fields the old tracker never showed
  var HIDE = /^(last_change_reason|skus_saved_at|dn_approved_at|dn_approved_by|dn_approved_total|qc_debit_by|qc_debit_at|merch_debit_by|merch_debit_at|version|updated_at|updated_by|created_at|created_by|deleted_at|deleted_by|season_id|id)$/;
  function isoDay(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v)); return m ? m[3] + '-' + MONTHS[+m[2] - 1] + '-' + m[1] : String(v); }
  function logValue(f, v) {
    if (v == null || v === '') return '';
    v = String(v);
    if (f === 'step_id') return stepName(+v) || v;
    if (f === 'factory_id') return factoryName(+v) || v;
    if (f === 'project_id') return projectNumber(+v) || v;
    if (f === 'team_id') { var tm = App.lists.teams.find(function (x) { return String(x.id) === v; }); return tm ? tm.name : v; }
    if (/(^merchandiser_id$|_by$|^user_id$)/.test(f)) return nameOf(v) || v;
    if (f === 'month' || f === 'launch_month') { var m = /^(\d{4})-(\d{2})/.exec(v); return m ? MONTHS[+m[2] - 1] + '-' + m[1] : v; }
    if (/date$/.test(f)) return isoDay(v);
    if (f === 'status') return PAY_STATUS[v] || v;
    if (f === 'dn_status' || f === 'qc_result') return v.charAt(0).toUpperCase() + v.slice(1);
    if (v === 'true') return 'Yes';
    if (v === 'false') return 'No';
    return v;
  }
  function lineSummary(v) {   // one QC line saved as JSON -> "SKU | date | result | remark"
    try { var o = JSON.parse(v); } catch (e) { return ''; }
    if (!o || typeof o !== 'object') return '';
    return [o.sku, o.qc_date ? isoDay(o.qc_date) : '', o.qc_result ? logValue('qc_result', o.qc_result) : '', o.qc_remark]
      .filter(function (x) { return x != null && x !== ''; }).join(' | ');
  }
  function logField(l) {   // -> [label, old, new], or null to leave the row out
    var f = l.field, o = l.old_value, n = l.new_value;
    if (f == null || f === '') {   // a whole-record row (added, imported, deleted): show only that it happened
      return ['', '', /^[\[{]/.test(String(n || o || '')) ? '' : s(n)];
    }
    var ln = /^Line (\d+): ?(.*)$/.exec(f);
    if (ln) {
      if (!ln[2]) return ['Line ' + ln[1], lineSummary(o), lineSummary(n)];
      if (HIDE.test(ln[2]) || ln[2] === 'line_no') return null;
      return ['Line ' + ln[1] + ': ' + (PLABEL[ln[2]] || ln[2]), logValue(ln[2], o), logValue(ln[2], n)];
    }
    if (HIDE.test(f)) return null;
    var label = l.entity === 'payment' ? (PLABEL[f] || f) : l.entity === 'user' ? (ULABEL[f] || f)
      : f === 'delivery_date' ? 'Delivery Date' : f === 'remark' ? 'Remarks' : (SLABEL[f] || f);
    return [label, logValue(f, o), logValue(f, n)];
  }
  // Act as: "Fawad (as Muhammad Zeeshan)" and "Admin as Merchandiser"
  function logWho(l) { var n = nameOf(l.user_id) || (l.user_id ? '' : 'System'); return l.acting_as ? n + ' (as ' + nameOf(l.acting_as) + ')' : n; }
  function logRole(l) {
    var r = ROLE_LABEL[l.role] || s(l.role);
    if (!l.acting_as) return r;
    var t = personBy(l.acting_as); return r + ' as ' + (t ? ROLE_LABEL[t.role] : '');
  }
  function histRows(list) {
    var out = [];
    list.forEach(function (l) {
      var x = logField(l); if (!x) return;
      out.push({ 'Change Type': s(l.change_type), 'Field': x[0], 'Old Value': x[1], 'New Value': x[2],
        'Date': kDate(l.at), 'Time': kTime(l.at), 'User Name': logWho(l), 'Reason': s(l.reason) });
    });
    return out;
  }
  async function history(entity, id) {
    var r = chk(await sb.from('activity_log').select('*').eq('entity', entity).eq('entity_id', String(id)).order('at', { ascending: false }).order('id', { ascending: false }).limit(200));
    return histRows(r);
  }

  // ---------- projects ----------
  async function projectsOut() {
    var r = await Promise.all([loadProjects(), selectAll(function () { return sb.from('change_requests').select('id,kind,project_id,requested_by,reason,changes,status').eq('season_id', App.season).not('project_id', 'is', null).in('status', ['pending_head', 'pending_admin']); })]);
    var list = r[0], reqs = r[1];
    return list.filter(function (p) { return !p.removed_at; }).map(function (p) {
      return {
        id: p.id, number: p.project_number, team: teamName(p.team_id), status: words(p.status), createdBy: nameOf(p.created_by), createdOn: kDate(p.created_at),
        decidedBy: nameOf(p.decided_by), decidedOn: kDate(p.decided_at), note: s(p.note),
        pending: reqs.filter(function (q) { return q.project_id === p.id; }).map(function (q) {
          var c = (q.changes || [])[0] || {};
          return { id: q.id, type: REQ_TYPE[q.kind], newNumber: s(c.new), by: nameOf(q.requested_by), reason: s(q.reason) };
        })
      };
    });
  }
  function projectByNumber(number) {
    var n = String(number || '').trim().toUpperCase(), m = me();
    var list = (C.projects || []).filter(function (p) { return p.project_number.toUpperCase() === n; });
    return list.find(function (p) { return p.team_id === m.team_id; }) || list[0] || fail('Project ' + n + ' not found.');
  }

  // ---------- requests ----------
  function canDecide(q) {
    var m = me();
    if (q.status !== 'pending_head' && q.status !== 'pending_admin') return false;
    if (m.is_admin) return true;
    return m.role === 'head' && q.status === 'pending_head' && q.team_id === m.team_id && q.requested_by !== m.id && STYLE_KINDS.indexOf(q.kind) >= 0;
  }
  function levelText(q) {
    if (q.level === 'head_admin') return q.status === 'pending_admin' || q.head_decided_by ? 'Admin (Team Head approved)' : 'Team Head, then Admin';
    return q.level === 'head' ? 'Team Head' : 'Admin';
  }
  function statusText(st) { return st === 'pending_head' || st === 'pending_admin' ? 'Pending' : words(st); }
  function reqOut(q) {
    var who = personBy(q.requested_by);
    return {
      id: q.id, requestedOn: kDateTime(q.requested_at), requesterName: nameOf(q.requested_by), requesterRole: who ? ROLE_LABEL[who.role] : '',
      team: teamName(q.team_id), sr: q.style_id || (q.payment_id ? pad(q.payment_id) : ''), style: s(q.label), level: levelText(q), type: REQ_TYPE[q.kind] || words(q.kind),
      summary: s(q.summary), headApproval: q.head_decided_by ? nameOf(q.head_decided_by) + ' · ' + kDateTime(q.head_decided_at) + (q.head_note ? ' · ' + q.head_note : '') : '',
      reason: s(q.reason), status: statusText(q.status), decidedBy: nameOf(q.decided_by), decidedOn: kDateTime(q.decided_at),
      note: s(q.decision_note || (q.status === 'rejected' ? q.head_note : '')), canDecide: canDecide(q), mine: q.requested_by === me().id,
      isBulk: q.kind === 'style_bulk_import', isPartial: q.kind === 'payment_partial', isProject: /^project_/.test(q.kind), batchId: q.batch_id
    };
  }
  async function listRequests() {
    var r = await Promise.all([selectAll(function () { return sb.from('change_requests').select('*').in('status', ['pending_head', 'pending_admin']).order('requested_at', { ascending: false }); }),
      sb.from('change_requests').select('*').not('status', 'in', '(pending_head,pending_admin)').order('requested_at', { ascending: false }).limit(500)]);
    var open = r[0], done = chk(r[1]);
    return open.concat(done).map(reqOut);
  }
  async function pendingForMe() {
    var m = me();
    if (m.role === 'qc') return 0;
    var r = await sb.from('change_requests').select('id,status,team_id,requested_by,kind').in('status', m.is_admin ? ['pending_head', 'pending_admin'] : ['pending_head']);
    return r.error ? 0 : r.data.filter(canDecide).length;
  }

  // ---------- bulk import (styles) ----------
  function bulkIn(r) {
    return { project: s(r.project), style_code: s(r.style), gender: s(r.gender), origin: s(r.origin), category: s(r.category), sub_category: s(r.subcat),
      po_qty: s(r.qty), merchandiser: s(r.merch), factory: s(r.factory), status: s(r.status), theme: s(r.theme), launch_month: s(r.launch),
      delivery: s(r.delivery), remark: s(r.remarks), fabric_type: s(r.fabric) };
  }
  function defaultReason(reason, what) {
    var r = String(reason || '').trim();
    return adm() && r.length < 10 ? (r ? r + ' (' + what + ' by the Admin)' : what + ' by the Admin') : r;
  }
  function batchData(d) {   // stored row -> the old row keys
    return { project: s(d.project), style: s(d.style_label || d.style_code), merch: s(d.merchandiser), category: s(d.category), subcat: s(d.sub_category),
      qty: d.po_qty === '' || d.po_qty == null ? '' : Number(d.po_qty), factory: factoryName(+d.factory_id), status: stepName(+d.step_id),
      launch: d.launch_month ? MONTHS[+d.launch_month - 1] : '', delivery: s(d.delivery), gender: s(d.gender), origin: s(d.origin),
      theme: s(d.theme), fabric: s(d.fabric_type), remarks: s(d.remark) };
  }

  // ---------- payments ----------
  function paySide() {
    var m = me();
    if (m.is_admin) return 'admin';
    if (m.role === 'audit') return 'audit';   // read-only, Complete payments only (the database keeps the rest out)
    return { entry: 'entry', merchandiser: 'merch', qc: 'qc', view: 'view' }[m.payments_role] || 'off';
  }
  function payOut(p, cq, skus, rem, pend, groups, side, files) {
    var root = p.parent_payment_id || p.id;
    var group = (groups[root] || []).filter(function (x) { return x !== p.id; });
    var totalDebit = Number(p.total_debit) || 0;
    var o = {
      id: pad(p.id), version: p.version, updOn: kIso(p.updated_at), updBy: nameOf(p.updated_by), createdBy: nameOf(p.created_by), importNote: s(p.imported_qc_notes),
      approval: p.partial_approved === false ? 'Pending' : '', mDebitBy: nameOf(p.merch_debit_by), qDebitBy: nameOf(p.qc_debit_by), totalDebit: totalDebit,
      dnStatus: p.dn_status === 'approved' ? 'Approved' : (p.dn_status === 'pending' ? 'Pending' : ''), pending: !!pend,
      lines: (skus || []).map(function (l) { return { line: l.line_no, sku: l.sku, date: s(l.qc_date), result: l.qc_result ? words(l.qc_result) : '', remark: s(l.qc_remark), updBy: l.qc_result || l.qc_date ? nameOf(l.updated_by) : '' }; }),
      month: s(p.month).slice(0, 7), merch: nameOf(p.merchandiser_id), product: s(p.product_description),
      skus: (skus || []).map(function (l) { return l.sku; }).join('\n'), invDate: s(p.invoice_date), invNo: s(p.invoice_no), supplier: s(p.supplier_name),
      amount: num(p.amount), mDebit: num(p.merch_debit_amount), mDebitReason: s(p.merch_debit_reason), qDebit: num(p.qc_debit_amount),
      qDebitReason: s(p.qc_debit_reason), dnNo: s(p.dn_no), remarks: (rem || []).map(payRemarkLine).join('\n'), status: PAY_STATUS[p.status] || words(p.status),
      partialWith: group.map(pad),
      // Supabase: invoice scans (kept in Google Drive; the app has only the link)
      files: (files || []).map(function (f) { return { id: f.id, name: s(f.file_name), url: s(f.drive_url) || ('https://drive.google.com/file/d/' + f.drive_file_id + '/view'),
        size: +f.size_bytes || 0, by: nameOf(f.uploaded_by), at: kDateTime(f.uploaded_at), mine: f.uploaded_by === me().id }; }),
      canUpload: side === 'admin' || (side === 'merch' && p.partial_approved !== false && [me().id].concat(me().also_handles || []).indexOf(p.merchandiser_id) >= 0)
    };
    if (side !== 'qc') { o.chequeNo = s(cq && cq.cheque_no); o.chequeDate = s(cq && cq.cheque_date); o.bank = s(cq && cq.bank_name); o.chequeRecv = s(cq && cq.cheque_received_date); }
    o.dnSuggest = totalDebit > 0 && o.invNo && o.invDate ? 'DN-' + o.invNo + '-' + o.invDate.slice(5, 7) + '-' + o.invDate.slice(2, 4) : '';
    return o;
  }
  function by0(list, k) { var o = {}; (list || []).forEach(function (x) { (o[x[k]] = o[x[k]] || []).push(x); }); return o; }
  // Supabase: invoice scans go to Google Drive through the Edge Function payment-files
  async function uploadInvoice(payId, file) {
    if (!file) fail('Choose a file first.');
    if (file.size > 10 * 1024 * 1024) fail('The file is bigger than 10 MB. Scan at a lower resolution or save as PDF.');
    var sess = (await sb.auth.getSession()).data.session;
    var fd = new FormData(); fd.append('payment_id', String(pid(payId))); fd.append('file', file, file.name);
    var res = await fetch(CFG.supabaseUrl + '/functions/v1/payment-files', { method: 'POST',
      headers: { apikey: CFG.publishableKey, Authorization: 'Bearer ' + (sess ? sess.access_token : '') }, body: fd });
    var d = {}; try { d = await res.json(); } catch (e) { d = { error: 'The server did not answer. Try again.' }; }
    if (!res.ok || d.error) fail(d.error || d.message || ('Error ' + res.status));
    var f = d.file || {};
    return { ok: true, shared: d.shared, file: { id: f.id, name: s(f.file_name), url: s(f.drive_url), size: +f.size_bytes || 0, by: nameOf(f.uploaded_by), at: kDateTime(f.uploaded_at), mine: true } };
  }
  async function removeInvoice(fileId) { chk(await sb.rpc('payment_file_remove', { p_id: +fileId })); return { ok: true }; }
  async function getPayments() {
    var side = paySide(), m = me();
    if (side === 'off') fail('You do not have the Payments tab.');
    var rows = await selectAll(function () { return sb.from('payments').select('*').is('deleted_at', null).order('id'); });   // payments run by month, not by season
    var ids = rows.map(function (p) { return p.id; });
    var all = await Promise.all([   // the four reads at the same time
      side === 'qc' ? [] : chunked(ids, function (part) { return sb.from('payment_cheques').select('*').in('payment_id', part); }),
      chunked(ids, function (part) { return sb.from('payment_skus').select('*').in('payment_id', part).order('payment_id').order('line_no'); }),
      chunked(ids, function (part) { return sb.from('payment_remarks').select('id,payment_id,text,written_at,written_by').in('payment_id', part).is('deleted_at', null).order('written_at').order('id'); }),
      selectAll(function () { return sb.from('change_requests').select('id,payment_id').not('payment_id', 'is', null).in('status', ['pending_head', 'pending_admin']); }),
      chunked(ids, function (part) { return sb.from('payment_files').select('id,payment_id,file_name,size_bytes,drive_file_id,drive_url,uploaded_at,uploaded_by').in('payment_id', part).is('deleted_at', null).order('uploaded_at'); })]);
    var cqs = all[0], skus = all[1], rem = all[2], reqs = all[3], pf = by0(all[4], 'payment_id');
    var by = function (list, k) { var o = {}; list.forEach(function (x) { (o[x[k]] = o[x[k]] || []).push(x); }); return o; };
    var cq = {}; cqs.forEach(function (x) { cq[x.payment_id] = x; });
    var sk = by(skus, 'payment_id'), rm = by(rem, 'payment_id'), pend = {};
    reqs.forEach(function (q) { pend[q.payment_id] = true; });
    var groups = {}; rows.forEach(function (p) { var r = p.parent_payment_id || p.id; (groups[r] = groups[r] || []).push(p.id); });
    C.payRemarks = rm; C.payments = {}; rows.forEach(function (p) { C.payments[p.id] = p; });
    var out = rows.map(function (p) { return payOut(p, cq[p.id], sk[p.id], rm[p.id], pend[p.id], groups, side, pf[p.id]); });
    var edit = ['admin', 'entry', 'merch', 'qc'].indexOf(side) >= 0;
    var merchOpts = (side === 'admin' || side === 'entry') ? merchPeople().map(function (p) { return p.display_name; }).sort() : myMerchNames();
    return {
      access: edit ? 'Edit' : 'View', side: side, scope: side === 'admin' || side === 'audit' ? 'All' : CAP[m.payments_scope], canCreate: side === 'admin' || side === 'entry',
      canBulk: side === 'admin' || (side === 'entry' && !!m.payments_bulk_upload), editable: EDITABLE[side] || [], canRemark: edit, rows: out,
      options: { merch: merchOpts, supplier: uniqSorted(out.map(function (r) { return r.supplier; })), bank: uniqSorted(out.map(function (r) { return r.bank; })),
        product: uniqSorted(out.map(function (r) { return r.product; })) },
      rules: { minReason: +(App.lists.settings.reason_min_length || 10) }
    };
  }
  function payFields(f) {
    var o = {};
    Object.keys(f || {}).forEach(function (k) {
      if (!(k in PKEY)) return;
      var v = f[k];
      if (k === 'merch') { var p = personNamed(v); if (v && !p) fail('Merchandiser "' + v + '" is not a user.'); v = p ? p.id : ''; }
      o[PKEY[k]] = v == null ? '' : String(v);
    });
    return o;
  }
  async function savePayment(p) {
    var f = p.fields || {}, side = paySide();
    var fields = payFields(f);
    if (!p.id) {   // a new payment
      var add = Object.assign({ remark: p.newRemark || '' }, fields);   // the server files it under the Current season
      delete add.product_description; delete add.skus;
      var res = await rpcs('payment_add', { p: add, p_reason: p.reason || null });
      var later = {};
      if ('product_description' in fields) later.product_description = fields.product_description;
      if ('skus' in fields) later.skus = fields.skus;
      if (Object.keys(later).length && !res.request) await rpcs('payment_save', { p_id: res.id, p_fields: later, p_new_remark: null, p_reason: null, p_version: null });
      return { created: pad(res.id), partial: !!res.partial, request: res.request, partialOf: (res.partial_of || []).map(pad), applied: [], requests: [] };
    }
    var id = pid(p.id), out = { applied: [], requests: [], version: p.version };
    if (Object.keys(fields).length || String(p.newRemark || '').trim()) {
      var r = await rpcs('payment_save', { p_id: id, p_fields: fields, p_new_remark: p.newRemark || null, p_reason: p.reason || null, p_version: p.version });
      out.applied = r.applied || []; out.requests = (r.requests || []).map(function (q) { return { level: levelShort(q.level), summary: q.summary }; }); out.version = r.version;
    }
    if (side === 'admin' && 'remarks' in f) {   // the Admin edits earlier remark lines
      var old = C.payRemarks[id] || [], lines = String(f.remarks).split('\n').filter(function (x) { return x.trim(); });
      for (var i = 0; i < old.length; i++) {
        if (lines[i] === payRemarkLine(old[i])) continue;
        await rpcs('payment_remark_edit', { p_id: old[i].id, p_text: lines[i] == null ? '' : stripLine(lines[i]) });
      }
      if (lines.length > old.length) await rpcs('payment_save', { p_id: id, p_fields: {}, p_new_remark: lines.slice(old.length).map(stripLine).join(' '), p_reason: null, p_version: null });
      out.applied.push('Remarks');
      var v = chk(await sb.from('payments').select('version').eq('id', id).maybeSingle());
      if (v) out.version = v.version;
    }
    return out;
  }
  async function saveQc(p) {
    var id = pid(p.id), body = { lines: (p.lines || []).map(function (l) { return { line_no: l.line, qc_date: l.date || '', qc_result: String(l.result || '').toLowerCase(), qc_remark: l.remark || '' }; }) };
    if (p.newRemark) body.new_remark = p.newRemark;
    var r = await rpcs('payment_save_qc', { p_id: id, p: body, p_version: p.version || null });
    var applied = [];
    if (r.lines) applied.push('QC results (' + r.lines + ' SKU' + (r.lines > 1 ? 's' : '') + ')');
    if (p.newRemark) applied.push('Remark');
    return { applied: applied.length ? applied : ['QC'], version: r.version };
  }
  function payBulkIn(r) {
    return { month: s(r.month), merchandiser: s(r.merch), supplier_name: s(r.supplier), invoice_no: s(r.invNo), invoice_date: s(r.invDate),
      amount: s(r.amount).replace(/,/g, ''), cheque_no: s(r.chequeNo), cheque_date: s(r.chequeDate), bank_name: s(r.bank), cheque_received_date: s(r.chequeRecv),
      merch_debit_amount: s(r.mDebit).replace(/,/g, ''), merch_debit_reason: s(r.mDebitReason), remark: s(r.remarks) };
  }

  // ---------- messages ----------
  function convKey(c) {
    return c.kind === 'announcement' ? 'ALL' : c.kind === 'group' ? 'grp:' + c.id : c.kind === 'admin_dm' ? 'dm:' + c.id : 'u:' + c.id;
  }
  async function overview() {
    if (!adm() && !C.ensured) { await rpc('my_admin_conversation').catch(function () {}); C.ensured = true; }
    var list = await rpcs('messages_overview');
    C.overview = list; C.conv = {};
    list.forEach(function (c) { C.conv[c.id] = c; });
    return list;
  }
  async function convId(key) {
    key = String(key || '');
    var m = key.match(/^(?:grp|dm|u|c):(\d+)$/);
    if (m) return +m[1];
    if (key === 'ALL') {
      var list = C.overview || await overview();
      var a = list.find(function (c) { return c.kind === 'announcement'; }) || (await overview()).find(function (c) { return c.kind === 'announcement'; });
      if (!a) fail('There is no announcements conversation yet.');
      return a.id;
    }
    m = key.match(/^new:(.+)$/);
    if (m) return adm() ? await rpcs('admin_open_conversation', { p_user: m[1] }) : await rpcs('my_admin_conversation');
    fail('Conversation not found.');
  }
  function mentionables(kind, memberIds) {
    var out = [{ label: 'everyone', hint: 'Everyone', kind: 'all' }];
    App.lists.teams.forEach(function (t) { out.push({ label: t.name, hint: 'Team', kind: 'team' }); });
    App.lists.people.filter(function (p) { return p.active && p.role !== 'audit' && p.id !== me().id && (!memberIds || memberIds.indexOf(p.id) >= 0 || p.role === 'admin' || p.role === 'sub_admin'); })
      .forEach(function (p) { out.push({ label: p.display_name, hint: ROLE_LABEL[p.role] + (p.team_id ? ' · ' + teamName(p.team_id) : ''), kind: 'user' }); });
    return out;
  }
  function mentionsIn(text) {
    var t = ' ' + String(text || '').toLowerCase(), out = [];
    var test = function (label) {
      var l = label.toLowerCase(), i = t.indexOf('@' + l);
      while (i >= 0) {
        var before = t.charAt(i - 1), after = t.charAt(i + 1 + l.length);
        if (!/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)) { out.push(label); return; }
        i = t.indexOf('@' + l, i + 1);
      }
    };
    test('everyone');
    App.lists.teams.forEach(function (x) { test(x.name); });
    App.lists.people.forEach(function (p) { test(p.display_name); });
    return out;
  }
  async function getThread(key) {
    var id = await convId(key), m = me();
    var cr = chk(await sb.from('conversations').select('*').eq('id', id).maybeSingle());
    if (!cr) fail('Conversation not found.');
    var res = await Promise.all([
      selectAll(function () { return sb.from('messages').select('*').eq('conversation_id', id).order('sent_at').order('id'); }),
      sb.from('message_reads').select('*').eq('conversation_id', id),
      sb.from('conversation_members').select('user_id').eq('conversation_id', id)
    ]);
    var msgs = res[0], reads = chk(res[1]), members = chk(res[2]).map(function (x) { return x.user_id; });
    var pins = msgs.length ? chk(await sb.from('message_pins').select('*').in('message_id', msgs.map(function (x) { return x.id; }).slice(-500))) : [];
    var myRead = reads.find(function (r) { return r.user_id === m.id; });
    var lastRead = myRead ? ms(myRead.last_read_at) : 0;
    await rpc('conversation_mark_read', { p_conv: id }).catch(function () {});
    var isAdm = m.is_admin, dm = cr.kind === 'admin_dm';
    var pinOf = {}; pins.forEach(function (p) { pinOf[p.message_id] = p; });
    // who should see an announcement: every active user except the sender's side
    var everyone = App.lists.people.filter(function (p) { return p.active && p.role !== 'admin' && p.role !== 'sub_admin' && p.role !== 'audit'; });
    var lastMine = null;
    msgs.forEach(function (x) { if (!x.deleted_at && (x.sender_id === m.id || (isAdm && cr.kind === 'user_admin' && personBy(x.sender_id) && personBy(x.sender_id).role.indexOf('admin') >= 0))) lastMine = x.id; });
    var out = msgs.map(function (x) {
      var who = personBy(x.sender_id), mine = x.sender_id === m.id, at = ms(x.sent_at), pin = pinOf[x.id];
      var seen = null;
      if (!x.deleted_at) {
        if (cr.kind === 'announcement' && isAdm) {
          var by = everyone.filter(function (p) { var r = reads.find(function (q) { return q.user_id === p.id; }); return r && ms(r.last_read_at) >= at; });
          seen = { count: by.length, total: everyone.length, by: by.map(function (p) { var r = reads.find(function (q) { return q.user_id === p.id; }); return { name: p.display_name, at: ms(r.last_read_at) }; }),
            notYet: everyone.filter(function (p) { return by.indexOf(p) < 0; }).map(function (p) { return p.display_name; }) };
        } else if (x.id === lastMine && cr.kind !== 'announcement' && cr.kind !== 'group') {
          var others = reads.filter(function (r) {
            if (r.user_id === m.id || ms(r.last_read_at) < at) return false;
            var p = personBy(r.user_id);
            return cr.kind === 'user_admin' ? (isAdm ? r.user_id === cr.user_id : p && (p.role === 'admin' || p.role === 'sub_admin')) : true;
          });
          seen = others.length ? { status: 'seen', by: others.map(function (r) { return { name: nameOf(r.user_id), at: ms(r.last_read_at) }; }) } : { status: 'sent', by: [] };
        }
      }
      var canMod = isAdm && (!dm || mine);
      return {
        id: x.id, at: at, from: x.sender_id, fromName: who ? who.display_name : '', fromRole: who ? ROLE[who.role] : '', mine: mine,
        canEdit: canMod && !x.deleted_at, mentions: cr.kind === 'announcement' || cr.kind === 'group' ? mentionsIn(x.text) : [], seen: seen,
        text: x.deleted_at ? '' : x.text, deleted: !!x.deleted_at, edited: !!x.edited_at, context: x.context && x.context.kind === 'ai_help' || (x.context && (x.context.errors || x.context.question)) ? x.context : null,
        pinned: !!pin && !x.deleted_at, pinnedBy: pin ? nameOf(pin.pinned_by) : '', canPin: canMod && !pin && !x.deleted_at, canUnpin: !!pin && canMod,
        wasUnread: !mine && at > lastRead
      };
    });
    var group = null;
    if (cr.kind === 'group') {
      var mem = members.map(personBy).filter(Boolean);
      group = { key: 'grp:' + cr.id, id: cr.id, name: s(cr.name), kind: cr.team_id ? 'Team' : '', team: teamName(cr.team_id), active: cr.active,
        members: mem.map(function (p) { return { username: 'new:' + p.id, name: p.display_name, role: ROLE_LABEL[p.role], auto: !!cr.team_id && p.team_id === cr.team_id }; }),
        extras: mem.filter(function (p) { return !(cr.team_id && p.team_id === cr.team_id); }).map(function (p) { return 'new:' + p.id; }) };
      C.groups = C.groups || {}; C.groups[cr.id] = cr;
    }
    return { key: convKey(cr), admin: isAdm, me: m.id, dm: dm, mentionables: cr.kind === 'announcement' ? mentionables('all') : cr.kind === 'group' ? mentionables('group', members) : [],
      group: group, messages: out };
  }
  function idsFrom(list) { return (list || []).map(function (u) { return String(u).replace(/^new:/, ''); }); }

  // ---------- notifications ----------
  function noteOut(n) {
    var lt = n.link_type, li = s(n.link_id);
    if (lt === 'conversation') { lt = 'message'; li = 'c:' + li; }
    else if (lt === 'payment') li = pad(li);
    return { id: n.id, type: n.type, title: n.title, body: s(n.body), at: ms(n.created_at), read: !!n.read_at, linkType: s(lt), linkId: li };
  }

  // ---------- export ----------
  function d(v) { return v ? { d: String(v).length > 10 ? kIso(v) : String(v) + ' 00:00:00' } : ''; }
  async function exportData() {
    var m = me(), a = adm(), sheets = [], count = 0, pays = 0;
    if (a || m.styles_access !== 'off') {
      var rows = await loadStyles(null);
      var hdr = ['SR#', 'Updated Final Style', 'Gender', 'Origin', 'Category', 'Sub-Category', 'PO Qty', 'Merchandiser', 'Updated Factory', 'Process flow status',
        'Theme', 'Launch Month', 'Delivery Date', 'Remarks', 'Fabric Type'].concat(a ? ['KPI', 'Due/Overdue days'] : [])
        .concat(['Last Change Reason', 'Last Updated On', 'Last Updated By', 'Project Number', 'Rec Qty', 'Pending Approval']);
      sheets.push({ name: 'Styles', header: hdr, rows: rows.map(function (r) {
        var st = C.styles[r.sr];
        return [r.sr, r.style, r.gender, r.origin, r.category, r.subcat, r.qty, r.merch, r.factory, r.status, r.theme, r.launch,
          /^\d{4}-/.test(r.delivery) ? d(r.delivery) : r.delivery, r.remarks, r.fabric].concat(a ? [r.kpi, r.due] : [])
          .concat([r.reason, d(st.updated_at), r.updBy, r.project, r.recQty, r.pending ? 'Yes' : '']);
      }) });
      count = rows.length;
    }
    if (paySide() !== 'off') {
      var pd = await getPayments(), qc = pd.side === 'qc';
      var ph = ['Payment ID', 'Month', 'Merchandiser Name', 'Product Name / Description', 'SKU / Item Code', 'Invoice Date', 'Invoice #', 'Supplier Name', 'Amount']
        .concat(qc ? [] : ['Cheque #', 'Cheque Date', 'Bank Name', 'Cheque Received Date'])
        .concat(['Debit Amount (Merchandiser)', 'Reason for Debit Note (Merchandiser)', 'DN No', 'Remarks',
          'Debit By (Merchandiser)', 'Total Debit', 'DN Status', 'Status', 'Imported QC Notes', 'Created On', 'Created By', 'Last Updated On', 'Last Updated By', 'Approval']);
      sheets.push({ name: 'Payments', header: ph, rows: pd.rows.map(function (r) {
        var p = C.payments[pid(r.id)];
        return [r.id, r.month ? { d: r.month + '-01 00:00:00' } : '', r.merch, r.product, r.skus, d(r.invDate), r.invNo, r.supplier, r.amount]
          .concat(qc ? [] : [r.chequeNo, d(r.chequeDate), r.bank, d(r.chequeRecv)])
          .concat([r.mDebit, r.mDebitReason, r.dnNo, r.remarks, r.mDebitBy, r.totalDebit, r.dnStatus, r.status, r.importNote,
            d(p.created_at), r.createdBy, d(p.updated_at), r.updBy, r.approval]);
      }) });
      var ql = [];
      pd.rows.forEach(function (r) { r.lines.forEach(function (l) { ql.push([r.id, l.line, l.sku, d(l.date), l.result, l.remark, '', l.updBy]); }); });
      sheets.push({ name: 'Payment QC', header: ['Payment ID', 'Line', 'SKU / Item Code', 'QC Inspection Date', 'QC Result', 'QC Remark', 'Updated On', 'Updated By'], rows: ql });
      pays = pd.rows.length;
    }
    var reqs = await listRequests();
    if (!a) reqs = reqs.filter(function (q) { return q.mine || (m.role === 'head' && q.team === teamName(m.team_id)); });
    sheets.push({ name: a ? 'Requests' : 'My Requests',
      header: ['Request ID', 'Requested On', 'Requested By', 'Style', 'Type', 'Approver', 'Change', 'Reason', 'Status', 'Decided By', 'Decided On', 'Note'],
      rows: reqs.map(function (q) { return [q.id, q.requestedOn, q.requesterName, q.style, q.type, q.level, q.summary, q.reason, q.status, q.decidedBy, q.decidedOn, q.note]; }) });
    if (a) {
      var logs = await getLogs(5000), lk = ['Date', 'Day', 'Time', 'User Name', 'Role', 'SR#', 'Style', 'Field', 'Old Value', 'New Value', 'Change Type', 'Reason'];
      sheets.push({ name: 'Logs', header: lk, rows: logs.map(function (l) { return lk.map(function (k) { return l[k]; }); }) });
    }
    var what = (sheets.some(function (x) { return x.name === 'Styles'; }) ? count + ' styles' : 'no styles') + (pays ? ', ' + pays + ' payments' : '');
    rpc('log_download', { p_what: what, p_rows: count + pays }).catch(function () {});
    var p = kparts(Date.now());
    return { fileName: seasonCode().replace('-', '') + '_Styles_' + m.username + '_' + p.year + '-' + p.month + '-' + p.day + '_' + p.hour + p.minute + '.xlsx',
      sheets: sheets, count: count, payments: pays };
  }

  // Payments tab "Download Excel": one sheet, one row per SKU (its QC date, result and remark beside it);
  // the payment's own columns are merged down over its SKU rows. Same payments as the tab (same rights).
  async function exportPayments(opt) {
    var okM = function (x) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(x || ''); };
    var from = opt.from || '', to = opt.to || '';
    if ((from && !okM(from)) || (to && !okM(to))) fail('Choose the months again.');
    if (from && to && from > to) { var t0 = from; from = to; to = t0; }
    var ml = function (x) { return MONTHS[+x.slice(5, 7) - 1] + '-' + x.slice(2, 4); };
    var span = from && to ? (from === to ? ml(from) : ml(from) + '_to_' + ml(to)) : from ? 'from_' + ml(from) : to ? 'to_' + ml(to) : 'All_months';
    var pd = await getPayments(), qc = pd.side === 'qc';
    var COLS = [['Month', 'month'], ['Merchandiser Name', 'merch'], ['Product Name / Description', 'product'], ['Invoice Date', 'invDate'], ['Invoice #', 'invNo'],
      ['Supplier Name', 'supplier'], ['SKU / Item Code', 'line:sku'], ['QC Inspection Date', 'line:date'], ['QC Result', 'line:result'], ['QC Remark', 'line:remark'],
      ['Amount', 'amount']]
      .concat(qc ? [] : [['Cheque #', 'chequeNo'], ['Cheque Date', 'chequeDate'], ['Bank Name', 'bank'], ['Cheque Received Date', 'chequeRecv']])
      .concat([['Debit Amount', 'mDebit'], ['Reason for Debit Note', 'mDebitReason'], ['Total Debit', 'totalDebit'], ['DN No', 'dnNo'], ['Remarks', 'remarks']]);
    var FMT = { 'Month': 'pmonth', 'Invoice Date': 'pdate', 'Cheque Date': 'pdate', 'Cheque Received Date': 'pdate', 'QC Inspection Date': 'pdate',
      'Amount': 'money', 'Debit Amount': 'money', 'Total Debit': 'money' };
    var W = { 'Month': 9, 'Merchandiser Name': 14, 'Product Name / Description': 28, 'SKU / Item Code': 26, 'QC Inspection Date': 12, 'QC Result': 9,
      'QC Remark': 40, 'Invoice Date': 11, 'Invoice #': 16, 'Supplier Name': 24, 'Amount': 14, 'Cheque #': 13, 'Cheque Date': 11, 'Bank Name': 11,
      'Cheque Received Date': 12, 'Debit Amount': 13, 'Reason for Debit Note': 30, 'Total Debit': 13, 'DN No': 18, 'Remarks': 40 };
    var dOut = function (v) { var m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v || '')); return m ? { d: m[1] } : (v == null ? '' : v); };
    var rows = [], merges = [], count = 0;
    pd.rows.forEach(function (r) {
      if (from && r.month < from) return;
      if (to && r.month > to) return;
      var lines = r.lines && r.lines.length ? r.lines.map(function (l) { return { sku: l.sku, date: l.date, result: l.result, remark: l.remark }; })
        : r.skus ? r.skus.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean).map(function (x) { return { sku: x }; }) : [{}];
      count++;
      var first = rows.length + 2;
      lines.forEach(function (l, li) {
        rows.push(COLS.map(function (c) {
          var src = c[1];
          if (src.indexOf('line:') === 0) { var v = l[src.slice(5)]; return src === 'line:date' ? dOut(v) : (v == null ? '' : v); }
          if (li) return '';
          var w = r[src];
          if (src === 'month') return w ? { d: w + '-01' } : '';
          return FMT[c[0]] === 'pdate' ? dOut(w) : (w == null ? '' : w);
        }));
      });
      if (lines.length > 1) COLS.forEach(function (c, i) { if (c[1].indexOf('line:') !== 0) merges.push([first, i, first + lines.length - 1]); });
    });
    if (!count) fail('No payments in ' + span.replace(/_/g, ' ') + '.');
    rpc('log_download', { p_what: count + ' payments · ' + span.replace(/_/g, ' '), p_rows: count }).catch(function () {});
    var p = kparts(Date.now());
    return { fileName: 'Payments_' + span + '_' + me().username + '_' + p.year + '-' + p.month + '-' + p.day + '_' + p.hour + p.minute + '.xlsx',
      sheets: [{ name: 'Payments', header: COLS.map(function (c) { return c[0]; }), rows: rows, merges: merges, top: true, freezeCols: 3,
        colFmt: COLS.map(function (c) { return FMT[c[0]] || 'text'; }), widths: COLS.map(function (c) { return W[c[0]] || 14; }) }], count: count };
  }

  async function getLogs(n) {
    var want = Math.min(+n || 2000, 5000), pages = [];
    for (var from = 0; from < want; from += 1000) {   // the server gives at most 1,000 rows a time: ask for all pages at once
      pages.push(sb.from('activity_log').select('*').order('at', { ascending: false }).order('id', { ascending: false }).range(from, Math.min(from + 999, want - 1)));
    }
    var rows = [].concat.apply([], (await Promise.all(pages)).map(chk));
    if (!C.projects) await loadProjects().catch(function () {});
    var out = [];
    rows.forEach(function (l) {
      var x = logField(l); if (!x) return;
      var p = kparts(l.at);
      out.push({ 'Date': kDate(l.at), 'Day': p.weekday, 'Time': kTime(l.at), 'User Name': logWho(l),
        'Role': logRole(l), 'SR#': l.entity === 'style' ? s(l.entity_id) : l.entity === 'payment' ? pad(l.entity_id) : '',
        'Style': s(l.label), 'Field': x[0], 'Old Value': x[1], 'New Value': x[2], 'Change Type': s(l.change_type), 'Reason': s(l.reason) });
    });
    return out;
  }

  // ---------- users (Admin) ----------
  async function profiles() {
    var r = await Promise.all([selectAll(function () { return sb.from('profiles').select('*').order('display_name'); }),
      selectAll(function () { return sb.from('user_also_handles').select('*'); })]);
    C.profiles = r[0]; C.handles = r[1];
    return r[0];
  }
  async function profileByUsername(u) {
    var list = C.profiles || await profiles();
    var p = list.find(function (x) { return x.username === String(u || '').toLowerCase(); });
    if (!p) { list = await profiles(); p = list.find(function (x) { return x.username === String(u || '').toLowerCase(); }); }
    return p || fail('User "' + u + '" not found.');
  }
  async function countUse(id) {
    var a = await sb.from('styles').select('id', { count: 'exact', head: true }).eq('merchandiser_id', id).is('deleted_at', null);
    var b = await sb.from('payments').select('id', { count: 'exact', head: true }).eq('merchandiser_id', id).is('deleted_at', null);
    return { styles: a.count || 0, payments: b.count || 0 };
  }

  // ---------- the old server functions ----------
  var F = {
    login: async function (u, p) {
      if (!String(u || '').trim() || !p) fail('Enter your username and password.');
      var dta = await callFunction('login', { action: 'login', login: String(u).trim(), password: p });
      var r = await sb.auth.setSession({ access_token: dta.access_token, refresh_token: dta.refresh_token });
      if (r.error) throw r.error;
      touch();
      await rpc('act_as_stop').catch(function () {});   // a new sign-in always starts as yourself
      await lists(true);
      await refreshMe();
      return { token: 'supabase', mustChange: !!App.me.must_change_password };
    },
    changePassword: async function (cur, nw) {
      var before = App.me ? !!App.me.welcome_pending : false;
      await callFunction('login', { action: 'change_password', current: cur, new: nw }, true);
      await refreshMe();
      return { welcomed: before && !adm() };
    },
    logout: async function () { await rpc('act_as_stop').catch(function () {}); App.me = null; await sb.auth.signOut(); },
    getPublicSeason: async function () {   // the sign-in page: the Current season's code and name
      var r = await sb.rpc('public_season');
      return r.error || !r.data ? { code: '', name: '' } : { code: s(r.data.code), name: s(r.data.name) };
    },
    getSeasons: async function () {
      await session();
      var list = await rpcs('season_list');
      return list.map(function (x) { var o = seasonOut({ code: x.code, name: x.name, status: x.status, is_default: x.current }); if (x.styles != null) o.styles = x.styles; return o; });
    },
    saveSeason: async function (x) {
      await session();
      x = x || {};
      var body = { code: s(x.code), name: s(x.name), is_new: !!x.isNew };
      if (x.status) body.status = String(x.status).toLowerCase();
      if (x.current) body.current = true;
      await rpcs('season_save', { p: body });
      await lists(true);
      return true;
    },
    startActAs: async function (username) {
      await session();
      var cur = await profileByUsername(username);
      await rpcs('act_as_start', { p_user: cur.id });
      C.meAt = 0; C.listsAt = 0; C.prefetched = false; C.ensured = false; C.aiReady = null; C.projects = null;
      return true;
    },
    stopActAs: async function () {
      await session();
      await rpcs('act_as_stop');
      C.meAt = 0; C.listsAt = 0; C.prefetched = false; C.ensured = false; C.aiReady = null; C.projects = null;
      return true;
    },

    getBootstrap: async function (code) {
      await session();
      await Promise.all([lists(), !C.meAt || Date.now() - C.meAt > 20000 ? refreshMe() : null]);
      if (App.me.must_change_password) fail('PASSWORD_CHANGE_REQUIRED');
      var was = App.season, sea = useSeason(code);
      if (was !== App.season) { C.projects = null; RC = {}; RCgen++; }
      var m = me(), a = adm();
      var stylesOn = a || m.styles_access !== 'off';
      var pp = projectsOut();   // the rows need the projects: loadStyles waits for them
      var par = await Promise.all([   // these reads at the same time
        stylesOn ? loadStyles(null, pp) : [], pp, pendingForMe(),
        C.aiReady == null && m.ai_enabled !== false
          ? callFunction('ai-helper', { action: 'status' }, true).then(function (x) { C.aiReady = !!x.ready; }, function () { C.aiReady = false; }) : null]);
      var rows = par[0];
      if (!C.prefetched) { C.prefetched = true; setTimeout(prefetch, 1500); }
      var steps = App.lists.steps.filter(function (x) { return x.active; }).map(function (x) { return x.name; });
      var pick = function (k) { return uniqSorted(rows.map(function (r) { return r[k]; })); };
      var u = publicUser(m, m.also_handles);
      u.actor = m.actor ? { username: m.actor.username, name: m.actor.name, roleLabel: ROLE_LABEL[m.actor.role] || 'Admin' } : null;
      return {
        user: u, rows: rows, steps: steps, season: seasonOut(sea), seasons: App.lists.seasons.map(seasonOut),
        factories: App.lists.factories.filter(function (f) { return f.active; }).map(function (f) { return f.name; }),
        approvalRules: approvalRules(),
        options: { merch: myMerchNames(), gender: pick('gender'), origin: pick('origin'), category: pick('category'), subcat: pick('subcat'),
          theme: pick('theme'), launch: MONTHS.slice(), fabric: pick('fabric') },
        merchTeams: merchTeams(), projects: par[1], pendingForMe: par[2],
        rules: { minReason: +(App.lists.settings.reason_min_length || 10), minPassword: 8 },
        helper: m.ai_enabled !== false && !!C.aiReady, asOf: kDateTime(Date.now())
      };
    },

    updateStyle: async function (p) { await session(); return updateStyle(p); },
    addStyle: async function (p) { await session(); if (p && p.season) useSeason(p.season); p = Object.assign({}, p); delete p.season; return addStyle(p); },
    deleteStyle: async function (sr, reason) { await session(); await rpcs('style_delete', { p_id: +sr, p_reason: reason }); return true; },
    getStyleHistory: async function (sr) { await session(); return history('style', sr); },

    getProjects: async function (code) { await session(); if (code) useSeason(code); return projectsOut(); },
    createProject: async function (p) {
      await session();
      var m = me(), team = p.team ? teamId(p.team) : m.team_id;
      if (!team) fail(adm() ? 'Choose the team.' : 'You are not in a team.');
      if (p.season) useSeason(p.season);
      await rpcs('project_add', { p_season: App.season, p_team: team, p_number: p.number });
      return { number: String(p.number || '').trim().toUpperCase().replace(/\s+/g, ' '), team: teamName(team), status: adm() ? 'Approved' : 'Pending' };
    },
    changeProject: async function (p) {
      await session();
      if (!C.projects) await loadProjects();
      var pj = projectByNumber(p.number), r;
      if (p.action === 'rename') r = await rpcs('project_rename', { p_id: pj.id, p_number: p.newNumber, p_reason: p.reason || null });
      else r = await rpcs('project_remove', { p_id: pj.id, p_reason: p.reason || null });
      var n = 0;
      if (r.status === 'applied' && p.action === 'rename') {
        var c = await sb.from('styles').select('id', { count: 'exact', head: true }).eq('project_id', pj.id).is('deleted_at', null);
        n = c.count || 0;
      }
      return { done: r.status === 'applied', renamed: n };
    },
    setProjectStatus: async function (number, st, note) {
      await session();
      if (!C.projects) await loadProjects();
      await rpcs('project_set_status', { p_id: projectByNumber(number).id, p_approve: st === 'Approved', p_note: note || null });
      return true;
    },

    listRequests: async function () { await session(); return listRequests(); },
    decideRequest: async function (id, decision, note, lines) {
      await session();
      var r = await rpcs('request_decide', { p_id: +id, p_approve: decision === 'Approve', p_note: note || null, p_lines: lines && lines.length ? lines : null });
      if (r.status === 'outdated') fail('Outdated: ' + (r.message || 'the record changed after the request was made.'));
      if (r.status === 'forwarded') return { status: 'Forwarded' };
      if (r.added != null) return { status: 'Approved', added: r.added, rejected: r.not_added || 0, skipped: 0 };
      return { status: words(r.status) };
    },
    withdrawRequest: async function (id) { await session(); await rpcs('request_withdraw', { p_id: +id }); return true; },

    previewBulk: async function (rows, code) {
      await session();
      if (code) useSeason(code);
      var res = await rpcs('bulk_import_check', { p_season: App.season, p_rows: rows.map(bulkIn) });
      var out = res.map(function (x) { var src = rows[x.line - 1] || {}; return { line: src._line || x.line, data: src, errors: x.errors || [] }; });
      var okRows = out.filter(function (x) { return !x.errors.length; });
      return { rows: out, total: out.length, ok: okRows.length, bad: out.length - okRows.length,
        qty: okRows.reduce(function (a, x) { return a + (Number(String(x.data.qty || '').replace(/,/g, '')) || 0); }, 0) };
    },
    submitBulk: async function (rows, reason, code) {
      await session();
      if (code) useSeason(code);
      var r = await rpcs('bulk_import_send', { p_season: App.season, p_rows: rows.map(bulkIn), p_reason: defaultReason(reason, 'Bulk import') });
      return r.status === 'added' ? { mode: 'added', count: r.added } : { mode: 'request', count: rows.length, id: r.request };
    },
    getBulkBatch: async function (id) {
      await session();
      var q = chk(await sb.from('change_requests').select('id,batch_id,status').eq('id', +id).maybeSingle());
      if (!q || !q.batch_id) fail('This request has no batch.');
      var b = chk(await sb.from('style_import_batches').select('*').eq('id', q.batch_id).maybeSingle());
      var rows = await selectAll(function () { return sb.from('style_import_rows').select('*').eq('batch_id', q.batch_id).order('line'); });
      var pendingB = b && b.status === 'pending', errs = {};
      if (pendingB && rows.length) {   // check the rows again as of now
        try {
          var input = rows.map(function (r) { var o = bulkIn(batchData(r.data)); return o; });
          var chkd = await rpcs('bulk_import_check', { p_season: b.season_id, p_rows: input });
          chkd.forEach(function (x, i) { errs[rows[i].line] = x.errors || []; });
        } catch (e) { /* show the rows without a fresh check */ }
      }
      return { status: b ? words(b.status) : '', rows: rows.map(function (r) {
        return { line: r.line, data: batchData(r.data), errors: errs[r.line] || [],
          result: r.status === 'added' ? 'Added' : r.status === 'not_added' ? 'Rejected by Admin' + (r.note ? ': ' + r.note : '') : (pendingB ? null : s(r.note) || null),
          sr: r.added_style_id || '' };
      }) };
    },

    exportData: async function (code) { await session(); if (code) useSeason(code); return exportData(); },
    exportPayments: async function (opt) { await session(); return exportPayments(opt || {}); },

    getPayments: async function () { await session(); return getPayments(); },
    savePayment: async function (p) { await session(); return savePayment(p); },
    uploadInvoice: async function (payId, file) { await session(); return uploadInvoice(payId, file); },
    removeInvoice: async function (fileId) { await session(); return removeInvoice(fileId); },
    saveQc: async function (p) { await session(); return saveQc(p); },
    approveDn: async function (id, version, dn) { await session(); await rpcs('payment_approve_dn', { p_id: pid(id), p_dn_no: dn, p_version: version || null }); return true; },
    deletePayment: async function (id, reason) { await session(); await rpcs('payment_delete', { p_id: pid(id), p_reason: reason }); return true; },
    getPaymentHistory: async function (id) { await session(); return history('payment', pid(id)); },
    previewPayBulk: async function (rows) {
      await session();
      var r = await rpcs('payment_bulk', { p_season: null, p_rows: rows.map(payBulkIn), p_check_only: true, p_reason: null });
      var out = (r.rows || []).map(function (x) {
        var src = rows[x.line - 1] || {};
        var data = Object.assign({}, src, { skuCount: '' });
        return { line: src._line || x.line, data: data, errors: x.ok ? [] : [x.error || 'Not valid'],
          warnings: x.ok && x.partial ? ['Partial payment: this invoice is already in ' + (x.partial_of || []).map(pad).join(', ') + (adm() ? '' : '. Goes to the Admin for approval first.')] : [],
          partialOf: (x.partial_of || []).map(pad) };
      });
      var ok = out.filter(function (x) { return !x.errors.length; });
      return { total: out.length, ok: ok.length, bad: out.length - ok.length, partial: ok.filter(function (x) { return x.warnings.length; }).length,
        amount: ok.reduce(function (a, x) { return a + (Number(String(x.data.amount || '').replace(/,/g, '')) || 0); }, 0), skus: 0, rows: out };
    },
    submitPayBulk: async function (rows) {
      await session();
      var r = await rpcs('payment_bulk', { p_season: null, p_rows: rows.map(payBulkIn), p_check_only: false, p_reason: null });
      if (!r.saved) { var bad = (r.rows || []).filter(function (x) { return !x.ok; })[0]; fail(bad ? 'Line ' + ((rows[bad.line - 1] || {})._line || bad.line) + ': ' + bad.error : 'The upload was not saved.'); }
      var made = chk(await sb.from('payments').select('id').eq('created_by', me().id).order('id', { ascending: false }).limit(rows.length));
      var ids = made.map(function (x) { return x.id; }).sort(function (a, b) { return a - b; });
      return { count: rows.length, first: pad(ids[0]), last: pad(ids[ids.length - 1]),
        pendingApproval: adm() ? 0 : (r.rows || []).filter(function (x) { return x.partial; }).length };
    },

    getNotifications: async function () {
      await session();
      var r = chk(await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(60));
      var u = await sb.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null);
      var msgUnread = 0;
      try { msgUnread = (await overview()).reduce(function (a, c) { return a + (+c.unread || 0); }, 0); } catch (e) { msgUnread = 0; }
      return { items: r.map(noteOut), unread: u.count != null ? u.count : r.filter(function (n) { return !n.read_at; }).length,
        pendingForMe: await pendingForMe(), msgUnread: msgUnread, now: Date.now() };
    },
    markNotificationsRead: async function (ids) {
      await session();
      await rpcs('notifications_mark_read', { p_ids: ids === 'all' ? null : (ids || []).map(Number) });
      return true;
    },

    getMessageThreads: async function () {
      await session();
      var list = await overview(), m = me(), a = adm();
      var threads = list.map(function (c) {
        var key = convKey(c), alias = ['c:' + c.id];
        if (c.kind === 'user_admin') alias.push('new:' + c.user_id);
        var sub = c.kind === 'announcement' ? 'From the Admin to everyone'
          : c.kind === 'group' ? (c.team_id ? 'Team group' : 'Group') + (c.active ? '' : ' · closed')
          : c.kind === 'admin_dm' ? 'Private conversation'
          : a ? (function () { var p = personBy(c.user_id); return p ? ROLE_LABEL[p.role] + (p.team_id ? ' · ' + teamName(p.team_id) : '') : ''; })() : 'You and the Admin';
        return { key: key, alias: alias, dm: c.kind === 'admin_dm', group: c.kind === 'group', closed: c.kind === 'group' && !c.active, title: s(c.title), sub: sub,
          last: c.last_text ? (c.last_sender && c.last_sender !== m.display_name ? c.last_sender + ': ' : '') + c.last_text : '', lastAt: ms(c.last_at), unread: +c.unread || 0 };
      });
      var people = a ? App.lists.people.filter(function (p) { return p.active && p.role !== 'audit' && p.id !== m.id; }).map(function (p) {
        return { username: 'new:' + p.id, name: p.display_name, role: ROLE_LABEL[p.role], dm: p.role === 'admin' || p.role === 'sub_admin' };
      }) : [];
      return { threads: threads, admin: a, people: people };
    },
    getThread: async function (key) { await session(); return getThread(key); },
    sendMessage: async function (p) {
      await session();
      if (!p.thread) {   // "Send to Admin" from the AI Assistant
        await rpcs('ai_help_request', { p_text: p.text, p_context: p.context || {} });
        return true;
      }
      var id = await convId(p.thread);
      var r = await rpcs('message_send', { p_conv: id, p_text: p.text, p_context: p.context || null });
      if (p.pin && r && r.id) await rpcs('message_pin', { p_id: r.id, p_pin: true });
      return true;
    },
    editMessage: async function (id, text) { await session(); await rpcs('message_edit', { p_id: +id, p_text: text }); return true; },
    deleteMessage: async function (id) { await session(); await rpcs('message_delete', { p_id: +id }); return true; },
    pinMessage: async function (id, on) { await session(); await rpcs('message_pin', { p_id: +id, p_pin: !!on }); return true; },
    createGroup: async function (g) {
      await session();
      var id = await rpcs('group_save', { p: { name: g.name, member_ids: idsFrom(g.members) } });
      return { key: 'grp:' + id };
    },
    updateGroup: async function (key, g) {
      await session();
      var id = await convId(key), cur = (C.groups || {})[id] || chk(await sb.from('conversations').select('*').eq('id', id).maybeSingle());
      var p = { id: id, name: g.name != null ? g.name : cur.name };
      if (g.members) p.member_ids = idsFrom(g.members);
      if (g.active != null) p.active = !!g.active;
      await rpcs('group_save', { p: p });
      return { key: 'grp:' + id };
    },

    getComments: async function (kind, ref) {
      await session();
      var q = sb.from('comments').select('*').order('sent_at').order('id');
      q = kind === 'style' ? q.eq('style_id', +ref) : q.eq('payment_id', pid(ref));
      var list = chk(await q), m = me();
      return { comments: list.map(function (c) {
        var who = personBy(c.sender_id);
        return { id: c.id, mine: c.sender_id === m.id, fromName: who ? who.display_name : '', fromRole: who ? ROLE_LABEL[who.role] : '', at: ms(c.sent_at),
          edited: !!c.edited_at, deleted: !!c.deleted_at, text: c.deleted_at ? '' : c.text, mentions: mentionsIn(c.text) };
      }), mentionables: mentionables('all'), admin: adm() };
    },
    addComment: async function (kind, ref, text) {
      await session();
      var r = await rpcs('comment_post', { p_style: kind === 'style' ? +ref : null, p_payment: kind === 'payment' ? pid(ref) : null, p_text: text });
      return { notMentioned: r.not_told || [] };
    },
    editComment: async function (id, text) { await session(); await rpcs('comment_edit', { p_id: +id, p_text: text }); return true; },
    deleteComment: async function (id) { await session(); await rpcs('comment_edit', { p_id: +id, p_text: '' }); return true; },

    askHelper: async function (p) { await session(); return callFunction('ai-helper', Object.assign({ action: 'ask' }, p), true); },

    listUsers: async function () {
      await session();
      var list = (await Promise.all([profiles(), lists()]))[0];
      return list.map(function (p) {
        return publicUser(p, C.handles.filter(function (x) { return x.user_id === p.id; }).map(function (x) { return x.handles_user_id; }));
      });
    },
    saveUser: async function (u) {
      await session();
      var role = ROLE_IN[u.role] || 'merchandiser', a = role === 'admin' || role === 'sub_admin';
      var pr = a ? 'off' : (PAYROLE_IN[u.paymentsRole] || 'off');
      var also = (u.alsoHandles || []).map(function (n) { var p = personNamed(n); return p ? p.id : null; }).filter(Boolean);
      var body = { username: String(u.username || '').trim().toLowerCase(), display_name: u.name, role: role, team_id: a || role === 'qc' || role === 'audit' ? null : teamId(u.team),
        active: !!u.active, styles_access: String(u.stylesAccess || 'off').toLowerCase(), payments_role: pr,
        payments_scope: String(u.paymentsScope || 'own').toLowerCase(), payments_bulk_upload: pr === 'entry', ai_enabled: u.aiHelper !== false, also_handles: also };
      if (u.isNew) {
        if (!/^[a-z0-9._-]{2,40}$/.test(body.username)) fail('Username: 2 to 40 small letters, digits, dot, dash or underscore.');
        body.email = body.username + '@users.style-tracker.app';   // sign-in is by username; the login needs an email-shaped id
        var r = await callFunction('admin-users', { action: 'create', user: body }, true);
        C.profiles = null; await lists(true);
        return { tempPassword: r.temp_password };
      }
      var cur = await profileByUsername(u.username);
      body.id = cur.id; body.email = cur.email;
      await callFunction('admin-users', { action: 'update', user: body }, true);
      C.profiles = null; await lists(true);
      return { renamed: null };
    },
    previewUserRename: async function (username, name) {
      await session();
      var cur = await profileByUsername(username), to = String(name || '').trim().replace(/\s+/g, ' ');
      var clash = App.lists.people.some(function (p) { return p.id !== cur.id && p.display_name.toLowerCase() === to.toLowerCase(); });
      var c = await countUse(cur.id);
      return { from: cur.display_name, to: to, clash: clash, styles: c.styles, payments: c.payments };
    },
    getUnlinkedNames: async function () { return []; },   // on Supabase every style and payment is linked to a user
    linkMerchName: async function () { fail('Every name is already linked to a user.'); },
    resetPassword: async function (username) {
      await session();
      var cur = await profileByUsername(username);
      var r = await callFunction('admin-users', { action: 'reset_password', user_id: cur.id }, true);
      return { tempPassword: r.temp_password };
    },
    resendWelcome: async function (username) {
      await session();
      var cur = await profileByUsername(username);
      await rpcs('admin_user_resend_welcome', { p_user: cur.id });
      return true;
    },

    getLogs: async function (n) { await session(); return getLogs(n); },
    getAiActivity: async function () {
      await session();
      var d0 = await rpcs('ai_activity', { p_limit: 3000 });
      return { rows: (d0.rows || []).map(function (r) {
        return { at: ms(r.at), username: 'new:' + r.user_id, name: s(r.name), role: ROLE_LABEL[r.role] || words(r.role), type: s(r.type), tab: s(r.tab), screen: s(r.screen),
          question: s(r.question), answer: s(r.answer), errors: s(r.errors), model: s(r.model), secs: +r.secs || 0, note: s(r.note) };
      }), switchedOff: d0.switched_off || [] };
    }
  };

  // ---------- quick tabs ----------
  // A tab's list is kept for this page: opening the tab again shows it at once, then reads it again in the
  // background and, when something changed, shows the new copy (onFresh). Any change made here drops the kept lists.
  var CACHED = { getPayments: 1, listRequests: 1, getMessageThreads: 1, listUsers: 1, getLogs: 1, getAiActivity: 1, getProjects: 1 };
  var PURE = { getBootstrap: 1, getStyleHistory: 1, getPaymentHistory: 1, getNotifications: 1, getComments: 1, getBulkBatch: 1,
    previewBulk: 1, previewPayBulk: 1, previewUserRename: 1, getUnlinkedNames: 1, exportData: 1, askHelper: 1,
    getPublicSeason: 1, getSeasons: 1, exportPayments: 1 };   // reads that change nothing
  var RC = {}, RCgen = 0;
  function prefetch() {   // after start-up, read the other tabs quietly so the first switch is quick too
    var m = me(); if (!m) return;
    var run = function (fn, args) { return cachedCall(fn, args, function () { return F[fn].apply(null, args); }).catch(function () {}); };
    var side = paySide();
    (side && side !== 'off' ? run('getPayments', []) : Promise.resolve())
      .then(function () { return m.role !== 'qc' ? run('listRequests', []) : null; })
      .then(function () { return run('getMessageThreads', []); })
      .then(function () { return adm() ? run('listUsers', []) : null; })
      .then(function () { return adm() ? run('getLogs', [2000]) : null; });
  }
  function dropCache() { RC = {}; RCgen++; C.listsAt = 0; }
  function cachedCall(fn, args, run) {
    var key = fn + JSON.stringify(args), c = RC[key], gen = RCgen;
    var keep = function (d) { if (gen === RCgen) RC[key] = { json: JSON.stringify(d), at: Date.now(), season: App.season }; };
    if (c && c.season === App.season) {
      if (!c.busy && Date.now() - c.at > 2000) {
        c.busy = true;
        run().then(function (d) {
          if (gen !== RCgen) return;
          var changed = JSON.stringify(d) !== c.json;
          keep(d);
          if (changed && API.onFresh) API.onFresh(fn);
        }, function () { c.busy = false; });
      }
      return Promise.resolve(JSON.parse(c.json));
    }
    return run().then(function (d) { keep(d); return d; });
  }

  var API = {
    start: start,
    seasonCode: seasonCode,
    seasonTag: function () { return seasonCode().replace('-', ''); },
    onSignedOut: null,
    onFresh: null,
    call: function (fn, args) {
      if (!F[fn]) return Promise.reject(new Error('Unknown call: ' + fn));
      var run = function () {
        return Promise.resolve().then(function () { return F[fn].apply(null, args || []); }).catch(function (e) { throw new Error(errText(e)); });
      };
      if (CACHED[fn]) return cachedCall(fn, args || [], run);
      if (!PURE[fn]) dropCache();
      return run().then(function (d) { if (!PURE[fn]) dropCache(); return d; }, function (e) { if (!PURE[fn]) dropCache(); throw e; });
    }
  };
  return API;
})();
