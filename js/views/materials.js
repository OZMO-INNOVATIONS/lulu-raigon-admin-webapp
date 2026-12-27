/* ==========================================================================
   Raigon Arts Management System - Frames Material Stock Management View
   Raw Frame Materials, Stock Balance, Restock & Out-of-Stock Date Tracking
   ========================================================================== */

class MaterialsView {
  constructor() {
    this.container = document.getElementById('materialsView');
    this.searchQuery = '';
    this.selectedCategory = 'all';
    this.selectedStatus = 'all'; // 'all' | 'In Stock' | 'Low Stock' | 'Out of Stock'
  }

  setSearch(q) {
    this.searchQuery = String(q || '').trim().toLowerCase();
    this.renderTableOnly();
  }

  setCategory(cat) {
    this.selectedCategory = cat || 'all';
    this.render();
  }

  setStatus(status) {
    this.selectedStatus = this.selectedStatus === status && status !== 'all' ? 'all' : (status || 'all');
    this.render();
  }

  getFilteredList(materials) {
    return materials.filter(m => {
      if (this.selectedCategory !== 'all' && m.category !== this.selectedCategory) return false;
      if (this.selectedStatus !== 'all' && m.status !== this.selectedStatus) return false;
      if (this.searchQuery) {
        const hay = `${m.code} ${m.name} ${m.category} ${m.spec}`.toLowerCase();
        if (!hay.includes(this.searchQuery)) return false;
      }
      return true;
    });
  }

  renderStatusPill(status) {
    if (status === 'Out of Stock') {
      return `<span class="mat-status-pill is-out"><span class="mat-status-dot"></span>Out of Stock</span>`;
    }
    if (status === 'Low Stock') {
      return `<span class="mat-status-pill is-low"><span class="mat-status-dot"></span>Low Stock</span>`;
    }
    return `<span class="mat-status-pill is-ok"><span class="mat-status-dot"></span>In Stock</span>`;
  }

  formatDateLabel(isoDate) {
    if (!isoDate) return '';
    if (window.RaigonMonthPicker) {
      return window.RaigonMonthPicker.formatDisplay(isoDate);
    }
    return isoDate;
  }

