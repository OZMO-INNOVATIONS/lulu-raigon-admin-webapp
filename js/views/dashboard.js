/* ==========================================================================
   Raigon Arts Management System - Kerala Lulu Mall Sales & Stock Dashboard
   ========================================================================== */

class DashboardView {
  constructor() {
    this.container = document.getElementById('dashboardView');
    this.selectedStore = '';
    this.selectedMonth = 'all'; // 'all' | 'YYYY-MM'
    this.selectedDateFilter = 'all'; // 'all' | 'YYYY-MM-DD'
    this.showAllDemand = false;
  }

  filterByStore(storeName) {
    this.selectedStore = this.selectedStore === storeName ? '' : storeName;
    this.showAllDemand = false;
    this.render();
  }

  clearStoreFilter() {
    this.selectedStore = '';
    this.showAllDemand = false;
    this.render();
  }

  toggleDemandMore() {
    this.showAllDemand = !this.showAllDemand;
    this.render();
  }

  confirmDeleteMonth(storeName, monthKey, monthLabel) {
    const scopeLabel = storeName ? `"${storeName}"` : 'ALL stores';
    const doDelete = async () => {
      try {
        const res = window.RaigonServer
          ? await window.RaigonServer.deleteMonthData(storeName || '', monthKey)
          : { invoices: 0, reports: 0, returns: 0 };
        if (window.RaigonStorage) {
          if (storeName) {
            window.RaigonStorage.syncStoreFromServer(storeName);
          } else {
            window.RaigonStorage.syncAllStoresFromServer();
          }
        }
        window.RaigonToast.show(
          `Deleted ${monthLabel} data for ${scopeLabel} (${res.invoices} invoice(s), ${res.reports} sales report(s), ${res.returns} return(s)).`,
          'warning'
        );
        this.render();
        if (window.RaigonCompare && document.getElementById('compareView')?.classList.contains('active')) {
          window.RaigonCompare.renderView();
        }
      } catch (err) {
        window.RaigonToast.show(`Failed to delete ${monthLabel}: ${err.message || err}`, 'error');
      }
    };

    if (window.RaigonModal && typeof window.RaigonModal.confirm === 'function') {
      window.RaigonModal.confirm({
        title: `Delete ${monthLabel} Data`,
        message: `Are you sure you want to delete all invoices, sales reports, and return bills for ${scopeLabel} in ${monthLabel}? This cannot be undone.`,
        confirmText: 'Delete Month',
        confirmClass: 'btn-danger',
        onConfirm: doDelete
      });
    } else {
      doDelete();
    }
  }

  setMonthFilter(dateOrMonthKey) {
    const raw = String(dateOrMonthKey || 'all').trim();
    if (!raw || raw === 'all') {
      this.selectedMonth = 'all';
      this.selectedDateFilter = 'all';
    } else {
      this.selectedDateFilter = raw;
      this.selectedMonth = raw.slice(0, 7);
    }
    this.render();
  }

  scrollStores(direction) {
    const track = document.getElementById('metricsStoresScroll');
    if (!track) return;
    const firstCard = track.querySelector('.metric-card');
    const step = firstCard ? firstCard.getBoundingClientRect().width + 20 : 260;
    track.scrollBy({ left: direction * step, behavior: 'smooth' });
  }

  updateStoreScrollArrows() {
    const track = document.getElementById('metricsStoresScroll');
    const prevBtn = document.getElementById('metricsScrollPrev');
    const nextBtn = document.getElementById('metricsScrollNext');
    if (!track || !prevBtn || !nextBtn) return;

    const hasOverflow = track.scrollWidth > track.clientWidth + 4;
    if (!hasOverflow) {
      prevBtn.classList.add('is-hidden');
      nextBtn.classList.add('is-hidden');
      return;
    }

    prevBtn.classList.toggle('is-hidden', track.scrollLeft <= 4);
    nextBtn.classList.toggle('is-hidden', track.scrollLeft + track.clientWidth >= track.scrollWidth - 4);
  }

  getCardTheme(index) {
    const themes = [
      { card: 'metric-card-primary', iconBox: 'icon-primary', trend: 'trend-primary', pill: 'pill-primary', stroke: '#EAB308', fillTop: 'rgba(248, 206, 82, 0.38)', fillBottom: 'rgba(248, 206, 82, 0.02)' },
      { card: 'metric-card-info', iconBox: 'icon-info', trend: 'trend-info', pill: 'pill-info', stroke: '#3B82F6', fillTop: 'rgba(59, 130, 246, 0.28)', fillBottom: 'rgba(59, 130, 246, 0.02)' },
      { card: 'metric-card-success', iconBox: 'icon-success', trend: 'trend-success', pill: 'pill-success', stroke: '#10B981', fillTop: 'rgba(16, 185, 129, 0.28)', fillBottom: 'rgba(16, 185, 129, 0.02)' },
      { card: 'metric-card-warning', iconBox: 'icon-warning', trend: 'trend-warning', pill: 'pill-warning', stroke: '#F97316', fillTop: 'rgba(249, 115, 22, 0.28)', fillBottom: 'rgba(249, 115, 22, 0.02)' }
    ];
    return themes[index % themes.length];
  }

