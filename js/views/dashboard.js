/* ==========================================================================
   Raigon Arts Management System - Kerala Lulu Mall Sales & Stock Dashboard
   ========================================================================== */

class DashboardView {
  constructor() {
    this.container = document.getElementById('dashboardView');
    this.selectedStore = '';
    this.showAll = false;
  }

  filterByStore(storeName) {
    this.selectedStore = this.selectedStore === storeName ? '' : storeName;
    this.render();
  }

  clearStoreFilter() {
    this.selectedStore = '';
    this.render();
  }

  toggleShowAll() {
    this.showAll = !this.showAll;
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
      { card: 'metric-card-primary', iconBox: 'icon-primary', trend: 'trend-primary', pill: 'pill-primary', icon: 'fa-store', stroke: '#EAB308', fillTop: 'rgba(248, 206, 82, 0.38)', fillBottom: 'rgba(248, 206, 82, 0.02)' },
      { card: 'metric-card-info', iconBox: 'icon-info', trend: 'trend-info', pill: 'pill-info', icon: 'fa-building', stroke: '#3B82F6', fillTop: 'rgba(59, 130, 246, 0.28)', fillBottom: 'rgba(59, 130, 246, 0.02)' },
      { card: 'metric-card-success', iconBox: 'icon-success', trend: 'trend-success', pill: 'pill-success', icon: 'fa-shop', stroke: '#10B981', fillTop: 'rgba(16, 185, 129, 0.28)', fillBottom: 'rgba(16, 185, 129, 0.02)' },
      { card: 'metric-card-warning', iconBox: 'icon-warning', trend: 'trend-warning', pill: 'pill-warning', icon: 'fa-cart-shopping', stroke: '#F97316', fillTop: 'rgba(249, 115, 22, 0.28)', fillBottom: 'rgba(249, 115, 22, 0.02)' }
    ];
    return themes[index % themes.length];
  }

  getStoreSeries(store, reports, idx) {
    const storeReports = reports.filter(r => r.storeName === store.storeName);
    if (storeReports.length >= 2) {
      const base = storeReports.slice().reverse().flatMap(r => [
        Number(r.stockSupplied) || 4,
        Number(r.soldQty) || 3,
        Number(r.balanceStock) || 2
      ]);
      if (base.length >= 6) return base.slice(0, 7);
    }
    const s = Math.max(4, Number(store.totalStock) || 12);
    const sold = Math.max(2, Number(store.totalSold) || 8);
    const bal = Math.max(1, Number(store.totalBalance) || 4);
    const wavePresets = [
      [bal * 0.9, s * 0.45, sold * 0.85, s * 0.38, s * 0.95, sold * 0.65, sold * 1.05],
      [s * 0.35, sold * 0.7, bal * 1.1, s * 0.82, sold * 0.55, s * 0.95, sold * 0.9],
      [sold * 0.4, s * 0.72, sold * 0.52, s * 0.96, bal * 0.85, sold * 1.05, s * 0.78],
      [bal * 0.8, s * 0.55, sold * 0.92, s * 0.42, sold * 0.85, s * 0.98, sold * 0.7]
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

    // Smooth cubic bezier mountain ridge path
    let lineD = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cx = Number(((p0.x + p1.x) / 2).toFixed(2));
      lineD += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
    }
    const areaD = `${lineD} L ${width} ${height} L 0 ${height} Z`;

    // Find highest peak point for animated pulse dot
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

  renderTransferAlertPill(storeSummaries, reports) {
    if (!storeSummaries || storeSummaries.length === 0) return '';

    const ranked = storeSummaries
      .map(s => {
        const hasZeroCounter = reports.some(r => r.storeName === s.storeName && (Number(r.balanceStock) || 0) === 0);
        const sellPct = s.totalStock > 0 ? Math.min(100, Math.round((s.totalSold / s.totalStock) * 100)) : 0;
        return { ...s, hasZeroCounter, sellPct };
      })
      .filter(s => s.totalBalance <= 12 || s.hasZeroCounter)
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

  render() {
    const stats = window.RaigonStorage.getDashboardStats();
    const reports = window.RaigonStorage.getStoreReports();

    const filteredReports = this.selectedStore
      ? reports.filter(r => r.storeName === this.selectedStore)
      : reports;

    const visibleReports = (this.showAll || this.selectedStore)
      ? filteredReports
      : filteredReports.slice(0, 5);

    this.container.innerHTML = `
      <div class="page-header">
        <div class="page-title-block">
          <h1 class="page-title">Dashboard <span class="page-title-accent">Overview</span></h1>
          <p class="page-subtitle"><strong>Raigon Arts</strong> · Kerala Lulu Mall frame sales &amp; stock analysis</p>
        </div>
        <div class="flex items-center gap-3" style="flex-wrap: wrap;">
          ${this.renderTransferAlertPill(stats.storeSummaries, reports)}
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
      const series = this.getStoreSeries(store, reports, idx);
      const mountainSvg = this.buildMountainChartSvg(`store_${idx}`, series, theme, idx * 90);
      const sellRate = store.totalStock > 0 ? Math.min(100, Math.round((store.totalSold / store.totalStock) * 100)) : 0;
      return `
            <div class="metric-card ${theme.card} ${isSelected ? 'is-selected' : ''}"
              style="cursor: pointer; --card-delay: ${idx * 70}ms;"
              onclick="window.RaigonDashboardView.filterByStore('${store.storeName.replace(/'/g, "\\'")}')"
              title="Click to filter reports for ${store.storeName}">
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
              title="Click to show all Kerala Lulu Mall reports">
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

      <!-- Bottom Store Sales & Stock Analysis Table -->
      <div class="table-card">
        <div class="table-toolbar">
          <div class="toolbar-left" style="display: flex; align-items: center; gap: 10px;">
            <span class="lulu-title-pill"><img src="${this.selectedStore ? window.RaigonStorage.getStoreLogo(this.selectedStore) : 'assets/images/lulu_logo.png'}" alt="Store Logo"></span>
            <h3 class="text-lg font-bold">
              ${this.selectedStore
        ? `${this.selectedStore} — Sales & Stock Report (${filteredReports.length})`
        : 'Lulu Mall Sales & Stock Reports'}
            </h3>
          </div>
          <div class="toolbar-right" style="display: flex; align-items: center; gap: 8px;">
            ${this.selectedStore ? `
              <button class="btn btn-sm" style="background: #FCE4E4; color: #EA5455; border: 1px solid #F7C5C5;" onclick="window.RaigonStoresView.confirmDeleteStore('${this.selectedStore.replace(/'/g, "\\'")}')">
                <i class="fa-solid fa-trash"></i> Delete Store
              </button>
              <button class="btn btn-secondary btn-sm" onclick="window.RaigonDashboardView.clearStoreFilter()">
                <i class="fa-solid fa-filter-circle-xmark"></i> Show All Stores
              </button>
            ` : ''}
            ${!this.selectedStore && filteredReports.length > 5 ? `
              <button class="btn btn-secondary btn-sm" onclick="window.RaigonDashboardView.toggleShowAll()">
                ${this.showAll ? 'Show Recent 5' : `View All (${filteredReports.length})`} <i class="fa-solid fa-arrow-${this.showAll ? 'up' : 'right'}"></i>
              </button>
            ` : ''}
          </div>
        </div>

        <div class="table-container">
          <table class="data-table">
            <thead>
              <tr>
                <th>Report ID</th>
                <th>Lulu Store</th>
                <th>Store Manager</th>
                <th>Stock</th>
                <th>Sold</th>
                <th>Balance</th>
                <th>Sales</th>
                <th>Total Sales</th>
                <th>Status</th>
                <th style="text-align: center;">Delete</th>
              </tr>
            </thead>
            <tbody>
              ${visibleReports.length === 0 ? `
                <tr>
                  <td colspan="10" style="text-align: center; padding: 32px; color: var(--text-muted);">
                    No Lulu Mall sales reports match your filter.
                  </td>
                </tr>
              ` : visibleReports.map(rep => {
            const stock = Number(rep.stockSupplied) || 0;
            const sold = Number(rep.soldQty) || 0;
            const balance = Number(rep.balanceStock) || 0;
            const sellPct = stock > 0 ? Math.min(100, Math.round((sold / stock) * 100)) : 0;
            const barColor = sellPct >= 75 ? '#10B981' : (sellPct >= 45 ? '#F8CE52' : '#3B82F6');
            const balanceColor = balance === 0 ? '#EF4444' : (balance <= 5 ? '#F59E0B' : 'var(--text-primary)');
            const pendingAmt = Number(rep.balanceAmount) || 0;
            return `
                  <tr>
                    <td class="font-bold text-primary">${rep.id}</td>
                    <td>
                      <div class="customer-avatar-cell">
                        <div class="lulu-avatar-badge">
                          <img src="${rep.storeLogo || window.RaigonStorage.getStoreLogo(rep.storeName)}" alt="${rep.storeName}" class="lulu-logo-img">
                        </div>
                        <div>
                          <div class="font-bold" style="color: var(--text-primary);">${rep.storeName}</div>
                          <div class="text-xs text-muted">${rep.city || ''}${rep.reportDate ? ' • ' + rep.reportDate : ''}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div class="font-semibold">${rep.managerName || '—'}</div>
                      <div class="text-xs text-muted">${rep.storeCode || rep.phone || ''}</div>
                    </td>
                    <td class="font-bold">${stock}</td>
                    <td class="font-bold" style="color: #28C76F;">${sold}</td>
                    <td class="font-bold" style="color: ${balanceColor};">${balance}</td>
                    <td>
                      <div class="sell-rate-cell" title="${sold} of ${stock} frames sold (${sellPct}%)">
                        <div class="sell-rate-track">
                          <div class="sell-rate-fill" style="width: ${sellPct}%; background: ${barColor};"></div>
                        </div>
                        <span class="sell-rate-pct">${sellPct}%</span>
                      </div>
                    </td>
                    <td>
                      <div class="font-bold">₹${Number(rep.totalAmount || 0).toLocaleString('en-IN')}</div>
                      <div class="text-xs ${pendingAmt > 0 ? 'text-warning' : 'text-muted'}" style="${pendingAmt > 0 ? 'color: #E0821D; font-weight: 600;' : ''}">
                        ${pendingAmt > 0 ? `Due: ₹${pendingAmt.toLocaleString('en-IN')}` : 'Settled'}
                      </div>
                    </td>
                    <td>${this.getStockStatusBadge(rep.stockStatus)}</td>
                    <td>
                      <div class="table-actions" style="justify-content: center;">
                        <button class="action-btn delete" title="Delete ${rep.storeName} (${rep.id})" onclick="window.RaigonStoresView.confirmDelete('${rep.id}', '${rep.storeName.replace(/'/g, "\\'")}')">
                          <i class="fa-regular fa-trash-can"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                `;
          }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      ${this.renderSelectedStoreInsights()}
    `;

    requestAnimationFrame(() => this.updateStoreScrollArrows());
    if (!this._resizeBound) {
      this._resizeBound = true;
      window.addEventListener('resize', () => this.updateStoreScrollArrows());
    }
  }

  renderSelectedStoreInsights() {
    if (!this.selectedStore || !window.RaigonStorage) return '';
    const ins = window.RaigonStorage.getStoreDetailInsights(this.selectedStore);

    return `
      <section class="store-insights-panel">
        <div class="store-insights-banner">
          <div class="store-insights-banner-left">
            <span class="lulu-title-pill" style="width: 44px; height: 44px;"><img src="${window.RaigonStorage.getStoreLogo(ins.storeName)}" alt="${ins.storeName}"></span>
            <div>
              <h3 class="store-insights-title">${ins.storeName} — Product Demand Analysis</h3>
              <p class="store-insights-sub">${ins.city} • Store Manager: ${ins.manager}</p>
            </div>
          </div>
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
              ${ins.highDemand.length === 0 ? `<p class="text-xs text-muted">No product data available yet.</p>` : ins.highDemand.map((p, idx) => `
                <div class="store-product-box box-high">
                  <div class="store-product-left">
                    <div class="store-product-badge">#${idx + 1}</div>
                    <div class="store-product-info">
                      <div class="store-product-name" title="${p.name}">${p.name}</div>
                      <div class="store-product-meta-row">
                        <span class="store-code-tag">#${p.code}</span>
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
              ${ins.lowDemand.length === 0 ? `<p class="text-xs text-muted">No slow-moving items found.</p>` : ins.lowDemand.map((p, idx) => `
                <div class="store-product-box box-low">
                  <div class="store-product-left">
                    <div class="store-product-badge">#${idx + 1}</div>
                    <div class="store-product-info">
                      <div class="store-product-name" title="${p.name}">${p.name}</div>
                      <div class="store-product-meta-row">
                        <span class="store-code-tag">#${p.code}</span>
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

  getStockStatusBadge(status) {
    let badgeClass = 'badge-completed';
    if (status === 'Low Stock') badgeClass = 'badge-pending';
    if (status === 'Restock Needed') badgeClass = 'badge-cancelled';
    if (status === 'In Stock') badgeClass = 'badge-completed';

    return `
      <span class="badge ${badgeClass}">
        <span class="badge-dot"></span> ${status || 'In Stock'}
      </span>
    `;
  }
}

window.RaigonDashboardView = new DashboardView();
