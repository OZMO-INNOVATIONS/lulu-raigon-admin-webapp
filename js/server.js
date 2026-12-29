/* ==========================================================================
   Raigon Arts Management System - Server Sync Layer (Shared with Raigon-stocks)
   ========================================================================== */

const SERVER_URL = 'https://gijfnqtxvtvjuddisosu.supabase.co';
const SERVER_ANON_KEY = 'sb_publishable_FgCB558lHgvy5fKBwljzxA_bmOjB8MO';
const SERVER_CACHE_KEY = 'raigon_lulu_server_cache_v1';

class RaigonServerClient {
  constructor() {
    this.url = SERVER_URL;
    this.key = SERVER_ANON_KEY;
    this.state = this.loadCache();
    this.syncing = false;
    this.lastSyncAt = null;
    this.lastError = null;
    this.listeners = [];
  }

  onChange(fn) {
    if (typeof fn === 'function') this.listeners.push(fn);
  }

  notify() {
    this.listeners.forEach(fn => {
      try { fn(this.state); } catch (e) { console.warn('Server listener error:', e); }
    });
  }

  loadCache() {
    try {
      localStorage.removeItem(SERVER_CACHE_KEY);
    } catch (e) {
      // ignore
    }
    return {
      shops: [],
      branches: [],
      invoices: [],
      salesReports: [],
      adjustments: [],
      frameMaterials: [],
      fixedProducts: []
    };
  }

  saveCache() {
    // Live Server-only mode: do not persist data snapshots to localStorage
  }