  getStoreSeries(store, idx) {
    if (store.sparklineSeries && store.sparklineSeries.length >= 4) {
      return store.sparklineSeries;
    }
    const s = Math.max(4, Number(store.totalStock) || 12);
    const sold = Math.max(2, Number(store.totalSold) || 8);
    const bal = Math.max(1, Number(store.totalBalance) || 4);
    const wavePresets = [
      [bal * 0.9, s * 0.45, sold * 0.85, s * 0.38, s * 0.95, sold * 0.65, sold * 1.05],
      [s * 0.35, sold * 0.7, bal * 1.1, s * 0.82, sold * 0.55, s * 0.95, sold * 0.9],
      [sold * 0.4, s * 0.72, sold * 0.52, s * 0.96, bal * 0.85, sold * 1.05, s * 0.78],
      [bal * 0.8, s * 0.55, sold * 0.92, s * 0.42, s * 0.85, s * 0.98, sold * 0.7]
    ];
    return wavePresets[idx % wavePresets.length];
  }

  buildMountainChartSvg(uid, series, theme, delayMs = 0) {
    const width = 220;
    const height = 44;
    const padTop = 7;
    const padBottom = 39;
    const values = (series && series.length >= 2) ? series : [4, 12, 7, 16, 10, 18, 13];
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;

    const pts = values.map((v, i) => {
      const x = Number(((i / (values.length - 1)) * width).toFixed(2));
      const norm = (v - min) / span;
      const y = Number((padBottom - norm * (padBottom - padTop)).toFixed(2));
      return { x, y };
    });

    let lineD = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cx = Number(((p0.x + p1.x) / 2).toFixed(2));
      lineD += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
    }
    const areaD = `${lineD} L ${width} ${height} L 0 ${height} Z`;

    let peak = pts[0];
    pts.forEach(p => {
      if (p.y < peak.y) peak = p;
    });

