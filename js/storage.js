/* ==========================================================================
   Raigon Arts Management System - Lulu Mall Store Reports Storage Layer
   ========================================================================== */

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

  // --- Store Reports CRUD (In-memory synced from Supabase, no localStorage data) ---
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

  syncStoreFromSupabase(storeName) {
    if (!window.RaigonSupabase || !window.RaigonCompare) return;
    const branch = window.RaigonSupabase.findBranchForStore(storeName);
    if (!branch) return;

    const invoices = window.RaigonSupabase.getInvoicesForStore(storeName);
    const salesReports = window.RaigonSupabase.getSalesReportsForStore(storeName);

    const summary = window.RaigonCompare.buildComparison(storeName);
    const stockSupplied = summary.totalSent;
    const soldQty = summary.totalSold;
    const balanceStock = Math.max(0, stockSupplied - soldQty);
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
    const noteText = `Synced from Supabase: ${invoices.length} invoice(s), ${salesReports.length} sales report(s).`;

    const branchManager = window.RaigonSupabase.getBranchManagerName(branch);
    const branchLogo = window.RaigonSupabase.getBranchStoreLogo(branch);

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

  syncAllStoresFromSupabase() {
    if (!window.RaigonSupabase || !window.RaigonSupabase.lastSyncAt) return;
    const branches = window.RaigonSupabase.getBranchesForLulu();
    const activeStoreNames = new Set(
      branches.map(b => window.RaigonSupabase.getStoreDisplayName(b))
    );

    // Remove local store rows that were deleted from Supabase
    const currentReports = this.getStoreReports();
    const filtered = currentReports.filter(r => activeStoreNames.has(r.storeName));
    if (filtered.length !== currentReports.length) {
      this.memoryReports = filtered;
    }

    // Sync every active Supabase branch into local store reports
    activeStoreNames.forEach(storeName => {
      this.syncStoreFromSupabase(storeName);
    });
  }

  // --- Store Summaries & Dashboard Analytics ---
  getStoreLogo(storeName) {
    if (window.RaigonSupabase) {
      const branch = window.RaigonSupabase.findBranchForStore(storeName);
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
        totalStock: 0,
        totalSold: 0,
        totalBalance: 0,
        totalSales: 0,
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
          totalStock: 0,
          totalSold: 0,
          totalBalance: 0,
          totalSales: 0,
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
      if (r.storeLogo && r.storeLogo !== 'assets/images/lulu_logo.png') {
        entry.storeLogo = r.storeLogo;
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
      const compState = window.RaigonCompare.getStoreState(storeName);
      const compSummary = window.RaigonCompare.buildComparison(storeName);
      if (compSummary.rows.length > 0 || (compState && (compState.pdfItems.length > 0 || compState.excelItems.length > 0))) {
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
    const highDemand = sortedHigh.slice(0, Math.min(2, sortedHigh.length));

    const sortedLow = enriched.slice().sort((a, b) => a.sellPct - b.sellPct || a.soldQty - b.soldQty);
    const highCodes = new Set(highDemand.map(h => h.code));
    const lowDemandPool = sortedLow.filter(l => !highCodes.has(l.code));
    const lowDemand = (lowDemandPool.length > 0 ? lowDemandPool : sortedLow).slice(0, 2);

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
      lowDemand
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
