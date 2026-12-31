/* ==========================================================================
   Raigon Arts Management System - Lulu Mall Store Reports Storage Layer
   ========================================================================== */

window.escapeHtml = function (val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

const STORAGE_KEYS = {
  STORES: 'raigon_lulu_store_reports_v2',
  AUTH: 'raigon_arts_auth',
  LOGO: 'raigon_arts_brand_logo'
};

const INITIAL_STORE_REPORTS = [];

class StorageManager {
  constructor() {
    this.memoryReports = [];
    this.init();
  }

  init() {
    try {
      localStorage.removeItem(STORAGE_KEYS.STORES);
      localStorage.removeItem('raigon_lulu_store_reports');
    } catch (e) {
      // ignore
    }
    if (!localStorage.getItem(STORAGE_KEYS.AUTH)) {
      localStorage.setItem(STORAGE_KEYS.AUTH, JSON.stringify({ isLoggedIn: false, user: 'Admin' }));
    }
  }

  // --- Image Compression Utility ---
  compressImageDataUrl(dataUrl, maxDimension = 1000, quality = 0.75) {
    return new Promise((resolve) => {
      if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
        return resolve(dataUrl);
      }

      if (dataUrl.length < 200000) {
        return resolve(dataUrl);
      }

      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(compressedDataUrl);
      };
      img.onerror = () => {
        resolve(dataUrl);
      };
      img.src = dataUrl;
    });
  }

  // --- Store Reports CRUD (In-memory synced from Server, no localStorage data) ---
  getStoreReports() {
    return Array.isArray(this.memoryReports) ? this.memoryReports : [];
  }

  saveStoreReport(reportData) {
    const reports = this.getStoreReports();
    const existingIndex = reports.findIndex(r => r.id === reportData.id);

    if (existingIndex >= 0) {
      reports[existingIndex] = { ...reports[existingIndex], ...reportData };
    } else {
      if (!reportData.id) {
        const lastIdNum = reports.reduce((max, r) => {
          const num = parseInt(String(r.id || '').replace('LU-', ''), 10);
          return !isNaN(num) && num > max ? num : max;
        }, 1000);
        reportData.id = `LU-${lastIdNum + 1}`;
      }
      reports.unshift(reportData);
    }

    this.memoryReports = reports;
    return reportData;
  }

  deleteStoreReport(id) {
    this.memoryReports = this.getStoreReports().filter(r => r.id !== id);
    return true;
  }

  deleteStoreByName(storeName) {
    this.memoryReports = this.getStoreReports().filter(r => r.storeName !== storeName);
    return true;
  }

  syncStoreFromServer(storeName) {
    if (!window.RaigonServer || !window.RaigonCompare) return;
    const branch = window.RaigonServer.findBranchForStore(storeName);
    if (!branch) return;

    const invoices = window.RaigonServer.getInvoicesForStore(storeName);
    const salesReports = window.RaigonServer.getSalesReportsForStore(storeName);

    const summary = window.RaigonCompare.buildComparison(storeName);
    const stockSupplied = summary.totalSent;
    const soldQty = summary.totalSold;
    const balanceStock = summary.totalBalance;
    const totalAmount = Math.round(summary.totalSales);
    const stockStatus = balanceStock === 0 && stockSupplied > 0
      ? 'Restock Needed'
      : (stockSupplied > 0 && balanceStock <= 5 ? 'Low Stock' : 'In Stock');

    const reports = this.getStoreReports();
    const matchingIndices = [];
    reports.forEach((r, idx) => {
      if (r.storeName === storeName) matchingIndices.push(idx);
    });

    const todayStr = new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
    const noteText = `${invoices.length} invoice(s), ${salesReports.length} sales report(s).`;

    const branchManager = window.RaigonServer.getBranchManagerName(branch);
    const branchLogo = window.RaigonServer.getBranchStoreLogo(branch);

    if (matchingIndices.length > 0) {
      const primaryIdx = matchingIndices[0];
      const primary = reports[primaryIdx];
      reports[primaryIdx] = {
        ...primary,
        storeLogo: branchLogo || primary.storeLogo || 'assets/images/lulu_logo.png',
        managerName: branchManager || primary.managerName || '',
        stockSupplied,
        soldQty,
        balanceStock,
        totalAmount,
        advancePaid: totalAmount,
        balanceAmount: 0,
        stockStatus,
        reportDate: todayStr,
        notes: noteText
      };
      for (let i = 1; i < matchingIndices.length; i++) {
        const secIdx = matchingIndices[i];
        reports[secIdx] = {
          ...reports[secIdx],
          stockSupplied: 0,
          soldQty: 0,
          balanceStock: 0,
          totalAmount: 0,
          advancePaid: 0,
          balanceAmount: 0,
          stockStatus: 'In Stock'
        };
      }
      this.memoryReports = reports;
    } else {
      this.saveStoreReport({
        id: null,
        storeName,
        storeCode: (branch.site_codes && branch.site_codes[0]) || '',
        storeLogo: branchLogo || 'assets/images/lulu_logo.png',
        managerName: branchManager || '',
        phone: '',
        address: '',
        city: storeName.replace(/^Lulu\s+/i, ''),
        stockSupplied,
        soldQty,
        balanceStock,
        reportDate: todayStr,
        totalAmount,
        advancePaid: totalAmount,
        balanceAmount: 0,
        paymentStatus: 'Paid',
        stockStatus,
        notes: noteText
      });
    }
  }

  syncAllStoresFromServer() {
    if (!window.RaigonServer || !window.RaigonServer.lastSyncAt) return;
    const branches = window.RaigonServer.getBranchesForLulu();
    const activeStoreNames = new Set(
      branches.map(b => window.RaigonServer.getStoreDisplayName(b))
    );

    // Remove local store rows that were deleted from Server
    const currentReports = this.getStoreReports();
    const filtered = currentReports.filter(r => activeStoreNames.has(r.storeName));
    if (filtered.length !== currentReports.length) {
      this.memoryReports = filtered;
    }

    // Sync every active Server branch into local store reports
    activeStoreNames.forEach(storeName => {
      this.syncStoreFromServer(storeName);
    });
  }

  // --- Store Summaries & Dashboard Analytics ---
  getStoreLogo(storeName) {
    if (window.RaigonServer) {
      const branch = window.RaigonServer.findBranchForStore(storeName);
      if (branch && branch.store_logo) return branch.store_logo;
    }
    const reports = this.getStoreReports();
    const match = reports.find(r => r.storeName === storeName && r.storeLogo);
    return match ? match.storeLogo : 'assets/images/lulu_logo.png';
  }

  getStoreSummaries() {
    const reports = this.getStoreReports();
    const map = new Map();

    // Ensure key Kerala Lulu Malls appear consistently first if present
    const preferredOrder = ['Lulu Trivandrum', 'Lulu Kottayam', 'Lulu Kochi', 'Lulu Kozhikode'];
    preferredOrder.forEach(name => {
      map.set(name, {
        storeName: name,
        city: name.replace('Lulu ', ''),
        storeLogo: 'assets/images/lulu_logo.png',
        managerName: '',
        totalStock: 0,
        totalSold: 0,
        totalBalance: 0,
        totalSales: 0,
        hasZeroProduct: false,
        reportCount: 0
      });
    });

    reports.forEach(r => {
      const key = (r.storeName || 'Other Lulu Store').trim();
      if (!map.has(key)) {
        map.set(key, {
          storeName: key,
          city: r.city || key.replace(/^Lulu\s+/i, ''),
          storeLogo: r.storeLogo || 'assets/images/lulu_logo.png',
          managerName: r.managerName || '',
          totalStock: 0,
          totalSold: 0,
          totalBalance: 0,
          totalSales: 0,
          hasZeroProduct: false,
          reportCount: 0
        });
      }
      const entry = map.get(key);
      entry.totalStock += Number(r.stockSupplied) || 0;
      entry.totalSold += Number(r.soldQty) || 0;
      entry.totalBalance += Number(r.balanceStock) || 0;
      entry.totalSales += Number(r.totalAmount) || 0;
      entry.reportCount += 1;
      if (r.city) entry.city = r.city;
      if (r.managerName) entry.managerName = r.managerName;
      if (r.storeLogo && r.storeLogo !== 'assets/images/lulu_logo.png') {
        entry.storeLogo = r.storeLogo;
      }
      if (entry.totalBalance === 0 && entry.totalStock > 0) {
        entry.hasZeroProduct = true;
      }
    });

    return Array.from(map.values()).filter(s => s.reportCount > 0);
  }

  getDashboardStats() {
    const reports = this.getStoreReports();
    const storeSummaries = this.getStoreSummaries();
    const totalReports = reports.length;
    const totalStock = reports.reduce((sum, r) => sum + (Number(r.stockSupplied) || 0), 0);
    const totalSold = reports.reduce((sum, r) => sum + (Number(r.soldQty) || 0), 0);
    const totalBalance = reports.reduce((sum, r) => sum + (Number(r.balanceStock) || 0), 0);
    const totalRevenue = reports.reduce((sum, r) => sum + (Number(r.totalAmount) || 0), 0);
    const lowStockCount = reports.filter(r => r.stockStatus === 'Low Stock' || r.stockStatus === 'Restock Needed' || (Number(r.balanceStock) || 0) <= 5).length;

    return {
      totalReports,
      totalStock,
      totalSold,
      totalBalance,
      totalRevenue,
      lowStockCount,
      storeSummaries
    };
  }

  getStoreDetailInsights(storeName) {
    const reports = this.getStoreReports().filter(r => r.storeName === storeName);
    const totalStock = reports.reduce((s, r) => s + (Number(r.stockSupplied) || 0), 0);
    const totalSold = reports.reduce((s, r) => s + (Number(r.soldQty) || 0), 0);
    const totalBalance = reports.reduce((s, r) => s + (Number(r.balanceStock) || 0), 0);
    const totalSales = reports.reduce((s, r) => s + (Number(r.totalAmount) || 0), 0);
    const totalPending = reports.reduce((s, r) => s + (Number(r.balanceAmount) || 0), 0);
    const sellPct = totalStock > 0 ? Math.min(100, Math.round((totalSold / totalStock) * 100)) : 0;

    const defaultProducts = {};

    let items = [];
    if (window.RaigonCompare) {
      const compSummary = window.RaigonCompare.buildComparison(storeName);
      if (compSummary.rows.length > 0) {
        items = compSummary.rows.map(r => ({
          code: r.code,
          name: r.name,
          sentQty: r.sentQty,
          soldQty: r.soldQty,
          rate: r.rate || 0
        }));
      }
    }

    if (items.length === 0 && defaultProducts[storeName]) {
      items = defaultProducts[storeName];
    }

    if (items.length === 0 && reports.length > 0) {
      items = reports.map(r => ({
        code: r.id,
        name: r.frameSize ? `${r.frameSize} ${r.frameType || 'Frame'}` : `${r.storeName} Frame Batch`,
        sentQty: Number(r.stockSupplied) || 0,
        soldQty: Number(r.soldQty) || 0,
        rate: 0
      }));
    }

    const enriched = items.map(it => {
      const sent = Number(it.sentQty) || 0;
      const sold = Number(it.soldQty) || 0;
      const bal = Math.max(0, sent - sold);
      const pct = sent > 0 ? Math.min(100, Math.round((sold / sent) * 100)) : 0;
      return { ...it, sentQty: sent, soldQty: sold, balance: bal, sellPct: pct };
    });

    const sortedHigh = enriched.slice().sort((a, b) => b.sellPct - a.sellPct || b.soldQty - a.soldQty);
    const highDemand = sortedHigh.slice(0, Math.min(3, sortedHigh.length));

    const sortedLow = enriched.slice().sort((a, b) => a.sellPct - b.sellPct || a.soldQty - b.soldQty);
    const highCodes = new Set(highDemand.map(h => h.code));
    const lowDemandPool = sortedLow.filter(l => !highCodes.has(l.code));
    const allLowDemand = lowDemandPool.length > 0 ? lowDemandPool : sortedLow;
    const lowDemand = allLowDemand.slice(0, Math.min(3, allLowDemand.length));

    return {
      storeName,
      city: reports[0]?.city || storeName.replace(/^Lulu\s+/i, ''),
      manager: reports[0]?.managerName || '—',
      totalStock,
      totalSold,
      totalBalance,
      totalSales,
      totalPending,
      sellPct,
      highDemand,
      lowDemand,
      allHighDemand: sortedHigh,
      allLowDemand
    };
  }

  // --- Short Date Badge Formatter ---
  formatShortDateBadge(isoOrStr) {
    if (!isoOrStr) return '';
    const str = String(isoOrStr).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      const [y, m, d] = str.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      return dt.toLocaleDateString('en-US', { day: '2-digit', month: 'short' });
    }
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString('en-US', { day: '2-digit', month: 'short' });
    }
    return str;
  }

  // --- Parse Month Key (YYYY-MM) from Invoice/Report Date ---
  parseMonthKey(dateStr, fallbackIso = null) {
    const raw = String(dateStr || '').trim();
    if (/^\d{4}-\d{2}/.test(raw)) return raw.slice(0, 7);
    const months = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
    const dmy = raw.match(/(\d{1,2})[-/\s]([A-Za-z]{3})[-/\s](\d{2,4})/);
    if (dmy) {
      const m = months[dmy[2].toLowerCase()] || 1;
      const y = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
      return `${y}-${String(m).padStart(2, '0')}`;
    }
    const slash = raw.match(/(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})/);
    if (slash) {
      const y = slash[3].length === 2 ? `20${slash[3]}` : slash[3];
      return `${y}-${String(parseInt(slash[1], 10)).padStart(2, '0')}`;
    }
    const fb = fallbackIso ? new Date(fallbackIso) : new Date();
    const dt = !isNaN(fb.getTime()) ? fb : new Date();
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
  }

  formatMonthLabel(monthKey) {
    const [y, m] = String(monthKey || '').split('-').map(Number);
    if (!y || !m) return monthKey || 'Current';
    return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  }

  getAllMonths() {
    const matrix = this.getLedgerMatrix();
    return (matrix.months || []).map(m => ({ key: m.key, label: m.label }));
  }

  // --- Fixed Products Catalog (Backed by Server + Live Invoice/Report Items) ---
  getFixedProducts() {
    const serverProds = (window.RaigonServer && Array.isArray(window.RaigonServer.state.fixedProducts))
      ? window.RaigonServer.state.fixedProducts
      : [];

    const byCode = new Map();
    serverProds.forEach((p, idx) => {
      const code = String(p.code || '').trim();
      if (!code) return;
      byCode.set(code, {
        id: p.id,
        code,
        label: p.label || `Product ${idx + 1}`,
        name: p.name || code,
        size: p.size || 'Standard',
        rate: Number(p.rate) || 0
      });
    });

    // Also include any products seen in attached invoices / sales reports on Server
    if (window.RaigonServer) {
      const invs = window.RaigonServer.state.invoices || [];
      const reps = window.RaigonServer.state.salesReports || [];
      invs.forEach(inv => {
        (inv.items || []).forEach(it => {
          const code = String(it.article_code || '').trim();
          if (!code) return;
          if (!byCode.has(code)) {
            byCode.set(code, {
              code,
              label: `Product ${byCode.size + 1}`,
              name: it.description || code,
              size: 'Standard',
              rate: Number(it.rate) || 0
            });
          } else if (!byCode.get(code).rate && it.rate) {
            byCode.get(code).rate = Number(it.rate) || 0;
          }
        });
      });
      reps.forEach(rep => {
        (rep.items || []).forEach(it => {
          const code = String(it.article_code || '').trim();
          if (!code || byCode.has(code)) return;
          byCode.set(code, {
            code,
            label: `Product ${byCode.size + 1}`,
            name: it.description || code,
            size: 'Standard',
            rate: 0
          });
        });
      });
    }

    return Array.from(byCode.values());
  }

  async addFixedProduct({ name, code, rate, size }) {
    const cleanCode = String(code || '').replace(/^#/, '').trim() || String(Date.now()).slice(-7);
    const cleanName = String(name || '').trim();
    const numRate = Math.max(0, Number(rate) || 0);
    const cleanSize = String(size || '').trim() || 'Standard';

    if (!cleanName) throw new Error('Product name is required.');
    const existing = this.getFixedProducts();
    if (existing.some(p => p.code.toLowerCase() === cleanCode.toLowerCase())) {
      throw new Error(`SKU #${cleanCode} already exists.`);
    }

    const row = {
      id: `prod_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      code: cleanCode,
      label: `Product ${existing.length + 1}`,
      name: cleanName,
      size: cleanSize,
      rate: numRate,
      created_at: new Date().toISOString()
    };

    if (window.RaigonServer) {
      await window.RaigonServer.upsertFixedProduct(row);
    }
    return row;
  }

  async addFixedProductsBulk(items = []) {
    const added = [];
    const skipped = [];
    for (const item of items) {
      try {
        const res = await this.addFixedProduct(item);
        added.push(res);
      } catch (_) {
        skipped.push(item.code || item.name);
      }
    }
    return { added, skipped };
  }

  async deleteFixedProduct(code) {
    if (!window.RaigonServer) return;
    const match = (window.RaigonServer.state.fixedProducts || []).find(p => p.code === code);
    if (match) {
      await window.RaigonServer.deleteFixedProduct(match.id);
    }
  }

  // --- Frame Materials Stock (Backed by Server frame_materials table) ---
  getFrameMaterials() {
    const raw = (window.RaigonServer && Array.isArray(window.RaigonServer.state.frameMaterials))
      ? window.RaigonServer.state.frameMaterials
      : [];

    return raw.map(m => {
      const stockIn = Number(m.stock_in ?? m.stockIn) || 0;
      const used = Number(m.used) || 0;
      const balance = Math.max(0, stockIn - used);
      const minAlert = Number(m.min_alert ?? m.minAlert) || 15;
      const status = balance === 0 ? 'Out of Stock' : (balance <= minAlert ? 'Low Stock' : 'In Stock');
      return {
        id: m.id,
        code: m.code || '',
        name: m.name || '',
        category: m.category || 'Frame Moulding',
        spec: m.spec || '',
        unit: m.unit || 'pcs',
        stockIn,
        used,
        balance,
        minAlert,
        lastRestockDate: m.last_restock_date || m.lastRestockDate || '',
        outOfStockDate: m.out_of_stock_date || m.outOfStockDate || '',
        status
      };
    });
  }

  async saveFrameMaterial(payload) {
    const stockIn = Math.max(0, Number(payload.stockIn) || 0);
    const used = Math.max(0, Number(payload.used) || 0);
    const balance = Math.max(0, stockIn - used);
    const todayIso = new Date().toISOString().slice(0, 10);
    const outDate = balance === 0 ? (payload.outOfStockDate || todayIso) : '';

    const row = {
      id: payload.id || `mat_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      code: String(payload.code || '').trim() || `MAT-${String(Date.now()).slice(-4)}`,
      name: String(payload.name || '').trim(),
      category: payload.category || 'Frame Moulding',
      spec: String(payload.spec || '').trim(),
      unit: String(payload.unit || 'pcs').trim() || 'pcs',
      stock_in: stockIn,
      used,
      min_alert: Math.max(0, Number(payload.minAlert) || 0),
      last_restock_date: payload.lastRestockDate || todayIso,
      out_of_stock_date: outDate,
      updated_at: new Date().toISOString()
    };

    if (window.RaigonServer) {
      await window.RaigonServer.upsertMaterial(row);
    }
    return row;
  }

  async restockFrameMaterial(id, addQty, restockDate) {
    const list = this.getFrameMaterials();
    const mat = list.find(m => m.id === id);
    if (!mat) return null;
    const qty = Math.max(1, Number(addQty) || 0);
    return this.saveFrameMaterial({
      ...mat,
      stockIn: mat.stockIn + qty,
      lastRestockDate: restockDate || new Date().toISOString().slice(0, 10),
      outOfStockDate: ''
    });
  }

  async deleteFrameMaterial(id) {
    if (window.RaigonServer) {
      await window.RaigonServer.deleteMaterial(id);
    }
  }

  // --- Monthly Stock Ledger Matrix (Built directly from Server Invoices, Sales Reports & Returns) ---
  getLedgerMatrix(selectedStore = '') {
    const products = this.getFixedProducts();
    const branches = window.RaigonServer ? window.RaigonServer.getBranchesForLulu() : [];
    const targetBranches = selectedStore
      ? branches.filter(b => window.RaigonServer.getStoreDisplayName(b) === selectedStore)
      : branches;
    const branchIds = new Set(targetBranches.map(b => b.id));

    const allInvoices = (window.RaigonServer?.state?.invoices || []).filter(inv => branchIds.has(inv.branch_id));
    const allReports = (window.RaigonServer?.state?.salesReports || []).filter(rep => branchIds.has(rep.branch_id));
    const allReturns = (window.RaigonServer?.state?.adjustments || []).filter(adj => branchIds.has(adj.branch_id));

    const monthMap = new Map();
    const ensureMonth = (monthKey) => {
      if (!monthMap.has(monthKey)) {
        monthMap.set(monthKey, {
          key: monthKey,
          label: this.formatMonthLabel(monthKey),
          invoices: [],
          reports: [],
          returns: [],
          dispatchBills: [],
          dispatchDates: [],
          salesBill: '',
          salesDate: '',
          returnBill: '',
          returnDate: ''
        });
      }
      return monthMap.get(monthKey);
    };

    allInvoices.forEach(inv => {
      const mKey = this.parseMonthKey(inv.invoice_date, inv.uploaded_at);
      const m = ensureMonth(mKey);
      m.invoices.push(inv);
      m.dispatchBills.push(inv.invoice_number || inv.file_name || 'Dispatch PDF');
      m.dispatchDates.push(inv.invoice_date || (inv.uploaded_at ? inv.uploaded_at.slice(0, 10) : ''));
    });

    allReports.forEach(rep => {
      const mKey = this.parseMonthKey(rep.date_range_end || rep.date_range_start, rep.uploaded_at);
      const m = ensureMonth(mKey);
      m.reports.push(rep);
      m.salesBill = rep.file_name || m.salesBill;
      m.salesDate = rep.date_range_end || rep.date_range_start || (rep.uploaded_at ? rep.uploaded_at.slice(0, 10) : m.salesDate);
    });

    allReturns.forEach(adj => {
      let mKey = '';
      let billName = '';
      let retDate = '';
      try {
        const meta = JSON.parse(adj.note || '{}');
        mKey = meta.monthKey || '';
        billName = meta.fileName || '';
        retDate = meta.date || '';
      } catch (_) {}
      if (!mKey) mKey = this.parseMonthKey('', adj.created_at);
      const m = ensureMonth(mKey);
      m.returns.push(adj);
      if (billName) m.returnBill = billName;
      if (retDate) m.returnDate = retDate;
    });

    if (monthMap.size === 0) {
      const nowKey = this.parseMonthKey('', new Date().toISOString());
      ensureMonth(nowKey);
    }

    const sortedKeys = Array.from(monthMap.keys()).sort();
    const months = sortedKeys.map(k => {
      const m = monthMap.get(k);
      const dispatchCount = Math.max(1, m.invoices.length);
      const productsCellMap = {};
      const totals = {
        dispatches: Array(dispatchCount).fill(0),
        totalDispatched: 0,
        sold: 0,
        returnDmg: 0,
        closingBal: 0,
        salesAmount: 0
      };

      products.forEach(p => {
        const dispatches = Array(dispatchCount).fill(0);
        m.invoices.forEach((inv, idx) => {
          (inv.items || []).forEach(it => {
            if (String(it.article_code || '').trim() === p.code) {
              dispatches[idx] += Number(it.quantity) || 0;
            }
          });
        });

        let sold = 0;
        let salesAmount = 0;
        m.reports.forEach(rep => {
          (rep.items || []).forEach(it => {
            if (String(it.article_code || '').trim() === p.code) {
              sold += Number(it.quantity) || 0;
              salesAmount += Number(it.sales_amount) || 0;
            }
          });
        });

        let returnDmg = 0;
        m.returns.forEach(adj => {
          if (String(adj.article_code || '').trim() === p.code) {
            returnDmg += Math.max(0, Number(adj.delta_qty) || 0);
          }
        });

        const totalDispatched = dispatches.reduce((s, v) => s + v, 0);
        const effectiveSold = totalDispatched > 0 ? Math.min(sold, totalDispatched) : sold;
        const closingBal = Math.max(0, totalDispatched - effectiveSold - returnDmg);
        const computedSalesAmt = salesAmount > 0 ? salesAmount : (p.rate > 0 ? effectiveSold * p.rate : 0);

        productsCellMap[p.code] = {
          opening: 0,
          dispatches,
          totalDispatched,
          sold: effectiveSold,
          returnDmg,
          closingBal,
          salesAmount: computedSalesAmt
        };

        dispatches.forEach((v, idx) => { totals.dispatches[idx] += v; });
        totals.totalDispatched += totalDispatched;
        totals.sold += effectiveSold;
        totals.returnDmg += returnDmg;
        totals.closingBal += closingBal;
        totals.salesAmount += computedSalesAmt;
      });

      return {
        key: m.key,
        label: m.label,
        dispatchCount,
        dispatchBills: m.dispatchBills,
        dispatchDates: m.dispatchDates,
        salesBill: m.salesBill,
        salesDate: m.salesDate,
        returnBill: m.returnBill,
        returnDate: m.returnDate,
        products: productsCellMap,
        totals
      };
    });

    return {
      products,
      months,
      monthKeys: sortedKeys
    };
  }

  // --- Auth State ---
  getAuth() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.AUTH)) || { isLoggedIn: true, user: 'Admin' };
    } catch (e) {
      return { isLoggedIn: true, user: 'Admin' };
    }
  }

  setAuth(isLoggedIn, user = 'Admin') {
    localStorage.setItem(STORAGE_KEYS.AUTH, JSON.stringify({ isLoggedIn, user }));
  }

  // --- Brand Logo ---
  getCustomLogo() {
    const saved = localStorage.getItem(STORAGE_KEYS.LOGO);
    if (!saved || saved.includes('img2.png') || saved.includes('raigon_logo.svg')) {
      return 'assets/images/raigon_brand_clean.png?v=1';
    }
    return saved;
  }
}

window.RaigonStorage = new StorageManager();