    return `
      <div class="metric-sparkline-wrap">
        <svg class="mountain-sparkline-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="mountainGrad_${uid}" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="${theme.fillTop}" />
              <stop offset="100%" stop-color="${theme.fillBottom}" />
            </linearGradient>
          </defs>
          <line x1="0" y1="15" x2="${width}" y2="15" stroke="${theme.stroke}" stroke-opacity="0.14" stroke-dasharray="3 4" stroke-width="1" />
          <line x1="0" y1="30" x2="${width}" y2="30" stroke="${theme.stroke}" stroke-opacity="0.14" stroke-dasharray="3 4" stroke-width="1" />
          <path class="mountain-area" d="${areaD}" fill="url(#mountainGrad_${uid})" style="animation-delay: ${delayMs}ms;" />
          <path class="mountain-line" d="${lineD}" stroke="${theme.stroke}" style="animation-delay: ${delayMs}ms;" />
          <circle class="mountain-dot-ring" cx="${peak.x}" cy="${peak.y}" r="5.5" fill="${theme.stroke}" opacity="0.45" />
          <circle class="mountain-dot-core" cx="${peak.x}" cy="${peak.y}" r="3" fill="${theme.stroke}" stroke="#FFFFFF" stroke-width="1.3" />
        </svg>
      </div>
    `;
  }

  renderTransferAlertPill(storeSummaries) {
    if (!storeSummaries || storeSummaries.length === 0) return '';

    const ranked = storeSummaries
      .map(s => {
        const sellPct = s.totalStock > 0 ? Math.min(100, Math.round((s.totalSold / s.totalStock) * 100)) : 0;
        return { ...s, sellPct };
      })
      .filter(s => s.totalBalance <= 12 || s.hasZeroProduct)
      .sort((a, b) => a.totalBalance - b.totalBalance || b.sellPct - a.sellPct);

    if (ranked.length === 0) return '';
    const topStore = ranked[0];
    const safeName = topStore.storeName.replace(/'/g, "\\'");

    return `
      <button type="button"
        class="transfer-mini-pill ${this.selectedStore === topStore.storeName ? 'is-active' : ''}"
        onclick="window.RaigonDashboardView.filterByStore('${safeName}')"
        title="Priority #1 for next stock transfer (${topStore.totalBalance} nos left • ${topStore.sellPct}% sold)">
        <span class="transfer-mini-dot"></span>
        <i class="fa-solid fa-truck-fast" style="color: #EA5455;"></i>
        <span class="transfer-mini-label">Next Transfer:</span>
        <strong class="transfer-mini-store">${topStore.storeName}</strong>
        <span class="transfer-mini-bal">${topStore.totalBalance} Bal</span>
      </button>
    `;
  }

  exportLedgerExcel() {
    if (!window.RaigonStorage) return;
    const matrix = window.RaigonStorage.getLedgerMatrix(this.selectedStore);
    const months = this.selectedMonth === 'all'
      ? matrix.months
      : matrix.months.filter(m => m.key === this.selectedMonth);

    const storeLabel = this.selectedStore || 'All Kerala Lulu Stores';
    const topGroupRow = ['Item', 'Code', 'Rate (₹)'];
    const subHeadRow = ['Fixed Product', 'SKU', 'Rate'];

    months.forEach(m => {
      const colSpan = 4 + m.dispatchCount;
      topGroupRow.push(m.label, ...Array(colSpan - 1).fill(''));
      for (let i = 0; i < m.dispatchCount; i++) {
        subHeadRow.push(`Dispatch-${i + 1} (PDF)`);
      }
      subHeadRow.push(
        'Lulu Sales',
        'Return / Damage',
        'Closing Bal',
        'Sales Amount (₹)'
      );
    });

    const dataRows = matrix.products.map(p => {
      const row = [`${p.label} - ${p.name}`, p.code, p.rate];
      months.forEach(m => {
        const cell = m.products[p.code] || {};
        for (let i = 0; i < m.dispatchCount; i++) {
          row.push(cell.dispatches?.[i] || 0);
        }
        row.push(
          cell.sold || 0,
          cell.returnDmg || 0,
          cell.closingBal || 0,
          cell.salesAmount || 0
        );
      });
      return row;
    });

    const totalRow = ['TOTAL', '', ''];
    months.forEach(m => {
      for (let i = 0; i < m.dispatchCount; i++) {
        totalRow.push(m.totals.dispatches?.[i] || 0);
      }
      totalRow.push(
        m.totals.sold,
        m.totals.returnDmg,
        m.totals.closingBal,
        m.totals.salesAmount
      );
    });

    const aoa = [topGroupRow, subHeadRow, ...dataRows, totalRow];

    if (window.XLSX) {
      const ws = window.XLSX.utils.aoa_to_sheet(aoa);
      const merges = [];
      let cursorCol = 3;
      months.forEach(m => {
        const span = 4 + m.dispatchCount;
        merges.push({ s: { r: 0, c: cursorCol }, e: { r: 0, c: cursorCol + span - 1 } });
        cursorCol += span;
      });
      ws['!merges'] = merges;
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, 'Stock Ledger');
      const safeFile = storeLabel.replace(/\s+/g, '_');
      window.XLSX.writeFile(wb, `${safeFile}_Monthly_Stock_Report.xlsx`);
      window.RaigonToast.show(`Exported ${storeLabel} Excel Stock Sheet!`, 'success');
      return;
    }

    const csv = 'data:text/csv;charset=utf-8,' + aoa.map(r => r.map(v => `"${v}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = encodeURI(csv);
    a.download = `${storeLabel.replace(/\s+/g, '_')}_Monthly_Stock_Report.csv`;
    a.click();
    window.RaigonToast.show(`Exported ${storeLabel} CSV Stock Sheet!`, 'success');
  }

  render() {
    const prevStoresScrollLeft = document.getElementById('metricsStoresScroll')?.scrollLeft || 0;
    const stats = window.RaigonStorage.getDashboardStats();
    const matrix = window.RaigonStorage.getLedgerMatrix(this.selectedStore);
    const visibleMonths = this.selectedMonth === 'all'
      ? matrix.months
      : matrix.months.filter(m => m.key === this.selectedMonth);

    if (this.selectedMonth !== 'all' && visibleMonths.length === 0) {
      this.selectedMonth = 'all';
    }
    const activeMonths = this.selectedMonth === 'all' ? matrix.months : visibleMonths;

    // Totals for the active view (all visible months or selected month)
    const viewTotals = activeMonths.reduce((acc, m) => {
      acc.dispatched += m.totals.totalDispatched;
      acc.sold += m.totals.sold;
      acc.returnDmg += m.totals.returnDmg;
      acc.salesAmount += m.totals.salesAmount;
      acc.closingBal = m.totals.closingBal;
      return acc;
    }, { dispatched: 0, sold: 0, returnDmg: 0, closingBal: 0, salesAmount: 0 });

    const editStoreTarget = this.selectedStore || (stats.storeSummaries[0]?.storeName || 'Lulu Trivandrum');
    const editMonthTarget = activeMonths[activeMonths.length - 1]?.key || '2026-12';

    this.container.innerHTML = `
      <div class="page-header">
        <div class="page-title-block">
          <h1 class="page-title">Dashboard <span class="page-title-accent">Overview</span></h1>
          <p class="page-subtitle"><strong>Raigon Arts</strong> · Kerala Lulu Mall ${matrix.products.length}-product monthly stock &amp; sales ledger</p>
        </div>
        <div class="flex items-center gap-3" style="flex-wrap: wrap;">
          ${this.renderTransferAlertPill(stats.storeSummaries)}
          <button class="btn btn-primary" onclick="window.RaigonStoresView.openStoreModal()">
            <i class="fa-solid fa-store"></i> Add New Store
          </button>
        </div>
      </div>

      <!-- Kerala Lulu Mall Store Summary Cards (Scrollable) + Pinned Total Store -->
      <div class="metrics-layout">
        <div class="metrics-stores-scroll-wrap">
          <button type="button" id="metricsScrollPrev" class="metrics-scroll-arrow prev is-hidden"
            onclick="window.RaigonDashboardView.scrollStores(-1)" aria-label="Scroll stores left" title="Previous stores">
            <i class="fa-solid fa-chevron-left"></i>
          </button>
          <div class="metrics-stores-scroll" id="metricsStoresScroll" onscroll="window.RaigonDashboardView.updateStoreScrollArrows()">
            ${stats.storeSummaries.map((store, idx) => {
      const theme = this.getCardTheme(idx);
      const isSelected = this.selectedStore === store.storeName;
      const series = this.getStoreSeries(store, idx);
      const mountainSvg = this.buildMountainChartSvg(`store_${idx}`, series, theme, idx * 90);
      const sellRate = store.totalStock > 0 ? Math.min(100, Math.round((store.totalSold / store.totalStock) * 100)) : 0;
      return `
            <div class="metric-card ${theme.card} ${isSelected ? 'is-selected' : ''}"
              style="cursor: pointer; --card-delay: ${idx * 70}ms;"
              onclick="window.RaigonDashboardView.filterByStore('${store.storeName.replace(/'/g, "\\'")}')"
              title="Click to inspect monthly stock ledger for ${store.storeName}">
              <div class="metric-card-body" style="align-items: center; margin-bottom: 10px;">
                <span class="metric-store-pill ${theme.pill}" style="margin-bottom: 0;"><i class="fa-solid fa-location-dot"></i> ${store.storeName}</span>
                <div class="metric-icon-box lulu-logo-box" style="border-color: ${theme.stroke}45; width: 38px; height: 38px;">
                  <img src="${store.storeLogo || 'assets/images/lulu_logo.png'}" alt="${store.storeName}" class="lulu-logo-img">
                </div>
              </div>
              <div class="metric-triple-stats">
                <div class="metric-stat-item">
                  <span class="metric-stat-num" style="color: ${theme.stroke};">${store.totalSold}</span>
                  <span class="metric-stat-lbl">Sold</span>
                </div>
                <div class="metric-stat-item">
                  <span class="metric-stat-num">${store.totalStock}</span>
                  <span class="metric-stat-lbl">Stock</span>
                </div>
                <div class="metric-stat-item">
                  <span class="metric-stat-num" style="${store.totalBalance <= 5 ? 'color: #EA5455;' : ''}">${store.totalBalance}</span>
                  <span class="metric-stat-lbl">Bal</span>
                </div>
              </div>
              ${mountainSvg}
              <div class="metric-card-footer">
                <div style="display: flex; align-items: center; gap: 5px;">
                  <span class="trend-subtext" style="font-size: 11px;">Sales:</span>
                  <span class="trend-pill ${theme.trend}" style="font-size: 12px;">₹${store.totalSales.toLocaleString('en-IN')}</span>
                </div>
                <span class="metric-rate-chip" style="color: ${theme.stroke};">${sellRate}% Sold</span>
              </div>
            </div>
          `;
    }).join('')}
          </div>
          <button type="button" id="metricsScrollNext" class="metrics-scroll-arrow next is-hidden"
            onclick="window.RaigonDashboardView.scrollStores(1)" aria-label="Scroll stores right" title="More stores">
            <i class="fa-solid fa-chevron-right"></i>
          </button>
        </div>

        <!-- Overall Total Revenue & Stock Card (Pinned) -->
        <div class="metrics-total-pinned">
        ${(() => {
        const totalTheme = {
          stroke: '#F8CE52',
          fillTop: 'rgba(248, 206, 82, 0.42)',
          fillBottom: 'rgba(248, 206, 82, 0.02)'
        };
        const totalSeries = stats.storeSummaries.length >= 2
          ? stats.storeSummaries.map(s => Math.max(1, s.totalSales))
          : [18000, 32000, 25200, 44000, 37500, 65600];
        const totalDelay = stats.storeSummaries.length * 90;
        const totalSellRate = stats.totalStock > 0 ? Math.min(100, Math.round((stats.totalSold / stats.totalStock) * 100)) : 0;
        return `
            <div class="metric-card metric-card-hero"
              style="cursor: pointer; --card-delay: ${stats.storeSummaries.length * 70}ms;"
              onclick="window.RaigonDashboardView.clearStoreFilter()"
              title="Click to show combined Kerala Lulu Mall monthly ledger">
              <div class="metric-card-body" style="align-items: center; margin-bottom: 10px;">
                <span class="metric-store-pill pill-total" style="margin-bottom: 0; background: rgba(212, 191, 138, 0.16); color: #F4DF9F; border-color: rgba(212, 191, 138, 0.4);"><i class="fa-solid fa-crown"></i> Total Store</span>
                <div class="metric-icon-box" style="width: 38px; height: 38px; font-size: 15px; background: rgba(212, 191, 138, 0.16); color: #F4DF9F; border: 1px solid rgba(212, 191, 138, 0.35);">
                  <i class="fa-solid fa-boxes-stacked"></i>
                </div>
              </div>
              <div class="metric-triple-stats">
                <div class="metric-stat-item">
                  <span class="metric-stat-num" style="color: #F4DF9F;">${stats.totalSold}</span>
                  <span class="metric-stat-lbl">Sold</span>
                </div>
                <div class="metric-stat-item">
                  <span class="metric-stat-num">${stats.totalStock}</span>
                  <span class="metric-stat-lbl">Stock</span>
                </div>
                <div class="metric-stat-item">
                  <span class="metric-stat-num">${stats.totalBalance}</span>
                  <span class="metric-stat-lbl">Bal</span>
                </div>
              </div>
              ${this.buildMountainChartSvg('total_kerala', totalSeries, totalTheme, totalDelay)}
              <div class="metric-card-footer">
                <div style="display: flex; align-items: center; gap: 5px;">
                  <span class="trend-subtext" style="font-size: 11px; color: rgba(244, 223, 159, 0.72);">Sales:</span>
                  <span class="trend-pill" style="font-size: 12px; color: #F4DF9F;">₹${stats.totalRevenue.toLocaleString('en-IN')}</span>
                </div>
                <span class="metric-rate-chip">${totalSellRate}% Sold</span>
              </div>
            </div>
          `;
      })()}
        </div>
      </div>

      ${this.renderSelectedStoreInsights()}

      <!-- EXCEL-STYLE MONTHLY STOCK DETAILS SHEET (FIXED PRODUCTS) -->
      <div class="table-card ledger-sheet-card">
        <div class="table-toolbar">
          <div class="toolbar-left" style="display: flex; align-items: center; gap: 12px;">
            <span class="lulu-title-pill">
              <img src="${this.selectedStore ? window.RaigonStorage.getStoreLogo(this.selectedStore) : 'assets/images/lulu_logo.png'}" alt="Store Logo">
            </span>
            <div>
              <h3 class="text-lg font-bold" style="margin: 0;">
                ${this.selectedStore ? `${this.selectedStore} — Monthly Stock Ledger` : 'All Kerala Lulu — Monthly Stock Ledger'}
              </h3>
              <p class="text-xs text-muted" style="margin: 2px 0 0 0;">
                Fixed ${matrix.products.length} Products • 1, 2 or 3+ Dispatch Bills (PDF) per Month • Month-End Lulu Sales &amp; Return/Damage Sheet
              </p>
            </div>
          </div>

          <div class="toolbar-right" style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
            <button type="button" class="btn btn-secondary btn-sm ledger-upload-btn"
              onclick="window.RaigonStoresView.openUploadModal('${editStoreTarget.replace(/'/g, "\\'")}', '${editMonthTarget}')"
              title="Upload Raigon Dispatch, Lulu Sales, or Return/Damage PDF & Excel bills">
              <i class="fa-solid fa-cloud-arrow-up" style="color: #2563EB;"></i> Upload PDF / Excel
            </button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="window.RaigonDashboardView.exportLedgerExcel()">
              <i class="fa-solid fa-file-excel" style="color: #10B981;"></i> Export Excel
            </button>
            ${this.selectedStore ? `
              <button type="button" class="btn btn-sm" style="background: #FCE4E4; color: #EA5455; border: 1px solid #F7C5C5;"
                onclick="window.RaigonStoresView.confirmDeleteStore('${this.selectedStore.replace(/'/g, "\\'")}')">
                <i class="fa-solid fa-trash"></i> Delete Store
              </button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="window.RaigonDashboardView.clearStoreFilter()">
                <i class="fa-solid fa-layer-group"></i> All Stores
              </button>
            ` : ''}
          </div>
        </div>

        <!-- Store & Month Filter Bar + Minimal Summary & Slide Strip -->
        <div class="ledger-controls-bar">
          <div class="ledger-month-dropdown-wrap">
            <span class="ledger-group-label">Date / Month</span>
            <input type="hidden" id="ledgerMonthSelect" value="${this.selectedMonth === 'all' ? 'all' : (this.selectedDateFilter || this.selectedMonth)}"
              data-allow-all="true" data-compact="true"
              onchange="window.RaigonDashboardView.setMonthFilter(this.value)">
            ${this.selectedMonth !== 'all' ? `
              <button type="button" class="ledger-reset-all-btn"
                onclick="window.RaigonDashboardView.setMonthFilter('all')"
                title="Show all ${matrix.months.length} months">
                <i class="fa-solid fa-rotate-left"></i> All
              </button>
            ` : ''}
          </div>

          <div class="ledger-right-controls">
            <div class="ledger-kpi-inline">
              <span class="ledger-kpi-item">Disp <strong>${viewTotals.dispatched}</strong></span>
              <span class="ledger-kpi-sep"></span>
              <span class="ledger-kpi-item is-sold">Sold <strong>${viewTotals.sold}</strong></span>
              <span class="ledger-kpi-sep"></span>
              <span class="ledger-kpi-item is-return">Return <strong>${viewTotals.returnDmg}</strong></span>
              <span class="ledger-kpi-sep"></span>
              <span class="ledger-kpi-item is-bal">Bal <strong>${viewTotals.closingBal}</strong></span>
              <span class="ledger-kpi-sep"></span>
              <span class="ledger-kpi-total">₹${viewTotals.salesAmount.toLocaleString('en-IN')}</span>
            </div>
            <div id="ledgerToolbarNav" class="ledger-slide-controls" title="Drag table with mouse or click arrows to slide">
              <button type="button" id="ledgerPrevBtn" class="ledger-slide-btn" onclick="window.RaigonDashboardView.slideLedger(-1)" aria-label="Slide left">
                <i class="fa-solid fa-chevron-left"></i>
              </button>
              <span class="ledger-slide-hint"><i class="fa-solid fa-hand"></i> Slide</span>
              <button type="button" id="ledgerNextBtn" class="ledger-slide-btn" onclick="window.RaigonDashboardView.slideLedger(1)" aria-label="Slide right">
                <i class="fa-solid fa-chevron-right"></i>
              </button>
            </div>
          </div>
        </div>

        <!-- EXCEL-STYLE MULTI-MONTH STOCK & SALES GRID -->
        <div id="excelSheetWrap" class="excel-sheet-wrap ${activeMonths.length === 1 ? 'is-single-month' : 'is-all-months'}">
          <button type="button" id="ledgerFloatLeftBtn" class="excel-float-arrow excel-float-left"
            onclick="window.RaigonDashboardView.slideLedger(-1)" aria-label="Slide months left" title="Slide Left">
            <i class="fa-solid fa-chevron-left"></i>
          </button>
          <button type="button" id="ledgerFloatRightBtn" class="excel-float-arrow excel-float-right"
            onclick="window.RaigonDashboardView.slideLedger(1)" aria-label="Slide months right" title="Slide Right">
            <i class="fa-solid fa-chevron-right"></i>
          </button>
          <div id="excelSheetScroll" class="table-container excel-sheet-scroll">
          <table class="data-table excel-ledger-table ${activeMonths.length === 1 ? 'is-single-month' : 'is-all-months'}">
            <thead>
              <tr class="excel-month-group-row">
                <th rowspan="2" class="excel-sticky-col excel-items-head">
                  <div class="excel-items-head-row">
                    <div>
                      <div class="excel-items-head-title">Items (${matrix.products.length})</div>
                      <div class="excel-items-head-sub">Product • SKU • Rate</div>
                    </div>
                    <button type="button" class="excel-add-item-btn"
                      onclick="window.RaigonStoresView.openProductsModal()"
                      title="Add or manage fixed items across all Lulu stores">
                      <i class="fa-solid fa-plus"></i> Add Item
                    </button>
                  </div>
                </th>
                ${activeMonths.map(m => `
                  <th colspan="${4 + m.dispatchCount}" class="excel-month-banner">
                    <div class="excel-month-banner-inner">
                      <span class="excel-month-title">
                        ${m.label}
                        <span class="excel-month-bill-count">${m.dispatchCount} ${m.dispatchCount === 1 ? 'Bill' : 'Bills'}</span>
                      </span>
                      <div class="excel-month-meta">
                        <span class="excel-month-sales-text">₹${m.totals.salesAmount.toLocaleString('en-IN')}</span>
                        <button type="button" class="excel-month-edit-btn"
                          title="Edit ${m.label} bills for ${editStoreTarget}"
                          onclick="window.RaigonStoresView.openLedgerModal('${editStoreTarget.replace(/'/g, "\\'")}', '${m.key}')">
                          <i class="fa-solid fa-pen"></i> Edit
                        </button>
                        <button type="button" class="excel-month-del-btn"
                          title="Delete ${m.label} data (invoices & sales reports)"
                          aria-label="Delete ${m.label}"
                          onclick="window.RaigonDashboardView.confirmDeleteMonth('${this.selectedStore ? this.selectedStore.replace(/'/g, "\\'") : ''}', '${m.key}', '${m.label.replace(/'/g, "\\'")}')">
                          <i class="fa-solid fa-trash-can"></i>
                        </button>
                      </div>
                    </div>
                  </th>
                `).join('')}
              </tr>
              <tr class="excel-subhead-row">
                ${activeMonths.map(m => {
          const showStoreDates = Boolean(this.selectedStore);
          const sDate = showStoreDates ? window.RaigonStorage.formatShortDateBadge(m.salesDate) : '';
          const rDate = showStoreDates ? window.RaigonStorage.formatShortDateBadge(m.returnDate) : '';
          return `
                  ${Array.from({ length: m.dispatchCount }, (_, i) => {
            const dDate = showStoreDates ? window.RaigonStorage.formatShortDateBadge(m.dispatchDates?.[i]) : '';
            const tip = showStoreDates
              ? `${m.dispatchBills?.[i] || `Dispatch-${i + 1} PDF`}${dDate ? ` • ${dDate}` : ''}`
              : `Combined Dispatch-${i + 1} across all stores`;
            return `
                    <th class="col-dispatch ${i === 0 ? 'col-month-start' : ''}" title="${tip}">
                      <div>Dispatch-${i + 1}</div>
                      ${dDate ? `<span class="excel-date-pill is-dispatch"><i class="fa-regular fa-calendar"></i> ${dDate}</span>` : `<small>Raigon PDF</small>`}
                    </th>`;
          }).join('')}
                  <th class="col-sales" title="${showStoreDates ? (m.salesBill || 'Lulu Sales Report') : 'Combined Sold Qty'}">
                    <div>Sold</div>
                    ${sDate ? `<span class="excel-date-pill is-sales"><i class="fa-regular fa-calendar"></i> ${sDate}</span>` : `<small>Lulu Report</small>`}
                  </th>
                  <th class="col-return" title="${showStoreDates ? (m.returnBill || 'Return / Damage Bill') : 'Combined Return / Damage'}">
                    <div>Return / Dmg</div>
                    ${rDate ? `<span class="excel-date-pill is-return"><i class="fa-regular fa-calendar"></i> ${rDate}</span>` : `<small>Items Bill</small>`}
                  </th>
                  <th class="col-bal">Closing Bal<br><small>In Store</small></th>
                  <th class="col-amt">Sales Amt<br><small>Total (₹)</small></th>
                `;
        }).join('')}
              </tr>
            </thead>
            <tbody>
              ${matrix.products.map(p => `
                <tr>
                  <td class="excel-sticky-col excel-product-cell">
                    <div class="excel-prod-meta">
                      <div class="excel-prod-name" title="${window.escapeHtml(p.name)}">${window.escapeHtml(p.name)}</div>
                      <div class="excel-prod-sub">#${window.escapeHtml(p.code)} • ₹${p.rate.toLocaleString('en-IN')}</div>
                    </div>
                  </td>
                  ${activeMonths.map(m => {
        const c = m.products[p.code] || {};
        const balClass = c.closingBal === 0 ? 'cell-zero' : (c.closingBal <= 3 ? 'cell-low' : '');
        const dispatchCells = Array.from({ length: m.dispatchCount }, (_, i) => {
          const val = c.dispatches?.[i] || 0;
          return `<td class="excel-num-cell col-dispatch-val ${i === 0 ? 'col-month-start' : ''}">${val > 0 ? val : '<span class="cell-dash">—</span>'}</td>`;
        }).join('');
        return `
                      ${dispatchCells}
                      <td class="excel-num-cell col-sales-val">${c.sold}</td>
                      <td class="excel-num-cell col-return-val ${c.returnDmg > 0 ? 'has-return' : ''}">${c.returnDmg}</td>
                      <td class="excel-num-cell col-bal-val ${balClass}">${c.closingBal}</td>
                      <td class="excel-num-cell col-amt-val">₹${Number(c.salesAmount || 0).toLocaleString('en-IN')}</td>
                    `;
      }).join('')}
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr class="excel-total-row">
                <td class="excel-sticky-col excel-total-label">
                  <span>TOTAL (${matrix.products.length})</span>
                </td>
                ${activeMonths.map(m => `
                  ${Array.from({ length: m.dispatchCount }, (_, i) => `
                    <td class="excel-num-cell col-dispatch-val ${i === 0 ? 'col-month-start' : ''}">${m.totals.dispatches?.[i] || 0}</td>
                  `).join('')}
                  <td class="excel-num-cell col-sales-val">${m.totals.sold}</td>
                  <td class="excel-num-cell col-return-val ${m.totals.returnDmg > 0 ? 'has-return' : ''}">${m.totals.returnDmg}</td>
                  <td class="excel-num-cell col-bal-val">${m.totals.closingBal}</td>
                  <td class="excel-num-cell col-amt-total">₹${m.totals.salesAmount.toLocaleString('en-IN')}</td>
                `).join('')}
              </tr>
            </tfoot>
          </table>
          </div>
        </div>
      </div>
    `;

    const monthSel = document.getElementById('ledgerMonthSelect');
    if (monthSel && window.RaigonMonthPicker) {
      window.RaigonMonthPicker.enhance(monthSel, { allowAll: true, compact: true });
    }
    this.initLedgerDragScroll();
    const restoredTrack = document.getElementById('metricsStoresScroll');
    if (restoredTrack && prevStoresScrollLeft > 0) {
      restoredTrack.scrollLeft = prevStoresScrollLeft;
    }
    requestAnimationFrame(() => {
      if (restoredTrack && prevStoresScrollLeft > 0) {
        restoredTrack.scrollLeft = prevStoresScrollLeft;
      }
      this.updateStoreScrollArrows();
    });
    if (!this._resizeBound) {
      this._resizeBound = true;
      window.addEventListener('resize', () => this.updateStoreScrollArrows());
    }
  }

  slideLedger(direction = 1) {
    const scroller = document.getElementById('excelSheetScroll');
    if (!scroller) return;
    const step = Math.max(320, Math.round((scroller.clientWidth - 260) * 0.78));
    scroller.scrollBy({
      left: direction * step,
      behavior: 'smooth'
    });
  }

  applyLedgerViewportHeight() {
    const scroller = document.getElementById('excelSheetScroll');
    if (!scroller) return;

    const table = scroller.querySelector('.excel-ledger-table');
    const groupRow = table?.querySelector('thead tr.excel-month-group-row');
    if (table && groupRow) {
      const gh = Math.ceil(groupRow.getBoundingClientRect().height);
      if (gh > 0) table.style.setProperty('--excel-group-row-h', `${gh}px`);
    }

    const thead = table?.querySelector('thead');
    const tfoot = table?.querySelector('tfoot');
    const rows = table ? Array.from(table.querySelectorAll('tbody tr')) : [];
    if (table && rows.length > 10) {
      const headH = thead ? thead.getBoundingClientRect().height : 0;
      const footH = tfoot ? tfoot.getBoundingClientRect().height : 0;
      let tenRowsH = 0;
      for (let i = 0; i < 10; i++) {
        tenRowsH += rows[i].getBoundingClientRect().height;
      }
      const targetH = Math.ceil(headH + tenRowsH + footH + 2);
      const viewportCap = Math.max(360, window.innerHeight - 170);
      scroller.style.maxHeight = `${Math.min(targetH, viewportCap)}px`;
    } else {
      scroller.style.maxHeight = 'none';
    }
  }

  updateLedgerScrollUI() {
    const scroller = document.getElementById('excelSheetScroll');
    const wrap = document.getElementById('excelSheetWrap');
    if (!scroller || !wrap) return;

    const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    const canScroll = maxScroll > 6;
    const atStart = scroller.scrollLeft <= 4;
    const atEnd = scroller.scrollLeft >= maxScroll - 4;

    wrap.classList.toggle('is-scrollable', canScroll);
    wrap.classList.toggle('has-scroll-left', canScroll && !atStart);
    wrap.classList.toggle('has-scroll-right', canScroll && !atEnd);

    const stickyCell = scroller.querySelector('.excel-sticky-col');
    const floatLeft = document.getElementById('ledgerFloatLeftBtn');
    if (stickyCell && floatLeft) {
      floatLeft.style.left = `${stickyCell.offsetWidth + 10}px`;
    }

    const navBar = document.getElementById('ledgerToolbarNav');
    const prevBtn = document.getElementById('ledgerPrevBtn');
    const nextBtn = document.getElementById('ledgerNextBtn');
    if (navBar) navBar.style.display = canScroll ? 'inline-flex' : 'none';
    if (prevBtn) prevBtn.disabled = !canScroll || atStart;
    if (nextBtn) nextBtn.disabled = !canScroll || atEnd;
  }

  initLedgerDragScroll() {
    const scroller = document.getElementById('excelSheetScroll');
    if (!scroller) return;

    let isPointerDown = false;
    let hasDragged = false;
    let startX = 0;
    let startScrollLeft = 0;

    scroller.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('button, a, input, select, textarea, label')) return;
      isPointerDown = true;
      hasDragged = false;
      startX = e.pageX;
      startScrollLeft = scroller.scrollLeft;
    });

    const stopDrag = () => {
      if (!isPointerDown) return;
      isPointerDown = false;
      scroller.classList.remove('is-dragging');
      if (hasDragged) {
        setTimeout(() => { hasDragged = false; }, 0);
      }
    };

    scroller.addEventListener('mousemove', (e) => {
      if (!isPointerDown) return;
      const dx = e.pageX - startX;
      if (!hasDragged && Math.abs(dx) > 4) {
        hasDragged = true;
        scroller.classList.add('is-dragging');
      }
      if (hasDragged) {
        e.preventDefault();
        scroller.scrollLeft = startScrollLeft - dx * 1.15;
      }
    });

    if (this._ledgerMouseUpHandler) {
      window.removeEventListener('mouseup', this._ledgerMouseUpHandler);
    }
    this._ledgerMouseUpHandler = stopDrag;
    window.addEventListener('mouseup', this._ledgerMouseUpHandler);
    scroller.addEventListener('mouseleave', stopDrag);

    scroller.addEventListener('click', (e) => {
      if (hasDragged) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);

    scroller.addEventListener('wheel', (e) => {
      if (e.shiftKey && Math.abs(e.deltaY) > 0) {
        e.preventDefault();
        scroller.scrollLeft += e.deltaY;
      }
    }, { passive: false });

    scroller.addEventListener('scroll', () => this.updateLedgerScrollUI(), { passive: true });

    if (this._ledgerResizeHandler) {
      window.removeEventListener('resize', this._ledgerResizeHandler);
    }
    this._ledgerResizeHandler = () => {
      this.applyLedgerViewportHeight();
      this.updateLedgerScrollUI();
    };
    window.addEventListener('resize', this._ledgerResizeHandler);

    requestAnimationFrame(() => {
      this.applyLedgerViewportHeight();
      this.updateLedgerScrollUI();
    });
  }

  renderSelectedStoreInsights() {
    if (!this.selectedStore || !window.RaigonStorage) return '';
    const ins = window.RaigonStorage.getStoreDetailInsights(this.selectedStore);
    const highList = this.showAllDemand ? (ins.allHighDemand || ins.highDemand) : ins.highDemand;
    const lowList = this.showAllDemand ? (ins.allLowDemand || ins.lowDemand) : ins.lowDemand;
    const hasMore = (ins.allHighDemand || []).length > 3 || (ins.allLowDemand || []).length > 3;

    return `
      <section class="store-insights-panel" style="margin-top: 0; margin-bottom: 24px;">
        <div class="store-insights-banner">
          <div class="store-insights-banner-left">
            <span class="lulu-title-pill" style="width: 44px; height: 44px;"><img src="${window.RaigonStorage.getStoreLogo(ins.storeName)}" alt="${ins.storeName}"></span>
            <div>
              <h3 class="store-insights-title">${window.escapeHtml(ins.storeName)} — Product Demand Analysis</h3>
              <p class="store-insights-sub">${window.escapeHtml(ins.city)} • Store Manager: ${window.escapeHtml(ins.manager)}</p>
            </div>
          </div>
          ${hasMore ? `
            <button type="button" class="store-insight-more-btn"
              onclick="window.RaigonDashboardView.toggleDemandMore()">
              ${this.showAllDemand ? 'Show Less' : 'More'}
            </button>
          ` : ''}
        </div>

        <div class="store-insights-grid">
          <!-- CARD 1: HIGH DEMAND & HIGH SALE PRODUCTS -->
          <div class="store-insight-card card-high">
            <div class="store-insight-head">
              <div class="store-insight-head-left">
                <div class="store-insight-icon"><i class="fa-solid fa-arrow-trend-up"></i></div>
                <div>
                  <h4 class="store-insight-title">High Demand &amp; High Sale</h4>
                  <p class="store-insight-sub">Top-performing frame models in ${ins.storeName}</p>
                </div>
              </div>
              <span class="store-insight-pill" style="background: rgba(40, 199, 111, 0.14); color: #1F9D57;">Best Sellers</span>
            </div>
            <div class="store-insight-body">
              ${highList.length === 0 ? `<p class="text-xs text-muted">No product data available yet.</p>` : highList.map((p, idx) => `
                <div class="store-product-box box-high">
                  <div class="store-product-left">
                    <div class="store-product-badge">#${idx + 1}</div>
                    <div class="store-product-info">
                      <div class="store-product-name" title="${window.escapeHtml(p.name)}">${window.escapeHtml(p.name)}</div>
                      <div class="store-product-meta-row">
                        <span class="store-code-tag">#${window.escapeHtml(p.code)}</span>
                        <span class="store-product-code">Bal: ${p.balance} nos${p.rate > 0 ? ` • ₹${Number(p.rate).toLocaleString('en-IN')}` : ''}</span>
                      </div>
                    </div>
                  </div>
                  <div class="store-product-stat">
                    <span class="store-product-qty">${p.soldQty} nos</span>
                    <span class="store-product-pct">${p.sellPct}% Sold</span>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- CARD 2: LOW DEMAND & LOW SALE PRODUCTS -->
          <div class="store-insight-card card-low">
            <div class="store-insight-head">
              <div class="store-insight-head-left">
                <div class="store-insight-icon"><i class="fa-solid fa-arrow-trend-down"></i></div>
                <div>
                  <h4 class="store-insight-title">Low Demand &amp; Low Sale</h4>
                  <p class="store-insight-sub">Slow-moving frame models in ${ins.storeName}</p>
                </div>
              </div>
              <span class="store-insight-pill" style="background: rgba(255, 159, 67, 0.16); color: #C96A09;">Slow Moving</span>
            </div>
            <div class="store-insight-body">
              ${lowList.length === 0 ? `<p class="text-xs text-muted">No slow-moving items found.</p>` : lowList.map((p, idx) => `
                <div class="store-product-box box-low">
                  <div class="store-product-left">
                    <div class="store-product-badge">#${idx + 1}</div>
                    <div class="store-product-info">
                      <div class="store-product-name" title="${window.escapeHtml(p.name)}">${window.escapeHtml(p.name)}</div>
                      <div class="store-product-meta-row">
                        <span class="store-code-tag">#${window.escapeHtml(p.code)}</span>
                        <span class="store-product-code">Bal: ${p.balance} nos${p.rate > 0 ? ` • ₹${Number(p.rate).toLocaleString('en-IN')}` : ''}</span>
                      </div>
                    </div>
                  </div>
                  <div class="store-product-stat">
                    <span class="store-product-qty">${p.soldQty} nos</span>
                    <span class="store-product-pct">${p.sellPct}% of ${p.sentQty}</span>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </section>
    `;
  }
}

window.RaigonDashboardView = new DashboardView();