  buildRowsHtml(filtered) {
    if (!filtered.length) {
      return `
        <tr>
          <td colspan="10" style="text-align: center; padding: 34px 16px; color: var(--text-muted);">
            <i class="fa-solid fa-box-open" style="font-size: 22px; margin-bottom: 8px; display: block; opacity: 0.55;"></i>
            No frame materials match your current filter.
          </td>
        </tr>
      `;
    }

    return filtered.map(m => {
      const pct = m.stockIn > 0 ? Math.min(100, Math.round((m.balance / m.stockIn) * 100)) : 0;
      const barColor = m.balance === 0 ? '#EA5455' : (m.balance <= m.minAlert ? '#F59E0B' : '#10B981');
      const restockStr = this.formatDateLabel(m.lastRestockDate);
      const oosStr = this.formatDateLabel(m.outOfStockDate);
      const safeId = m.id.replace(/'/g, "\\'");

      return `
        <tr>
          <td class="font-bold" style="color: var(--text-primary); white-space: nowrap;">${m.code}</td>
          <td>
            <div class="mat-name-cell">
              <div class="mat-item-name">${m.name}</div>
              <div class="mat-item-meta">
                <span class="mat-cat-tag">${m.category}</span>
                ${m.spec ? `<span>${m.spec}</span>` : ''}
              </div>
            </div>
          </td>
          <td class="font-semibold" style="color: #2563EB; text-align: center; white-space: nowrap;">${m.stockIn} <small class="text-muted">${m.unit}</small></td>
          <td class="font-semibold" style="text-align: center; white-space: nowrap;">${m.used} <small class="text-muted">${m.unit}</small></td>
          <td>
            <div class="mat-bal-cell">
              <strong style="color: ${barColor};">${m.balance} <small style="font-weight: 500;">${m.unit}</small></strong>
              <div class="mat-bal-track">
                <div class="mat-bal-fill" style="width: ${pct}%; background: ${barColor};"></div>
              </div>
            </div>
          </td>
          <td style="text-align: center; color: var(--text-muted); white-space: nowrap;">${m.minAlert} ${m.unit}</td>
          <td style="text-align: center; white-space: nowrap;">
            <span class="excel-date-pill is-dispatch"><i class="fa-regular fa-calendar"></i> ${restockStr || '—'}</span>
          </td>
          <td style="text-align: center; white-space: nowrap;">
            ${m.balance === 0 && oosStr ? `
              <span class="excel-date-pill is-return" title="Ran out of stock on ${oosStr}">
                <i class="fa-solid fa-calendar-xmark"></i> ${oosStr}
              </span>
            ` : `<span class="text-muted">—</span>`}
          </td>
          <td style="text-align: center;">${this.renderStatusPill(m.status)}</td>
          <td>
            <div class="mat-actions-cell">
              <button type="button" class="mat-restock-btn"
                title="Add new stock (+ Restock)"
                onclick="window.RaigonMaterialsView.openRestockModal('${safeId}')">
                <i class="fa-solid fa-plus"></i> Restock
              </button>
              <button type="button" class="mat-icon-btn" title="Edit Material"
                onclick="window.RaigonMaterialsView.openMaterialModal('${safeId}')">
                <i class="fa-solid fa-pen"></i>
              </button>
              <button type="button" class="mat-icon-btn is-del" title="Delete Material"
                onclick="window.RaigonMaterialsView.deleteMaterial('${safeId}')">
                <i class="fa-solid fa-trash"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  renderTableOnly() {
    const tbody = document.getElementById('materialsTableBody');
    if (!tbody || !window.RaigonStorage) return;
    const all = window.RaigonStorage.getFrameMaterials();
    const filtered = this.getFilteredList(all);
    tbody.innerHTML = this.buildRowsHtml(filtered);
  }

  render() {
    if (!this.container) this.container = document.getElementById('materialsView');
    if (!this.container || !window.RaigonStorage) return;

    const all = window.RaigonStorage.getFrameMaterials();
    const filtered = this.getFilteredList(all);
    const categories = Array.from(new Set(all.map(m => m.category))).sort();

    const totalStockIn = all.reduce((s, m) => s + m.stockIn, 0);
    const totalUsed = all.reduce((s, m) => s + m.used, 0);
    const totalBalance = all.reduce((s, m) => s + m.balance, 0);
    const lowStockCount = all.filter(m => m.status === 'Low Stock').length;
    const outOfStockCount = all.filter(m => m.status === 'Out of Stock').length;
    const inStockCount = all.filter(m => m.status === 'In Stock').length;

    const statusOptions = [
      { key: 'all', label: `All (${all.length})` },
      { key: 'In Stock', label: `In Stock (${inStockCount})` },
      { key: 'Low Stock', label: `Low Stock (${lowStockCount})` },
      { key: 'Out of Stock', label: `Out of Stock (${outOfStockCount})` }
    ];

    this.container.innerHTML = `
      <div class="page-header">
        <div class="page-title-block">
          <h1 class="page-title">Frames Material <span class="page-title-accent">Stock</span></h1>
          <p class="page-subtitle"><strong>Raigon Workshop</strong> · Mouldings, glass, mount boards, balance stock &amp; out-of-stock dates</p>
        </div>
        <div class="flex items-center gap-3" style="flex-wrap: wrap;">
          <button type="button" class="btn btn-secondary" onclick="window.RaigonMaterialsView.exportMaterialsExcel()">
            <i class="fa-solid fa-file-excel" style="color: #10B981;"></i> Export Excel
          </button>
          <button type="button" class="btn btn-primary" onclick="window.RaigonMaterialsView.openMaterialModal()">
            <i class="fa-solid fa-plus"></i> Add Material
          </button>
        </div>
      </div>

      <!-- MATERIALS & STOCK BALANCE TABLE -->
      <div class="table-card ledger-sheet-card">
        <div class="table-toolbar" style="gap: 12px;">
          <div class="toolbar-left" style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
            <div class="mat-search-wrap">
              <i class="fa-solid fa-magnifying-glass"></i>
              <input type="text" id="matSearchInput" class="mat-search-input"
                value="${this.searchQuery.replace(/"/g, '&quot;')}"
                placeholder="Search material, code or spec..."
                oninput="window.RaigonMaterialsView.setSearch(this.value)">
            </div>
            <select id="matCategoryFilter" class="form-select-sm"
              onchange="window.RaigonMaterialsView.setCategory(this.value)">
              <option value="all" ${this.selectedCategory === 'all' ? 'selected' : ''}>All Categories (${all.length})</option>
              ${categories.map(c => `<option value="${c}" ${this.selectedCategory === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </div>

          <div class="toolbar-right" style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            <div class="ledger-kpi-inline" style="margin-right: 4px;">
              <span class="ledger-kpi-item">In <strong>${totalStockIn}</strong></span>
              <span class="ledger-kpi-sep"></span>
              <span class="ledger-kpi-item">Used <strong>${totalUsed}</strong></span>
              <span class="ledger-kpi-sep"></span>
              <span class="ledger-kpi-item is-sold">Balance <strong>${totalBalance}</strong></span>
            </div>
            ${statusOptions.map(st => `
              <button type="button" class="mat-filter-pill ${this.selectedStatus === st.key ? 'active' : ''}"
                onclick="window.RaigonMaterialsView.setStatus('${st.key}')">
                ${st.label}
              </button>
            `).join('')}
          </div>
        </div>

        <div class="table-container excel-sheet-scroll">
          <table class="data-table materials-stock-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Material Details</th>
                <th style="text-align: center;">Stock In</th>
                <th style="text-align: center;">Used</th>
                <th>Balance Stock</th>
                <th style="text-align: center;">Min Alert</th>
                <th style="text-align: center;">Restock Date</th>
                <th style="text-align: center;">Out of Stock Date</th>
                <th style="text-align: center;">Status</th>
                <th style="text-align: right;">Actions</th>
              </tr>
            </thead>
            <tbody id="materialsTableBody">
              ${this.buildRowsHtml(filtered)}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const catSel = document.getElementById('matCategoryFilter');
    if (catSel && window.RaigonSelect2) {
      window.RaigonSelect2.enhance(catSel);
    }
  }

  openMaterialModal(id = '') {
    const form = document.getElementById('materialForm');
    if (form) form.reset();

    const list = window.RaigonStorage.getFrameMaterials();
    const existing = id ? list.find(m => m.id === id) : null;
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    document.getElementById('matFormId').value = existing ? existing.id : '';
    document.getElementById('matFormTitle').textContent = existing ? 'Edit Frame Material Stock' : 'Add New Frame Material';
    document.getElementById('matFormCode').value = existing ? existing.code : `MAT-${101 + list.length}`;
    document.getElementById('matFormName').value = existing ? existing.name : '';
    document.getElementById('matFormCategory').value = existing ? existing.category : 'Frame Moulding';
    document.getElementById('matFormSpec').value = existing ? existing.spec : '';
    document.getElementById('matFormUnit').value = existing ? existing.unit : 'pcs';
    document.getElementById('matFormStockIn').value = existing ? existing.stockIn : 50;
    document.getElementById('matFormUsed').value = existing ? existing.used : 0;
    document.getElementById('matFormMinAlert').value = existing ? existing.minAlert : 15;

    const restockEl = document.getElementById('matFormRestockDate');
    const oosEl = document.getElementById('matFormOutDate');
    if (restockEl) {
      restockEl.value = existing ? existing.lastRestockDate : todayIso;
      if (window.RaigonMonthPicker) window.RaigonMonthPicker.enhance(restockEl);
    }
    if (oosEl) {
      oosEl.value = existing && existing.outOfStockDate ? existing.outOfStockDate : '';
      if (window.RaigonMonthPicker) window.RaigonMonthPicker.enhance(oosEl);
    }

    const catSel = document.getElementById('matFormCategory');
    if (catSel && window.RaigonSelect2) {
      delete catSel.dataset.vuexySelect2Init;
      const next = catSel.nextElementSibling;
      if (next && next.classList.contains('vuexy-select2-container')) next.remove();
      window.RaigonSelect2.enhance(catSel);
    }

    this.updateMaterialModalPreview();
    window.RaigonModal.open('materialModal');
    setTimeout(() => document.getElementById('matFormName')?.focus(), 80);
  }

  updateMaterialModalPreview() {
    const stockIn = Math.max(0, parseInt(document.getElementById('matFormStockIn')?.value, 10) || 0);
    const used = Math.max(0, parseInt(document.getElementById('matFormUsed')?.value, 10) || 0);
    const minAlert = Math.max(0, parseInt(document.getElementById('matFormMinAlert')?.value, 10) || 0);
    const unit = document.getElementById('matFormUnit')?.value.trim() || 'pcs';
    const balance = Math.max(0, stockIn - used);

    const oosEl = document.getElementById('matFormOutDate');
    if (balance === 0 && oosEl && !oosEl.value) {
      const now = new Date();
      oosEl.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      if (window.RaigonMonthPicker) window.RaigonMonthPicker.syncTriggerLabel(oosEl);
    } else if (balance > 0 && oosEl && oosEl.value) {
      oosEl.value = '';
      if (window.RaigonMonthPicker) window.RaigonMonthPicker.syncTriggerLabel(oosEl);
    }

    const previewEl = document.getElementById('matFormLivePreview');
    if (previewEl) {
      const status = balance === 0 ? 'Out of Stock' : (balance <= minAlert ? 'Low Stock' : 'In Stock');
      const color = balance === 0 ? '#DC2626' : (balance <= minAlert ? '#D97706' : '#059669');
      previewEl.innerHTML = `Balance: <strong style="color:${color};">${balance} ${unit}</strong> • Status: <strong style="color:${color};">${status}</strong>`;
    }
  }

  async saveMaterialForm(e) {
    if (e) e.preventDefault();
    const id = document.getElementById('matFormId')?.value.trim() || '';
    const code = document.getElementById('matFormCode')?.value.trim() || '';
    const name = document.getElementById('matFormName')?.value.trim() || '';
    const category = document.getElementById('matFormCategory')?.value || 'Frame Moulding';
    const spec = document.getElementById('matFormSpec')?.value.trim() || '';
    const unit = document.getElementById('matFormUnit')?.value.trim() || 'pcs';
    const stockIn = Math.max(0, parseInt(document.getElementById('matFormStockIn')?.value, 10) || 0);
    const used = Math.max(0, parseInt(document.getElementById('matFormUsed')?.value, 10) || 0);
    const minAlert = Math.max(0, parseInt(document.getElementById('matFormMinAlert')?.value, 10) || 0);
    const lastRestockDate = document.getElementById('matFormRestockDate')?.value.trim() || '';
    const outOfStockDate = document.getElementById('matFormOutDate')?.value.trim() || '';

    try {
      const saved = await window.RaigonStorage.saveFrameMaterial({
        id, code, name, category, spec, unit, stockIn, used, minAlert, lastRestockDate, outOfStockDate
      });
      const bal = Math.max(0, (saved.stock_in ?? stockIn) - (saved.used ?? used));
      window.RaigonModal.close('materialModal');
      this.render();
      window.RaigonToast.show(`Saved "${saved.name}" (${bal} ${saved.unit} balance)!`, 'success');
    } catch (err) {
      window.RaigonToast.show(err.message || 'Could not save material.', 'error');
    }
  }

  openRestockModal(id) {
    const item = window.RaigonStorage.getFrameMaterials().find(m => m.id === id);
    if (!item) return;
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    document.getElementById('restockMatId').value = item.id;
    document.getElementById('restockMatName').textContent = `${item.name} (${item.code})`;
    document.getElementById('restockMatMeta').textContent = `Current Balance: ${item.balance} ${item.unit}`;
    document.getElementById('restockMatQty').value = Math.max(20, item.minAlert * 2 || 25);

    const dateEl = document.getElementById('restockMatDate');
    if (dateEl) {
      dateEl.value = todayIso;
      if (window.RaigonMonthPicker) window.RaigonMonthPicker.enhance(dateEl);
    }

    window.RaigonModal.open('restockMaterialModal');
    setTimeout(() => document.getElementById('restockMatQty')?.focus(), 80);
  }

  async saveRestockForm(e) {
    if (e) e.preventDefault();
    const id = document.getElementById('restockMatId')?.value;
    const addQty = Math.max(1, parseInt(document.getElementById('restockMatQty')?.value, 10) || 0);
    const dateIso = document.getElementById('restockMatDate')?.value.trim() || '';

    const updated = await window.RaigonStorage.restockFrameMaterial(id, addQty, dateIso);
    window.RaigonModal.close('restockMaterialModal');
    this.render();
    if (updated) {
      const bal = Math.max(0, (updated.stock_in ?? 0) - (updated.used ?? 0));
      window.RaigonToast.show(`Restocked +${addQty} ${updated.unit} for ${updated.name} (New Bal: ${bal})!`, 'success');
    }
  }

  deleteMaterial(id) {
    const item = window.RaigonStorage.getFrameMaterials().find(m => m.id === id);
    if (!item) return;
    window.RaigonModal.confirm({
      title: 'Delete Material',
      message: `Remove "${item.name}" (${item.code}) from Workshop Material Stock?`,
      confirmText: 'Delete',
      confirmClass: 'btn-danger',
      onConfirm: async () => {
        await window.RaigonStorage.deleteFrameMaterial(id);
        this.render();
        window.RaigonToast.show(`Removed "${item.name}".`, 'warning');
      }
    });
  }

  exportMaterialsExcel() {
    const list = window.RaigonStorage ? window.RaigonStorage.getFrameMaterials() : [];
    if (!list.length) return;

    const headers = ['Code', 'Material Name', 'Category', 'Spec', 'Unit', 'Stock In', 'Used', 'Balance', 'Min Alert', 'Restock Date', 'Out of Stock Date', 'Status'];
    const rows = list.map(m => [
      m.code, m.name, m.category, m.spec, m.unit, m.stockIn, m.used, m.balance, m.minAlert,
      m.lastRestockDate || '-', m.outOfStockDate || '-', m.status
    ]);

    if (window.XLSX) {
      const ws = window.XLSX.utils.aoa_to_sheet([headers, ...rows]);
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, 'Frame Materials');
      window.XLSX.writeFile(wb, 'Raigon_Frames_Material_Stock.xlsx');
      window.RaigonToast.show('Exported Frames Material Stock Excel!', 'success');
      return;
    }

    const csv = 'data:text/csv;charset=utf-8,' + [headers, ...rows].map(r => r.map(v => `"${v}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = encodeURI(csv);
    a.download = 'Raigon_Frames_Material_Stock.csv';
    a.click();
    window.RaigonToast.show('Exported Frames Material Stock CSV!', 'success');
  }
}

window.RaigonMaterialsView = new MaterialsView();