  async request(path, options = {}) {
    const headers = {
      apikey: this.key,
      Authorization: `Bearer ${this.key}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };
    const res = await fetch(`${this.url}/rest/v1/${path}`, {
      ...options,
      headers
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Server ${res.status}: ${errText}`);
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  async loadAll() {
    this.syncing = true;
    this.lastError = null;
    try {
      const [shops, branches, invoices, salesReports, adjustments, frameMaterials, fixedProducts] = await Promise.all([
        this.request('shops?select=*&order=created_at.asc'),
        this.request('branches?select=*&order=created_at.asc'),
        this.request('invoices?select=*&order=uploaded_at.desc'),
        this.request('sales_reports?select=*&order=uploaded_at.desc'),
        this.request('adjustments?select=*&order=created_at.desc'),
        this.request('frame_materials?select=*&order=created_at.asc').catch(() => []),
        this.request('fixed_products?select=*&order=created_at.asc').catch(() => [])
      ]);

      this.state = {
        shops: shops || [],
        branches: branches || [],
        invoices: invoices || [],
        salesReports: salesReports || [],
        adjustments: adjustments || [],
        frameMaterials: frameMaterials || [],
        fixedProducts: fixedProducts || []
      };

      this.saveCache();
      this.lastSyncAt = new Date();
      this.notify();
      return this.state;
    } catch (err) {
      this.lastError = err.message || String(err);
      console.warn('Server loadAll failed, using local cache:', err);
      return this.state;
    } finally {
      this.syncing = false;
    }
  }

  getLuluShop() {
    return (
      this.state.shops.find(s => (s.name || '').trim().toLowerCase() === 'lulu') ||
      this.state.shops.find(s => (s.name || '').trim().toLowerCase().includes('lulu')) ||
      null
    );
  }

  async ensureLuluShopAndBranches() {
    let shop = this.getLuluShop();
    if (!shop) {
      shop = {
        id: `shop_${Date.now()}000`,
        name: 'Lulu',
        created_at: new Date().toISOString()
      };
      await this.upsert('shops', shop);
      this.state.shops.push(shop);
    }

    const defaultStores = [
      { name: 'Lulu Trivandrum', keywords: ['trivandrum', 'thiruvananthapuram', 'akkulam', 'tvm'] },
      { name: 'Lulu Kochi', keywords: ['kochi', 'edappally', 'ernakulam', 'cok'] },
      { name: 'Lulu Kottayam', keywords: ['kottayam', 'kanjikuzhy', 'ktm'] },
      { name: 'Lulu Kozhikode', keywords: ['kozhikode', 'calicut', 'mankavu', 'ccj'] }
    ];

    for (const def of defaultStores) {
      const exists = this.findBranchForStore(def.name, shop.id);
      if (!exists) {
        const newBranch = {
          id: `branch_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          shop_id: shop.id,
          name: def.name,
          site_codes: [],
          address_keywords: def.keywords,
          low_stock_threshold: 5,
          created_at: new Date().toISOString()
        };
        try {
          await this.upsert('branches', newBranch);
          this.state.branches.push(newBranch);
        } catch (e) {
          console.warn('Could not seed branch:', def.name, e);
        }
      }
    }
    return shop;
  }

  normalizeStoreName(name) {
    return (name || '').trim().toLowerCase().replace(/^lulu\s+/i, '').replace(/[^a-z0-9]/g, '');
  }

  findBranchForStore(storeName, shopId = null) {
    const shop = shopId ? { id: shopId } : this.getLuluShop();
    if (!shop) return null;
    const branches = this.state.branches.filter(b => b.shop_id === shop.id);
    const targetExact = (storeName || '').trim().toLowerCase();
    const targetShort = this.normalizeStoreName(storeName);

    return (
      branches.find(b => (b.name || '').trim().toLowerCase() === targetExact) ||
      branches.find(b => this.normalizeStoreName(b.name) === targetShort) ||
      null
    );
  }

  getStoreDisplayName(branch) {
    if (!branch) return 'Lulu Store';
    const raw = (branch.name || '').trim();
    if (/^lulu\s+/i.test(raw)) return raw;
    return `Lulu ${raw}`;
  }

  getBranchesForLulu() {
    const shop = this.getLuluShop();
    if (!shop) return [];
    return this.state.branches.filter(b => b.shop_id === shop.id);
  }

  getInvoicesForStore(storeName) {
    const branch = this.findBranchForStore(storeName);
    if (!branch) return [];
    return this.state.invoices.filter(inv => inv.branch_id === branch.id);
  }

  getSalesReportsForStore(storeName) {
    const branch = this.findBranchForStore(storeName);
    if (!branch) return [];
    return this.state.salesReports.filter(rep => rep.branch_id === branch.id);
  }

  getBranchStoreLogo(branch) {
    if (branch && typeof branch.store_logo === 'string' && branch.store_logo.trim()) {
      return branch.store_logo.trim();
    }
    return 'assets/images/lulu_logo.png';
  }

  getBranchManagerName(branch) {
    if (!branch) return '';
    if (typeof branch.store_manager === 'string' && branch.store_manager.trim()) {
      return branch.store_manager.trim();
    }
    if (Array.isArray(branch.address_keywords)) {
      const tag = branch.address_keywords.find(kw => typeof kw === 'string' && kw.startsWith('mgr:'));
      if (tag) return tag.slice(4).trim();
    }
    return '';
  }

  matchBranchByConsignee(consigneeText) {
    const text = (consigneeText || '').toLowerCase();
    if (!text) return null;
    const branches = this.getBranchesForLulu();
    for (const b of branches) {
      const keywords = Array.isArray(b.address_keywords)
        ? b.address_keywords.filter(kw => typeof kw === 'string' && !kw.startsWith('mgr:'))
        : [];
      if (keywords.some(kw => kw && text.includes(kw.toLowerCase()))) {
        return b;
      }
      const shortName = this.normalizeStoreName(b.name);
      if (shortName && text.includes(shortName)) {
        return b;
      }
    }
    return null;
  }

  findBranchBySiteCode(siteCode) {
    const norm = (siteCode || '').trim().toLowerCase();
    if (!norm) return null;
    const branches = this.getBranchesForLulu();
    return (
      branches.find(b =>
        Array.isArray(b.site_codes) &&
        b.site_codes.some(c => String(c).trim().toLowerCase() === norm)
      ) || null
    );
  }

  isDuplicateInvoice(invoiceNumber) {
    const shop = this.getLuluShop();
    const norm = (invoiceNumber || '').trim().toLowerCase();
    if (!shop || !norm) return false;
    return this.state.invoices.some(
      inv => inv.shop_id === shop.id && (inv.invoice_number || '').trim().toLowerCase() === norm
    );
  }

  isDuplicateReport(branchId, fileHash) {
    if (!branchId || !fileHash) return false;
    return this.state.salesReports.some(
      rep => rep.branch_id === branchId && rep.file_hash === fileHash
    );
  }

  async upsert(table, row) {
    return this.request(`${table}?on_conflict=id`, {
      method: 'POST',
      headers: {
        Prefer: 'resolution=merge-duplicates,return=representation'
      },
      body: JSON.stringify(row)
    });
  }

  async deleteRow(table, id) {
    return this.request(`${table}?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
  }

  async addBranch(storeName, siteCodes = [], addressKeywords = [], managerName = '', storeLogo = '') {
    const shop = await this.ensureLuluShopAndBranches();
    const existing = this.findBranchForStore(storeName, shop.id);
    const cleanMgr = (managerName || '').trim();
    const cleanLogo = (storeLogo && !storeLogo.includes('lulu_logo.png')) ? storeLogo : '';
    if (existing) {
      let changed = false;
      if (cleanMgr && this.getBranchManagerName(existing) !== cleanMgr) {
        existing.store_manager = cleanMgr;
        changed = true;
      }
      if (cleanLogo && existing.store_logo !== cleanLogo) {
        existing.store_logo = cleanLogo;
        changed = true;
      }
      if (changed) {
        this.saveCache();
        await this.upsert('branches', existing);
        this.notify();
      }
      return existing;
    }

    const short = this.normalizeStoreName(storeName);
    const keywords = addressKeywords.length ? [...addressKeywords] : (short ? [short] : []);

    const branch = {
      id: `branch_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      shop_id: shop.id,
      name: storeName.trim(),
      site_codes: siteCodes,
      address_keywords: keywords,
      store_manager: cleanMgr || null,
      store_logo: cleanLogo || null,
      low_stock_threshold: 5,
      created_at: new Date().toISOString()
    };
    this.state.branches.push(branch);
    this.saveCache();
    await this.upsert('branches', branch);
    this.notify();
    return branch;
  }

  async linkSiteCodeToBranch(branchId, siteCode) {
    const branch = this.state.branches.find(b => b.id === branchId);
    if (!branch || !siteCode) return;
    const codes = Array.isArray(branch.site_codes) ? [...branch.site_codes] : [];
    if (!codes.some(c => String(c).trim().toLowerCase() === siteCode.trim().toLowerCase())) {
      codes.push(siteCode.trim());
      branch.site_codes = codes;
      this.saveCache();
      await this.upsert('branches', branch);
      this.notify();
    }
  }

  async addInvoice(invoice) {
    this.state.invoices.unshift(invoice);
    this.saveCache();
    await this.upsert('invoices', invoice);
    this.notify();
    return invoice;
  }

  async deleteInvoice(invoiceId) {
    this.state.invoices = this.state.invoices.filter(i => i.id !== invoiceId);
    this.saveCache();
    await this.deleteRow('invoices', invoiceId);
    this.notify();
  }

  async addSalesReport(report) {
    this.state.salesReports.unshift(report);
    this.saveCache();
    await this.upsert('sales_reports', report);
    this.notify();
    return report;
  }

  async deleteSalesReport(reportId) {
    this.state.salesReports = this.state.salesReports.filter(r => r.id !== reportId);
    this.saveCache();
    await this.deleteRow('sales_reports', reportId);
    this.notify();
  }

  async clearBranchFiles(storeName) {
    const branch = this.findBranchForStore(storeName);
    if (!branch) return;
    const invIds = this.state.invoices.filter(i => i.branch_id === branch.id).map(i => i.id);
    const repIds = this.state.salesReports.filter(r => r.branch_id === branch.id).map(r => r.id);

    this.state.invoices = this.state.invoices.filter(i => i.branch_id !== branch.id);
    this.state.salesReports = this.state.salesReports.filter(r => r.branch_id !== branch.id);
    this.saveCache();

    await Promise.all([
      ...invIds.map(id => this.deleteRow('invoices', id).catch(() => {})),
      ...repIds.map(id => this.deleteRow('sales_reports', id).catch(() => {}))
    ]);
    this.notify();
  }

  async deleteBranchByStore(storeName) {
    const branch = this.findBranchForStore(storeName);
    if (!branch) return;

    const invIds = this.state.invoices.filter(i => i.branch_id === branch.id).map(i => i.id);
    const repIds = this.state.salesReports.filter(r => r.branch_id === branch.id).map(r => r.id);
    const adjIds = this.state.adjustments.filter(a => a.branch_id === branch.id).map(a => a.id);

    this.state.invoices = this.state.invoices.filter(i => i.branch_id !== branch.id);
    this.state.salesReports = this.state.salesReports.filter(r => r.branch_id !== branch.id);
    this.state.adjustments = this.state.adjustments.filter(a => a.branch_id !== branch.id);
    this.state.branches = this.state.branches.filter(b => b.id !== branch.id);
    this.saveCache();

    await Promise.all([
      ...invIds.map(id => this.deleteRow('invoices', id).catch(() => {})),
      ...repIds.map(id => this.deleteRow('sales_reports', id).catch(() => {})),
      ...adjIds.map(id => this.deleteRow('adjustments', id).catch(() => {}))
    ]);
    await this.deleteRow('branches', branch.id).catch(() => {});
    this.notify();
  }

  getReturnsForStore(storeName) {
    const branch = this.findBranchForStore(storeName);
    if (!branch) return [];
    return this.state.adjustments.filter(a => a.branch_id === branch.id);
  }

  async addReturnAdjustment(adj) {
    this.state.adjustments.unshift(adj);
    this.saveCache();
    await this.upsert('adjustments', adj);
    this.notify();
    return adj;
  }

  async deleteAdjustment(adjId) {
    this.state.adjustments = this.state.adjustments.filter(a => a.id !== adjId);
    this.saveCache();
    await this.deleteRow('adjustments', adjId);
    this.notify();
  }

  async clearReturnsForStore(storeName) {
    const branch = this.findBranchForStore(storeName);
    if (!branch) return;
    const ids = this.state.adjustments.filter(a => a.branch_id === branch.id).map(a => a.id);
    this.state.adjustments = this.state.adjustments.filter(a => a.branch_id !== branch.id);
    this.saveCache();
    await Promise.all(ids.map(id => this.deleteRow('adjustments', id).catch(() => {})));
    this.notify();
  }

  async upsertMaterial(row) {
    const idx = this.state.frameMaterials.findIndex(m => m.id === row.id);
    if (idx >= 0) {
      this.state.frameMaterials[idx] = row;
    } else {
      this.state.frameMaterials.unshift(row);
    }
    this.saveCache();
    await this.upsert('frame_materials', row);
    this.notify();
    return row;
  }

  async deleteMaterial(id) {
    this.state.frameMaterials = this.state.frameMaterials.filter(m => m.id !== id);
    this.saveCache();
    await this.deleteRow('frame_materials', id);
    this.notify();
  }

  async upsertFixedProduct(row) {
    const idx = this.state.fixedProducts.findIndex(p => p.id === row.id || p.code === row.code);
    if (idx >= 0) {
      this.state.fixedProducts[idx] = row;
    } else {
      this.state.fixedProducts.push(row);
    }
    this.saveCache();
    await this.upsert('fixed_products', row);
    this.notify();
    return row;
  }

  async deleteFixedProduct(id) {
    this.state.fixedProducts = this.state.fixedProducts.filter(p => p.id !== id);
    this.saveCache();
    await this.deleteRow('fixed_products', id);
    this.notify();
  }

  async deleteMonthData(storeName, monthKey) {
    if (!monthKey || !window.RaigonStorage) return { invoices: 0, reports: 0, returns: 0 };
    const branches = this.getBranchesForLulu();
    const targetBranchIds = storeName
      ? new Set(branches.filter(b => this.getStoreDisplayName(b) === storeName).map(b => b.id))
      : new Set(branches.map(b => b.id));

    const matchMonth = (invOrRep, isInvoice) => {
      if (!targetBranchIds.has(invOrRep.branch_id)) return false;
      const dateStr = isInvoice
        ? invOrRep.invoice_date
        : (invOrRep.date_range_end || invOrRep.date_range_start);
      return window.RaigonStorage.parseMonthKey(dateStr, invOrRep.uploaded_at) === monthKey;
    };

    const invIds = this.state.invoices.filter(i => matchMonth(i, true)).map(i => i.id);
    const repIds = this.state.salesReports.filter(r => matchMonth(r, false)).map(r => r.id);
    const adjIds = this.state.adjustments.filter(a => {
      if (!targetBranchIds.has(a.branch_id)) return false;
      let mKey = '';
      try { mKey = JSON.parse(a.note || '{}').monthKey || ''; } catch (_) {}
      if (!mKey) mKey = window.RaigonStorage.parseMonthKey('', a.created_at);
      return mKey === monthKey;
    }).map(a => a.id);

    const invSet = new Set(invIds);
    const repSet = new Set(repIds);
    const adjSet = new Set(adjIds);

    this.state.invoices = this.state.invoices.filter(i => !invSet.has(i.id));
    this.state.salesReports = this.state.salesReports.filter(r => !repSet.has(r.id));
    this.state.adjustments = this.state.adjustments.filter(a => !adjSet.has(a.id));
    this.saveCache();

    await Promise.all([
      ...invIds.map(id => this.deleteRow('invoices', id).catch(() => {})),
      ...repIds.map(id => this.deleteRow('sales_reports', id).catch(() => {})),
      ...adjIds.map(id => this.deleteRow('adjustments', id).catch(() => {}))
    ]);

    this.notify();
    return { invoices: invIds.length, reports: repIds.length, returns: adjIds.length };
  }
}

window.RaigonServer = new RaigonServerClient();
