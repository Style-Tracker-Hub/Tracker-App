// Style Tracker: Payments tab (three steps: Entry, merchandiser, QC; DN No by the Admin; bulk upload).
'use strict';

var Payments = {
  rows: [], cheques: {}, skus: {}, remarks: {}, pending: {}, loadedFor: null,
  f: { q: '', status: '', merch: '', month: '', deleted: false, tile: '' },

  side() {
    var m = App.me;
    if (m.is_admin) return 'admin';
    return { entry: 'entry', merchandiser: 'merch', qc: 'qc', view: 'view' }[m.payments_role] || 'off';
  },
  statusText: {
    pending_approval: 'Waiting for Admin (partial)', pending_merchandiser: 'Waiting for merchandiser',
    pending_qc: 'Waiting for QC', pending_dn: 'Waiting for DN No', complete: 'Complete'
  },
  statusPill(s) {
    var cls = { pending_approval: 'warn', pending_merchandiser: 'Due', pending_qc: 'Schedule', pending_dn: 'warn', complete: 'Completed' }[s] || '';
    return pill(this.statusText[s] || words(s), cls);
  },

  async show(box) {
    if (!box.dataset.built) { this.build(box); box.dataset.built = '1'; }
    if (this.loadedFor !== App.season) await this.load();
    else this.draw();
  },
  seasonChanged() { this.loadedFor = null; },
  async refresh() { this.loadedFor = null; await this.load(); },

  build(box) {
    var self = this, F = this.f, side = this.side();
    this.el = {
      asof: h('span'), tiles: h('div', { class: 'tiles' }), count: h('span', { class: 'count' }),
      q: h('input', { type: 'text', placeholder: 'Supplier, invoice, SKU, cheque…' }),
      status: h('select'), merch: h('select'), month: h('select'), deleted: h('input', { type: 'checkbox' })
    };
    var E = this.el;
    E.q.addEventListener('input', function () { F.q = this.value.trim().toLowerCase(); self.draw(); });
    ['status', 'merch', 'month'].forEach(function (k) { E[k].addEventListener('change', function () { F[k] = this.value; self.draw(); }); });
    E.deleted.addEventListener('change', function () { F.deleted = this.checked; self.draw(); });
    var amt = function (k) { return { k: k, num: true, get: function (r) { return fmtAmt(r[k]); }, sortGet: function (r) { return r[k] == null ? null : +r[k]; }, xget: function (r) { return r[k] == null ? '' : +r[k]; } }; };
    this.cols = [
      { k: 'id', t: 'Payment ID', num: true, get: function (r) {
        return h('span', null, String(r.id), self.pending[r.id] ? h('span', { class: 'pend', text: 'Pending' }) : null, r.deleted_at ? h('span', { class: 'pend', text: 'Deleted' }) : null);
      }, sortGet: function (r) { return r.id; }, xget: function (r) { return r.id; } },
      { k: 'month', t: 'Month', get: function (r) { return fmtMonth(r.month); }, sortGet: function (r) { return r.month; } },
      { k: 'merch', t: 'Merchandiser', get: function (r) { return nameOf(r.merchandiser_id); } },
      { k: 'team', t: 'Team', get: function (r) { return teamName(r.team_id); } },
      { k: 'supplier_name', t: 'Supplier Name' },
      { k: 'invoice_no', t: 'Invoice #' },
      { k: 'invoice_date', t: 'Invoice Date', get: function (r) { return fmtDate(r.invoice_date); }, sortGet: function (r) { return r.invoice_date; } },
      Object.assign(amt('amount'), { t: 'Amount' })
    ];
    if (side !== 'qc') {
      this.cols.push(
        { k: 'cheque_no', t: 'Cheque #', get: function (r) { var c = self.cheques[r.id]; return c ? c.cheque_no || '' : ''; } },
        { k: 'cheque_date', t: 'Cheque Date', get: function (r) { var c = self.cheques[r.id]; return c ? fmtDate(c.cheque_date) : ''; }, sortGet: function (r) { var c = self.cheques[r.id]; return c && c.cheque_date; } },
        { k: 'bank_name', t: 'Bank Name', get: function (r) { var c = self.cheques[r.id]; return c ? c.bank_name || '' : ''; } });
    }
    this.cols.push(
      { k: 'product_description', t: 'Product', cls: 'rmk' },
      { k: 'skus', t: 'SKUs', get: function (r) { return (self.skus[r.id] || []).map(function (s) { return s.sku; }).join(', '); }, cls: 'rmk' },
      { k: 'qc', t: 'QC', get: function (r) { return self.qcText(r.id); } },
      Object.assign(amt('total_debit'), { t: 'Total Debit' }),
      { k: 'dn_no', t: 'DN No', get: function (r) { return r.dn_no ? r.dn_no + (r.dn_status === 'approved' ? '' : ' (' + words(r.dn_status) + ')') : ''; } },
      { k: 'status', t: 'Status', get: function (r) { return self.statusPill(r.status); }, xget: function (r) { return self.statusText[r.status] || r.status; } },
      { k: 'remark', t: 'Last remark', cls: 'rmk', get: function (r) { var m = self.remarks[r.id]; return m ? m.text : ''; } });
    this.table = makeTable(this.cols, function (r) { self.openEdit(r); }, { sort: 'id', asc: false, empty: 'No payments for these filters.' });

    var canBulk = side === 'admin' || (side === 'entry' && App.me.payments_bulk_upload);
    var tools = h('div', { class: 'toolbar' }, E.count,
      side === 'admin' || side === 'entry' ? h('button', { class: 'btn small', type: 'button', text: 'Add payment', onclick: function () { self.openAdd(); } }) : null,
      canBulk ? h('button', { class: 'btn small secondary', type: 'button', text: 'Bulk upload', onclick: function () { self.openBulk(); } }) : null,
      h('button', { class: 'btn small secondary', type: 'button', text: 'Download Excel', onclick: function () {
        exportXlsx('Payments ' + seasonCode(App.season) + ' ' + todayKarachi() + '.xlsx', 'Payments', self.cols, self.filtered());
      } }),
      h('button', { class: 'btn small secondary', type: 'button', text: 'Refresh', onclick: function () { self.refresh(); } }));
    add(box, [h('div', { class: 'asof' }, E.asof), E.tiles,
      h('div', { class: 'filters' },
        h('div', null, h('label', { text: 'Search' }), E.q),
        h('div', null, h('label', { text: 'Status' }), E.status),
        side !== 'merch' ? h('div', null, h('label', { text: 'Merchandiser' }), E.merch) : null,
        h('div', null, h('label', { text: 'Month' }), E.month),
        side === 'admin' ? h('div', null, h('label', { class: 'checkline' }, E.deleted, 'Show deleted payments')) : null),
      tools, this.table.el]);
  },

  async load() {
    var self = this, season = App.season, side = this.side();
    this.el.count.textContent = 'Loading…';
    try {
      var rows = await selectAll(function () { return sb.from('payments').select('*').eq('season_id', season).order('id'); });
      var ids = rows.map(function (r) { return r.id; });
      var res = await Promise.all([
        side === 'qc' ? Promise.resolve([]) : selectAll(function () { return sb.from('payment_cheques').select('*').order('payment_id'); }),
        selectAll(function () { return sb.from('payment_skus').select('*').order('payment_id').order('line_no'); }),
        selectAll(function () { return sb.from('payment_remarks').select('payment_id,text,written_at').is('deleted_at', null).order('written_at'); }),
        selectAll(function () { return sb.from('change_requests').select('id,payment_id,status').not('payment_id', 'is', null).in('status', ['pending_head', 'pending_admin']); })
      ]);
      var inSeason = {}; ids.forEach(function (i) { inSeason[i] = true; });
      this.rows = rows;
      this.cheques = {}; res[0].forEach(function (c) { if (inSeason[c.payment_id]) self.cheques[c.payment_id] = c; });
      this.skus = {}; res[1].forEach(function (s) { if (!inSeason[s.payment_id]) return; (self.skus[s.payment_id] = self.skus[s.payment_id] || []).push(s); });
      this.remarks = {}; res[2].forEach(function (r) { self.remarks[r.payment_id] = r; });
      this.pending = {}; res[3].forEach(function (r) { self.pending[r.payment_id] = true; });
      this.loadedFor = season;
      this.el.asof.textContent = 'Season ' + seasonCode(season) + ' · as of ' + fmtTime(new Date().toISOString());
      this.fillFilters();
      this.draw();
    } catch (e) { this.el.count.textContent = ''; toast(errText(e), true); }
  },

  qcText(id) {
    var l = this.skus[id] || [];
    if (!l.length) return '';
    var pass = l.filter(function (s) { return s.qc_result === 'pass'; }).length, fail = l.filter(function (s) { return s.qc_result === 'fail'; }).length;
    var open = l.length - pass - fail;
    return open ? open + ' of ' + l.length + ' open' : (fail ? fail + ' failed, ' + pass + ' passed' : 'All ' + pass + ' passed');
  },

  fillFilters() {
    var E = this.el, F = this.f, rows = this.rows, self = this;
    clear(E.status); add(E.status, options(Object.keys(this.statusText).map(function (k) { return { v: k, t: self.statusText[k] }; }), F.status, 'All'));
    var merchIds = Array.from(new Set(rows.map(function (r) { return r.merchandiser_id; })));
    clear(E.merch); add(E.merch, options(merchIds.map(function (i) { return { v: i, t: nameOf(i) }; }).sort(function (a, b) { return a.t.localeCompare(b.t); }), F.merch, 'All'));
    var months = Array.from(new Set(rows.map(function (r) { return r.month; }))).sort().reverse();
    clear(E.month); add(E.month, options(months.map(function (m) { return { v: m, t: fmtMonth(m) }; }), F.month, 'All'));
  },

  filtered(skipTile) {
    var F = this.f, self = this;
    return this.rows.filter(function (r) {
      if (!F.deleted && r.deleted_at) return false;
      if (F.status && r.status !== F.status) return false;
      if (F.merch && r.merchandiser_id !== F.merch) return false;
      if (F.month && r.month !== F.month) return false;
      if (!skipTile && F.tile && !self.tileTest(F.tile, r)) return false;
      if (F.q) {
        var c = self.cheques[r.id] || {};
        var hay = [r.id, r.supplier_name, r.invoice_no, r.product_description, r.dn_no, c.cheque_no, c.bank_name, nameOf(r.merchandiser_id),
          (self.skus[r.id] || []).map(function (s) { return s.sku; }).join(' ')].join(' ').toLowerCase();
        if (hay.indexOf(F.q) < 0) return false;
      }
      return true;
    });
  },
  tileTest(t, r) {
    if (t === 'all') return true;
    if (t === 'mine') return this.side() === 'merch' ? r.status === 'pending_merchandiser' : this.side() === 'qc' ? r.status === 'pending_qc' : r.status === 'pending_dn';
    if (t === 'pendreq') return !!this.pending[r.id] || r.status === 'pending_approval';
    return r.status === t;
  },

  draw() {
    var self = this, F = this.f, base = this.filtered(true), rows = this.filtered(), side = this.side();
    var tiles = [['all', 'All payments', ''], ['pending_merchandiser', 'Waiting for merchandiser', 'warn'], ['pending_qc', 'Waiting for QC', 'warn'],
      ['pending_dn', 'Waiting for DN No', 'warn'], ['complete', 'Complete', 'ok'], ['pendreq', 'Waiting for approval', '']];
    var T = clear(this.el.tiles);
    tiles.forEach(function (t) {
      var list = base.filter(function (r) { return self.tileTest(t[0], r); });
      var sum = list.reduce(function (a, r) { return a + (+r.amount || 0); }, 0);
      T.appendChild(h('div', { class: 'tile ' + t[2] + (F.tile === t[0] ? ' sel' : ''), onclick: function () { F.tile = F.tile === t[0] || t[0] === 'all' ? '' : t[0]; self.draw(); } },
        h('div', { class: 'k', text: t[1] }), h('div', { class: 'v', text: fmtNum(list.length) }),
        h('div', { class: 's', text: side === 'qc' ? '' : 'Rs ' + fmtNum(Math.round(sum)) })));
    });
    var total = rows.reduce(function (a, r) { return a + (+r.amount || 0); }, 0);
    this.el.count.textContent = fmtNum(rows.length) + ' payment(s)' + (side === 'qc' ? '' : ' · Rs ' + fmtAmt(total));
    this.table.render(rows);
  },

  async openById(id) {
    if (this.loadedFor !== App.season) await this.load();
    var r = this.rows.find(function (x) { return x.id === id; });
    if (!r) {
      var q = await sb.from('payments').select('*').eq('id', id).maybeSingle();
      r = q.data;
      if (r && r.season_id !== App.season) toast('This payment is in season ' + seasonCode(r.season_id) + '. Choose that season to see it in the list.');
      if (r) {
        var res = await Promise.all([sb.from('payment_cheques').select('*').eq('payment_id', id).maybeSingle(), sb.from('payment_skus').select('*').eq('payment_id', id).order('line_no')]);
        if (res[0].data) this.cheques[id] = res[0].data;
        this.skus[id] = res[1].data || [];
      }
    }
    if (r) this.openEdit(r); else toast('This payment is not available to you.', true);
  },

  merchChoices(current) {
    return App.lists.people.filter(function (p) { return (p.active && (p.role === 'merchandiser' || p.role === 'head')) || p.id === current; })
      .map(function (p) { return { v: p.id, t: p.display_name + ' (' + teamName(p.team_id) + ')' }; });
  },

  // raw values as the server keeps them (same strings as private.pay_value)
  original(r) {
    var c = this.cheques[r.id] || {};
    var a = function (v) { return v == null ? '' : Number(v).toFixed(2); };
    return {
      season_id: String(r.season_id || ''), month: r.month ? r.month.slice(0, 7) : '', merchandiser_id: r.merchandiser_id || '',
      supplier_name: r.supplier_name || '', invoice_no: r.invoice_no || '', invoice_date: r.invoice_date || '', amount: a(r.amount),
      cheque_no: c.cheque_no || '', cheque_date: c.cheque_date || '', bank_name: c.bank_name || '',
      product_description: r.product_description || '', skus: (this.skus[r.id] || []).map(function (s) { return s.sku; }).join('\n'),
      merch_debit_amount: a(r.merch_debit_amount), merch_debit_reason: r.merch_debit_reason || ''
    };
  },

  // the form; can: {entry, merch} = which groups of fields may be changed
  form(d, can, isNew) {
    var I = {};
    var F = function (label, el, need) { return h('div', null, h('label', null, label, need ? h('span', { class: 'tag req', text: 'required' }) : null), el); };
    function inp(k, type, on, ph) { I[k] = h('input', { type: type || 'text', value: d[k] == null ? '' : d[k], disabled: !on, placeholder: ph || null }); return I[k]; }
    I.season_id = h('select', { disabled: !can.entry }, options(App.lists.seasons.filter(function (s) { return s.status === 'open' || isAdmin() || String(s.id) === String(d.season_id); })
      .map(function (s) { return { v: s.id, t: s.code }; }), d.season_id));
    I.merchandiser_id = h('select', { disabled: !can.entry }, options(this.merchChoices(d.merchandiser_id), d.merchandiser_id, 'Choose…'));
    I.skus = h('textarea', { disabled: !can.merch, placeholder: 'Every SKU in full, one per line or separated by commas' });
    I.skus.value = d.skus || '';
    I.product_description = h('textarea', { disabled: !can.merch, placeholder: 'Product name / description' });
    I.product_description.value = d.product_description || '';
    var entry = h('div', { class: 'grid2' },
      F('Season', I.season_id, isNew), F('Month', inp('month', 'month', can.entry), isNew), F('Merchandiser Name', I.merchandiser_id, isNew),
      F('Supplier Name', inp('supplier_name', 'text', can.entry), isNew), F('Invoice #', inp('invoice_no', 'text', can.entry), isNew),
      F('Invoice Date', inp('invoice_date', 'date', can.entry), isNew), F('Amount', inp('amount', 'text', can.entry, '125000'), isNew),
      d.hideCheque ? null : F('Cheque #', inp('cheque_no', 'text', can.entry)),
      d.hideCheque ? null : F('Cheque Date', inp('cheque_date', 'date', can.entry)),
      d.hideCheque ? null : F('Bank Name', inp('bank_name', 'text', can.entry)));
    var debitOn = can.entry || can.merch;
    var merch = isNew ? null : h('div', { class: 'grid2' }, F('Product Name / Description', I.product_description), F('SKU / Item Code', I.skus));
    var debit = h('div', { class: 'grid2' }, F('Debit Amount (Merchandiser)', inp('merch_debit_amount', 'text', debitOn, '0')),
      F('Reason for Debit Note (Merchandiser)', inp('merch_debit_reason', 'text', debitOn)));
    return { el: h('div', null, h('h3', { class: 'section', text: 'Step 1 · Entry' }), entry,
      merch ? h('h3', { class: 'section', text: 'Step 2 · Merchandiser' }) : null, merch, debit), I: I };
  },

  openAdd() {
    var self = this;
    if (!seasonOpen()) { toast('This season is closed.', true); return; }
    var d = { season_id: App.season, month: todayKarachi().slice(0, 7) };
    var f = this.form(d, { entry: true, merch: false }, true);
    var remark = h('textarea', { placeholder: 'Optional first remark' });
    var reason = h('textarea', { placeholder: 'Only needed for a partial payment (the same supplier and invoice again)' });
    var err = h('div', { class: 'error' });
    var ov = openModal('Add payment', 'The merchandiser then adds the product and SKUs; QC sees it after that.', h('div', null, f.el,
      h('label', { text: 'Remark' }), remark, h('label', { text: 'Reason' }), reason, err,
      h('div', { class: 'actions' },
        h('button', { class: 'btn secondary', type: 'button', text: 'Cancel', onclick: function () { ov.close(); } }),
        h('button', { class: 'btn', type: 'button', text: 'Save payment', onclick: async function () {
          err.textContent = '';
          var p = { remark: remark.value };
          ['season_id', 'month', 'merchandiser_id', 'supplier_name', 'invoice_no', 'invoice_date', 'amount', 'cheque_no', 'cheque_date', 'bank_name',
            'merch_debit_amount', 'merch_debit_reason'].forEach(function (k) { p[k] = f.I[k].value; });
          try {
            var res = await rpc('payment_add', { p: p, p_reason: reason.value || null });
            ov.close();
            toast('Payment ' + res.id + ' saved.' + (res.partial ? (res.request ? ' It is a partial payment and went to the Admin for approval.' : ' Saved as a partial payment.') : ''));
            self.refresh(); Badges.load();
          } catch (e) { err.textContent = errText(e); }
        } }))), { size: 'wide' });
  },

  async openEdit(r) {
    var self = this, side = this.side(), adm = side === 'admin';
    var open = seasonOpen() && !r.deleted_at;
    var mine = side === 'merch' && ([App.me.id].concat(App.me.also_handles || [])).indexOf(r.merchandiser_id) >= 0;
    var waitingPartial = r.partial_approved === false && !adm;
    var can = { entry: open && !waitingPartial && (adm || side === 'entry'), merch: open && !waitingPartial && (adm || mine) };
    var canQc = open && (adm || side === 'qc');
    var orig = this.original(r);
    var f = this.form(Object.assign({ hideCheque: side === 'qc' }, orig), can, false);
    if (!can.entry && !can.merch && side !== 'qc') { /* view only */ }
    var lines = (this.skus[r.id] || []).slice();
    var qcBox = null, QC = [];
    if (lines.length) {
      var t = h('table', null, h('thead', null, h('tr', null, h('th', { text: '#' }), h('th', { text: 'SKU' }), h('th', { text: 'Inspection date' }), h('th', { text: 'Result' }), h('th', { text: 'QC remark' }))));
      var tb = h('tbody'); t.appendChild(tb);
      lines.forEach(function (l) {
        var row = { l: l, date: h('input', { type: 'date', value: l.qc_date || '', max: todayKarachi(), disabled: !canQc }),
          res: h('select', { disabled: !canQc }, options([{ v: 'pass', t: 'Pass' }, { v: 'fail', t: 'Fail' }], l.qc_result, '—')),
          rem: h('input', { type: 'text', value: l.qc_remark || '', disabled: !canQc }) };
        QC.push(row);
        tb.appendChild(h('tr', null, h('td', { class: 'num', text: l.line_no }), h('td', { text: l.sku }), h('td', null, row.date), h('td', null, row.res), h('td', null, row.rem)));
      });
      var qcAmt = h('input', { type: 'text', value: r.qc_debit_amount == null ? '' : Number(r.qc_debit_amount).toFixed(2), disabled: !canQc, placeholder: '0' });
      var qcWhy = h('input', { type: 'text', value: r.qc_debit_reason || '', disabled: !canQc });
      qcBox = h('div', null, h('h3', { class: 'section', text: 'Step 3 · QC' }), h('div', { class: 'tablewrap' }, t),
        h('div', { class: 'grid2' }, h('div', null, h('label', { text: 'Debit Amount (QC)' }), qcAmt), h('div', null, h('label', { text: 'Reason for Debit (QC)' }), qcWhy)));
    } else if (r.status !== 'pending_approval') {
      qcBox = h('div', { class: 'note info', text: 'QC sees this payment after the merchandiser saves the product and SKUs.' });
    }
    var dnBox = null, dnInp = null;
    if (+r.total_debit > 0) {
      dnInp = h('input', { type: 'text', value: r.dn_no || '', disabled: !adm || !!r.deleted_at, placeholder: 'DN No' });
      dnBox = h('div', null, h('h3', { class: 'section', text: 'Debit note' }),
        h('div', { class: 'note ' + (r.dn_status === 'approved' && +r.dn_approved_total === +r.total_debit ? 'info' : 'warn') },
          'Total debit Rs ' + fmtAmt(r.total_debit) + ' (merchandiser ' + fmtAmt(r.merch_debit_amount || 0) + ', QC ' + fmtAmt(r.qc_debit_amount || 0) + '). ',
          r.dn_status === 'approved' ? 'DN ' + r.dn_no + ' approved by ' + nameOf(r.dn_approved_by) + ' on ' + fmtTime(r.dn_approved_at) + ' for Rs ' + fmtAmt(r.dn_approved_total) + '.' +
            (+r.dn_approved_total !== +r.total_debit ? ' The debit changed after that; the DN No needs approval again.' : '') : 'DN No not approved yet.'),
        adm && !r.deleted_at ? h('div', { class: 'inline' }, h('div', null, h('label', { text: 'DN No' }), dnInp),
          h('button', { class: 'btn small', type: 'button', text: 'Approve DN No', onclick: async function () {
            try { await rpc('payment_approve_dn', { p_id: r.id, p_dn_no: dnInp.value, p_version: r.version }); ov.close(); toast('DN No approved.'); self.refresh(); }
            catch (e) { toast(errText(e), true); }
          } })) : null);
    }
    var canWrite = can.entry || can.merch || canQc;
    var newRemark = h('textarea', { placeholder: 'Add a new remark (saved with the changes)', disabled: !canWrite });
    var reason = h('textarea', { placeholder: 'Why? Needed when you change a value that was already filled (goes to the Admin).', disabled: !canWrite });
    var err = h('div', { class: 'error' });
    var res = await Promise.all([
      sb.from('payment_remarks').select('*').eq('payment_id', r.id).order('written_at'),
      sb.from('change_requests').select('*').eq('payment_id', r.id).in('status', ['pending_head', 'pending_admin']),
      sb.from('payment_files').select('id,file_name,uploaded_at,uploaded_by').eq('payment_id', r.id).is('deleted_at', null)
    ]);
    var reqs = res[1].data || [];
    var notes = [];
    if (r.deleted_at) notes.push(h('div', { class: 'note info', text: 'This payment was deleted' + (r.delete_reason ? ': ' + r.delete_reason : '.') }));
    if (r.partial_approved === false) notes.push(h('div', { class: 'note warn', text: 'Partial payment of payment ' + r.parent_payment_id + '. Waiting for the Admin to approve it.' }));
    else if (r.parent_payment_id) notes.push(h('div', { class: 'note info', text: 'Partial payment of payment ' + r.parent_payment_id + ' (approved).' }));
    if (reqs.length) notes.push(h('div', { class: 'note warn' }, 'Waiting for approval: ', reqs.map(function (q) { return q.summary; }).join('; ')));
    if (r.imported_qc_notes) notes.push(h('div', { class: 'note info', text: 'Imported QC notes: ' + r.imported_qc_notes }));
    var files = res[2].data || [];
    var filesBox = h('div', null, h('h3', { class: 'section', text: 'Invoice files' }),
      files.length ? h('div', null, files.map(function (x) { return h('div', { text: x.file_name + ' · ' + nameOf(x.uploaded_by) + ', ' + fmtTime(x.uploaded_at) }); }))
        : h('div', { class: 'muted', text: 'No files yet. Uploading invoice scans will be added soon.' }));

    async function save() {
      err.textContent = '';
      var fields = {};
      if (can.entry || can.merch) {
        Object.keys(orig).forEach(function (k) {
          if (!f.I[k]) return;
          var v = f.I[k].value;
          if (String(v).trim() !== String(orig[k])) fields[k] = v;
        });
        if (fields.amount != null && Number(String(fields.amount).replace(/,/g, '')).toFixed(2) === orig.amount) delete fields.amount;
        if (fields.merch_debit_amount != null && fields.merch_debit_amount !== '' && Number(String(fields.merch_debit_amount).replace(/,/g, '')).toFixed(2) === orig.merch_debit_amount) delete fields.merch_debit_amount;
        if (fields.skus != null && fields.skus.split(/[\n,;]/).map(function (s) { return s.trim(); }).filter(Boolean).join('\n') === orig.skus) delete fields.skus;
      }
      var qcLines = [], qcExtra = {};
      if (canQc && QC.length) {
        QC.forEach(function (q) {
          var l = q.l;
          if ((q.date.value || '') !== (l.qc_date || '') || (q.res.value || '') !== (l.qc_result || '') || q.rem.value.trim() !== (l.qc_remark || ''))
            qcLines.push({ line_no: l.line_no, qc_date: q.date.value, qc_result: q.res.value, qc_remark: q.rem.value });
        });
        if (qcAmt.value.trim() !== (r.qc_debit_amount == null ? '' : Number(r.qc_debit_amount).toFixed(2))) qcExtra.qc_debit_amount = qcAmt.value;
        if (qcWhy.value.trim() !== (r.qc_debit_reason || '')) qcExtra.qc_debit_reason = qcWhy.value;
      }
      var remark = newRemark.value.trim();
      var doMain = Object.keys(fields).length > 0 || (remark && side !== 'qc');
      var doQc = qcLines.length > 0 || Object.keys(qcExtra).length > 0 || (remark && side === 'qc');
      if (!doMain && !doQc) { err.textContent = 'No changes to save.'; return; }
      var msg = [], version = r.version;
      try {
        if (doMain) {
          var a = await rpc('payment_save', { p_id: r.id, p_fields: fields, p_new_remark: remark, p_reason: reason.value, p_version: version });
          version = a.version; remark = '';
          if (a.applied && a.applied.length) msg.push('Saved: ' + a.applied.join(', '));
          (a.requests || []).forEach(function (q) { msg.push('Sent to the Admin for approval: ' + q.summary); });
        }
        if (doQc) {
          var b = await rpc('payment_save_qc', { p_id: r.id, p: Object.assign({ lines: qcLines, new_remark: remark }, qcExtra), p_version: version });
          if (b.lines) msg.push(b.lines + ' QC line(s) saved');
          if (b.debit) msg.push('QC debit saved');
        }
        if (newRemark.value.trim()) msg.push('Remark added');
        ov.close(); toast(msg.join(' · ') || 'Saved.'); self.refresh(); Badges.load();
      } catch (e) { err.textContent = errText(e); if (doMain && doQc) self.refresh(); }
    }

    var body = h('div', null, notes, f.el, qcBox, dnBox,
      h('label', { text: 'Remarks' }), remarksBlock(res[0].data || []), canWrite ? newRemark : null,
      can.entry || can.merch ? h('div', { class: 'reasonbox' }, h('label', { text: 'Reason' }), reason) : null, err,
      h('div', { class: 'actions' },
        adm && !r.deleted_at ? h('button', { class: 'btn danger left', type: 'button', text: 'Delete payment', onclick: async function () {
          var why = await confirmBox('Delete payment ' + r.id, 'The payment is hidden from everyone except the Admin and can be restored.', 'Delete', 'Reason');
          if (!why) return;
          try { await rpc('payment_delete', { p_id: r.id, p_reason: why }); ov.close(); toast('Payment deleted.'); self.refresh(); } catch (e) { toast(errText(e), true); }
        } }) : null,
        adm && r.deleted_at ? h('button', { class: 'btn secondary left', type: 'button', text: 'Restore payment', onclick: async function () {
          try { await rpc('payment_restore', { p_id: r.id }); ov.close(); toast('Payment restored.'); self.refresh(); } catch (e) { toast(errText(e), true); }
        } }) : null,
        h('button', { class: 'btn secondary', type: 'button', text: 'Close', onclick: function () { ov.close(); } }),
        canWrite ? h('button', { class: 'btn', type: 'button', text: 'Save', onclick: save }) : null),
      filesBox, adm ? await this.historyBlock(r.id) : null, await commentsBlock('payment', r.id));
    var ov = openModal('Payment ' + r.id + ' · ' + r.supplier_name, 'Inv ' + r.invoice_no + ' · ' + this.statusText[r.status] + ' · last changed ' + fmtTime(r.updated_at) +
      (r.updated_by ? ' by ' + nameOf(r.updated_by) : ''), body, { size: 'wide' });
  },

  async historyBlock(id) {
    var r = await sb.from('activity_log').select('*').eq('entity', 'payment').eq('entity_id', String(id)).order('at', { ascending: false }).limit(100);
    var box = h('div', { class: 'history' }, h('h3', { text: 'History' }));
    if (r.error || !r.data.length) { box.appendChild(h('div', { class: 'muted', text: 'No history yet.' })); return box; }
    r.data.forEach(function (a) {
      box.appendChild(h('div', { class: 'item' }, h('b', { text: a.change_type }), a.field ? ' · ' + a.field : '',
        a.field ? ': ' + (a.old_value || '(blank)') + ' → ' + (a.new_value || '(blank)') : '',
        a.reason ? h('div', { class: 'm', text: 'Reason: ' + a.reason }) : null,
        h('div', { class: 'm', text: (nameOf(a.user_id) || 'System') + ' · ' + fmtTime(a.at) })));
    });
    return box;
  },

  // ---------- bulk upload ----------
  bulkKeys: {
    'month': 'month', 'merchandiser': 'merchandiser', 'merchandiser name': 'merchandiser', 'supplier name': 'supplier_name', 'supplier': 'supplier_name',
    'invoice #': 'invoice_no', 'invoice no': 'invoice_no', 'invoice date': 'invoice_date', 'amount': 'amount', 'cheque #': 'cheque_no', 'cheque no': 'cheque_no',
    'cheque date': 'cheque_date', 'bank name': 'bank_name', 'bank': 'bank_name', 'debit amount': 'merch_debit_amount', 'debit amount (merchandiser)': 'merch_debit_amount',
    'reason for debit note': 'merch_debit_reason', 'reason for debit note (merchandiser)': 'merch_debit_reason', 'remarks': 'remark', 'remark': 'remark'
  },
  openBulk() {
    var self = this;
    if (!seasonOpen()) { toast('This season is closed.', true); return; }
    var header = ['Month', 'Merchandiser Name', 'Supplier Name', 'Invoice #', 'Invoice Date', 'Amount', 'Cheque #', 'Cheque Date', 'Bank Name',
      'Debit Amount', 'Reason for Debit Note', 'Remarks'];
    var ta = h('textarea', { class: 'paste', placeholder: 'Copy the rows from Excel (with the header row) and paste them here. No Product or SKU columns.' });
    var reason = h('textarea', { placeholder: 'Reason (only needed when some rows are partial payments)' });
    var out = h('div'), err = h('div', { class: 'error' });
    var rows = null;
    function showResult(res) {
      clear(out);
      var bad = res.errors;
      out.appendChild(h('div', { class: 'note ' + (bad ? 'bad' : 'info'), text: res.saved ? res.rows.length + ' payments saved.' : bad ? bad + ' of ' + res.rows.length + ' rows have errors. Nothing was saved. Fix them in Excel and paste again.' : 'All ' + res.rows.length + ' rows are fine.' }));
      var t = makeTable([{ k: 'line', t: 'Row', num: true },
        { k: 's', t: 'Supplier', get: function (x) { return (rows[x.line - 1] || {}).supplier_name || ''; } },
        { k: 'i', t: 'Invoice #', get: function (x) { return (rows[x.line - 1] || {}).invoice_no || ''; } },
        { k: 'ok', t: 'Check', get: function (x) { return x.ok ? h('span', { class: 'okc', text: x.partial ? 'OK (partial payment of ' + x.partial_of.join(', ') + ')' : 'OK' }) : h('span', { class: 'errs', text: x.error }); } }], null, { perPage: 500 });
      out.appendChild(t.el); t.render(res.rows);
      return bad;
    }
    var sendBtn = h('button', { class: 'btn', type: 'button', text: 'Save the payments', disabled: true, onclick: async function () {
      err.textContent = '';
      try {
        var res = await rpc('payment_bulk', { p_season: App.season, p_rows: rows, p_check_only: false, p_reason: reason.value || null });
        if (res.saved) { ov.close(); toast(res.rows.length + ' payments saved.'); self.refresh(); Badges.load(); }
        else { showResult(res); sendBtn.disabled = true; }
      } catch (e) { err.textContent = errText(e); }
    } });
    var ov = openModal('Bulk upload of payments', 'Season ' + seasonCode(App.season) + '. Columns (any order): ' + header.join(', ') + '. Merchandiser Name as in the tracker.',
      h('div', null, h('div', { class: 'toolbar' }, h('button', { class: 'btn small secondary', type: 'button', text: 'Copy the header row', onclick: function () {
        navigator.clipboard.writeText(header.join('\t')).then(function () { toast('Header row copied. Paste it in Excel.'); });
      } })), ta, h('label', { text: 'Reason' }), reason, err, out,
        h('div', { class: 'actions' }, h('button', { class: 'btn secondary', type: 'button', text: 'Close', onclick: function () { ov.close(); } }),
          h('button', { class: 'btn secondary', type: 'button', text: 'Check the rows', onclick: async function () {
            err.textContent = ''; clear(out); sendBtn.disabled = true;
            try {
              rows = parsePaste(ta.value, self.bulkKeys);
              var res = await rpc('payment_bulk', { p_season: App.season, p_rows: rows, p_check_only: true, p_reason: reason.value || null });
              sendBtn.disabled = showResult(res) > 0;
            } catch (e) { err.textContent = errText(e); }
          } }), sendBtn)), { size: 'wide', sticky: true });
  }
};
App.tabs.payments = Payments;
