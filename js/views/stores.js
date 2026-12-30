/* ==========================================================================
   Raigon Arts Management System - Compact Add New Store Modal Controller
   ========================================================================== */

const STORE_CITY_PRESETS = {
  'Lulu Trivandrum': { city: 'Trivandrum', code: 'LULU-TVM-01' },
  'Lulu Kottayam': { city: 'Kottayam', code: 'LULU-KTM-01' },
  'Lulu Kochi': { city: 'Kochi', code: 'LULU-COK-01' },
  'Lulu Kozhikode': { city: 'Kozhikode', code: 'LULU-CCJ-01' },
  'Lulu Thrissur': { city: 'Thrissur', code: 'LULU-TCR-01' },
  'Lulu Palakkad': { city: 'Palakkad', code: 'LULU-PLK-01' }
};

class StoresView {
  constructor() {
    this.selectedStoreLogo = 'assets/images/lulu_logo.png';
  }

  openStoreModal() {
    const form = document.getElementById('storeForm');
    if (form) form.reset();

    document.getElementById('formStoreName').value = '';
    document.getElementById('formStoreCity').value = '';
    const mgrInput = document.getElementById('formManagerName');
    if (mgrInput) mgrInput.value = '';
    this.resetStoreLogo();

    this.bindFormEvents();
    window.RaigonModal.open('storeModal');

    setTimeout(() => {
      const nameInput = document.getElementById('formStoreName');
      if (nameInput) nameInput.focus();
    }, 80);
  }

  handleStoreLogoUpload(files) {
    if (!files || !files.length) return;
    const file = files[0];
    const reader = new FileReader();
    reader.onload = async (e) => {
      const compressed = window.RaigonStorage
        ? await window.RaigonStorage.compressImageDataUrl(e.target.result, 320, 0.85)
        : e.target.result;
      this.selectedStoreLogo = compressed;

      const preview = document.getElementById('storeLogoPreview');
      const label = document.getElementById('storeLogoLabel');
      const resetBtn = document.getElementById('resetStoreLogoBtn');
      if (preview) preview.src = compressed;
      if (label) label.textContent = file.name;
      if (resetBtn) resetBtn.style.display = 'inline-flex';
    };
    reader.readAsDataURL(file);
  }

  resetStoreLogo() {
    this.selectedStoreLogo = 'assets/images/lulu_logo.png';
    const preview = document.getElementById('storeLogoPreview');
    const label = document.getElementById('storeLogoLabel');
    const resetBtn = document.getElementById('resetStoreLogoBtn');
    if (preview) preview.src = 'assets/images/lulu_logo.png';
    if (label) label.textContent = 'Default LuLu Logo';
    if (resetBtn) resetBtn.style.display = 'none';
  }

  bindFormEvents() {
    const storeInput = document.getElementById('formStoreName');
    const cityInput = document.getElementById('formStoreCity');

    if (storeInput) {
      storeInput.oninput = () => {
        const val = storeInput.value.trim();
        const preset = STORE_CITY_PRESETS[val];
        if (preset && cityInput && !cityInput.value) {
          cityInput.value = preset.city;
        }
      };
    }
  }

  saveStoreForm(e) {
    if (e) e.preventDefault();

    const storeName = document.getElementById('formStoreName').value.trim();
    if (!storeName) {
      window.RaigonToast.show('Store Name is required.', 'error');
      return;
    }

    const city = document.getElementById('formStoreCity').value.trim() || storeName.replace(/^Lulu\s+/i, '');
    const managerName = document.getElementById('formManagerName')?.value.trim() || '';

    const reportData = {
      id: null,
      storeName,
      storeCode: '',
      storeLogo: this.selectedStoreLogo || 'assets/images/lulu_logo.png',
      managerName,
      phone: '',
      address: '',
      city,
      stockSupplied: 0,
      soldQty: 0,
      balanceStock: 0,
      reportDate: new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }),
      totalAmount: 0,
      advancePaid: 0,
      balanceAmount: 0,
      paymentStatus: 'Paid',
      stockStatus: 'In Stock'
    };

    const saved = window.RaigonStorage.saveStoreReport(reportData);
    if (window.RaigonServer) {
      window.RaigonServer
        .addBranch(storeName, [], [], managerName, this.selectedStoreLogo)
        .catch(err => console.warn('Server addBranch:', err));
    }
    window.RaigonToast.show(`${saved.storeName} card added (${saved.id})!`, 'success');
    window.RaigonModal.close('storeModal');

    if (window.RaigonDashboardView) window.RaigonDashboardView.render();
  }

  confirmDelete(id, storeName) {
    window.RaigonModal.confirm({
      title: 'Delete Store Entry',
      message: `Are you sure you want to delete "${storeName}" (${id})?`,
      confirmText: 'Delete',
      confirmClass: 'btn-danger',
      onConfirm: async () => {
        window.RaigonStorage.deleteStoreReport(id);
        const remaining = window.RaigonStorage.getStoreReports().some(r => r.storeName === storeName);
        if (!remaining && window.RaigonServer) {
          await window.RaigonServer.deleteBranchByStore(storeName).catch(err => console.warn('Server deleteBranch:', err));
        }
        window.RaigonToast.show(`${storeName} (${id}) deleted.`, 'warning');
        if (window.RaigonDashboardView) {
          if (!remaining && window.RaigonDashboardView.selectedStore === storeName) {
            window.RaigonDashboardView.selectedStore = '';
          }
          window.RaigonDashboardView.render();
        }
      }
    });
  }

  confirmDeleteStore(storeName) {
    window.RaigonModal.confirm({
      title: 'Delete Store',
      message: `Are you sure you want to delete "${storeName}" and all its reports?`,
      confirmText: 'Delete Store',
      confirmClass: 'btn-danger',
      onConfirm: async () => {
        window.RaigonStorage.deleteStoreByName(storeName);
        if (window.RaigonServer) {
          await window.RaigonServer.deleteBranchByStore(storeName).catch(err => console.warn('Server deleteBranchByStore:', err));
        }
        window.RaigonToast.show(`Store "${storeName}" deleted.`, 'warning');
        if (window.RaigonDashboardView) {
          if (window.RaigonDashboardView.selectedStore === storeName) {
            window.RaigonDashboardView.selectedStore = '';
          }
          window.RaigonDashboardView.render();
        }
      }
    });
  }

  // --- Route Dashboard Upload / Update Month Bill to Server-backed Report Compare ---
  openUploadModal(storeName = '', monthKey = '') {
    if (window.RaigonCompare) {
      if (storeName) window.RaigonCompare.selectedStore = storeName;
      if (typeof window.RaigonCompare.setMonthFilter === 'function') {
        window.RaigonCompare.setMonthFilter(monthKey || 'all', false);
      }
    }
    if (window.RaigonApp) {
      window.RaigonApp.navigateTo('compare');
    }
  }

  openLedgerModal(storeName = '', monthKey = '') {
    this.openUploadModal(storeName, monthKey);
  }

  // --- Fixed Products Modal (All Lulu Stores) ---
  openProductsModal() {
    this.stagedImportProducts = [];
    this.switchProductsModalTab('manual');
    const form = document.getElementById('addProductForm');
    if (form) form.reset();
    const preview = document.getElementById('prodImportPreview');
    if (preview) preview.innerHTML = '';
    const statusEl = document.getElementById('prodImportFileStatus');
    if (statusEl) statusEl.textContent = 'Drag & drop or click to extract Name, SKU Code, Rate & Size automatically';
    this.renderProductsModalList();
    window.RaigonModal.open('productsModal');
    setTimeout(() => document.getElementById('newProdName')?.focus(), 80);
  }

  switchProductsModalTab(mode = 'manual') {
    const manualSec = document.getElementById('prodManualSection');
    const importSec = document.getElementById('prodImportSection');
    const manualBtn = document.getElementById('prodTabManualBtn');
    const importBtn = document.getElementById('prodTabImportBtn');
    const isImport = mode === 'import';

    if (manualSec) manualSec.style.display = isImport ? 'none' : 'block';
    if (importSec) importSec.style.display = isImport ? 'block' : 'none';
    if (manualBtn) manualBtn.classList.toggle('active', !isImport);
    if (importBtn) importBtn.classList.toggle('active', isImport);
  }

  inferSizeFromName(name) {
    const m = String(name || '').match(/(\d{1,2}\s*[×x*]\s*\d{1,2})/i);
    if (!m) return 'Standard';
    return `${m[1].replace(/[*xX]/g, '×').replace(/\s+/g, ' ').trim()} inch`;
  }

  async parseCatalogPdfProducts(file) {
    if (!window.RaigonFileParser) return [];
    try {
      const lines = await window.RaigonFileParser.extractPdfLines(file);
      const items = [];
      const seen = new Set();
      const skipHeader = /^(sl|no\.|description|hsn|sac|quantity|rate|per|amount|terms|total|raigon|lulu|date|page|invoice|gst|cgst|sgst)/i;

      lines.forEach(line => {
        if (skipHeader.test(line)) return;
        const tallyMatch = line.match(/^(?:\d+\s+)?(\d{5,9})[-\s]+(.+?)\s+\d{6,8}\s+\d+(?:\.\d+)?\s*(?:nos|pcs|units|no)?\s+([\d,]+(?:\.\d+)?)/i);
        if (tallyMatch) {
          const code = tallyMatch[1].trim();
          const name = tallyMatch[2].trim();
          const rate = Math.round(parseFloat(tallyMatch[3].replace(/,/g, '')) || 0);
          if (name && !seen.has(code)) {
            seen.add(code);
            items.push({ code, name, rate, size: this.inferSizeFromName(name) });
            return;
          }
        }
        const codeNameMatch = line.match(/^(?:\d+[.)]?\s+)?#?(\d{5,9})[-\s]+([A-Za-z].+?)(?:\s+₹?([\d,]+(?:\.\d{1,2})?))?(?:\s+(?:nos|pcs|units))?$/i);
        if (codeNameMatch) {
          const code = codeNameMatch[1].trim();
          const name = codeNameMatch[2].replace(/\s+\d{6,8}$/, '').trim();
          const rate = Math.round(parseFloat((codeNameMatch[3] || '0').replace(/,/g, '')) || 0);
          if (name.length >= 3 && !seen.has(code)) {
            seen.add(code);
            items.push({ code, name, rate, size: this.inferSizeFromName(name) });
          }
        }
      });
      return items;
    } catch (err) {
      console.warn('Catalog PDF parse error:', err);
      return [];
    }
  }

  extractCatalogSpreadsheetProducts(rows) {
    if (!Array.isArray(rows) || rows.length === 0) return [];
    const items = [];
    const seen = new Set();
    const findVal = (row, patterns) => (window.RaigonFileParser ? window.RaigonFileParser.findField(row, patterns) : '');

    rows.forEach((row, idx) => {
      const code = String(findVal(row, ['sku', 'article', 'material', 'code', 'item code', 'id']) || '').replace(/^#/, '').trim();
      const name = String(findVal(row, ['product', 'description', 'goods', 'item', 'frame', 'name']) || '').trim();
      const rateRaw = findVal(row, ['rate', 'price', 'mrp', 'unit price', 'unit rate']);
      const sizeRaw = String(findVal(row, ['size', 'dimension']) || '').trim();

      const rate = Math.max(0, Math.round(parseFloat(String(rateRaw).replace(/[^\d.]/g, '')) || 0));
      if (!name || /^(total|grand total|subtotal)$/i.test(name)) return;

      const finalCode = code || `RG-${String(idx + 1).padStart(3, '0')}`;
      if (seen.has(finalCode.toLowerCase())) return;
      seen.add(finalCode.toLowerCase());

      items.push({ code: finalCode, name, rate, size: sizeRaw || this.inferSizeFromName(name) });
    });
    return items;
  }

  async parseCatalogSpreadsheetProducts(file) {
    if (!window.RaigonFileParser) return [];
    try {
      const rows = await window.RaigonFileParser.extractSpreadsheetRows(file, false);
      return this.extractCatalogSpreadsheetProducts(rows);
    } catch (err) {
      console.error('Catalog Excel parse error:', err);
      return [];
    }
  }

  async handleProductsFileUpload(files) {
    if (!files || !files.length) return;
    const file = files[0];
    const lower = file.name.toLowerCase();
    const isPdf = lower.endsWith('.pdf');
    const isSheet = lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv');

    if (!isPdf && !isSheet) {
      window.RaigonToast.show('Upload a valid PDF or Excel (.pdf, .xlsx, .xls, .csv) product list.', 'error');
      return;
    }

    const parsed = isPdf
      ? await this.parseCatalogPdfProducts(file)
      : await this.parseCatalogSpreadsheetProducts(file);

    const statusEl = document.getElementById('prodImportFileStatus');
    if (statusEl) {
      statusEl.textContent = parsed.length > 0
        ? `${file.name} • Detected ${parsed.length} item(s)`
        : `${file.name} • No SKU/Product rows found`;
    }

    this.stagedImportProducts = parsed;
    this.renderProductsImportPreview();
    window.RaigonToast.show(
      parsed.length > 0 ? `Extracted ${parsed.length} product(s) from ${file.name}!` : `No product rows detected in ${file.name}.`,
      parsed.length > 0 ? 'success' : 'warning'
    );
  }

  renderProductsImportPreview() {
    const previewEl = document.getElementById('prodImportPreview');
    if (!previewEl) return;
    const staged = this.stagedImportProducts || [];
    if (staged.length === 0) {
      previewEl.innerHTML = '';
      return;
    }

    const existingCodes = new Set(window.RaigonStorage.getFixedProducts().map(p => String(p.code || '').toLowerCase()));
    const newCount = staged.filter(item => !existingCodes.has(String(item.code || '').toLowerCase())).length;

    previewEl.innerHTML = `
      <div class="prod-import-preview-head">
        <span>Extracted Items (${staged.length}) • <strong>${newCount} New</strong></span>
        <button type="button" class="btn btn-primary btn-sm"
          onclick="window.RaigonStoresView.confirmImportProductsToAllStores()">
          <i class="fa-solid fa-plus"></i> Add Selected to All Stores
        </button>
      </div>
      <div class="prod-import-preview-list">
        ${staged.map((item, idx) => {
          const exists = existingCodes.has(String(item.code || '').toLowerCase());
          return `
            <label class="prod-import-row ${exists ? 'is-existing' : ''}">
              <input type="checkbox" class="prod-import-check" data-import-index="${idx}" ${exists ? '' : 'checked'}>
              <div class="fixed-prod-info" style="flex: 1; min-width: 0;">
                <div class="fixed-prod-title">${item.name}</div>
                <div class="fixed-prod-meta">#${item.code} • ₹${Number(item.rate || 0).toLocaleString('en-IN')} • ${item.size}</div>
              </div>
              <span class="prod-import-tag ${exists ? 'exists' : 'is-new'}">${exists ? 'Already Added' : 'New'}</span>
            </label>
          `;
        }).join('')}
      </div>
    `;
  }

  async confirmImportProductsToAllStores() {
    const staged = this.stagedImportProducts || [];
    const selected = [];
    document.querySelectorAll('#prodImportPreview .prod-import-check:checked').forEach(chk => {
      const idx = parseInt(chk.dataset.importIndex, 10);
      if (staged[idx]) selected.push(staged[idx]);
    });

    if (selected.length === 0) {
      window.RaigonToast.show('Select at least one new product to add.', 'warning');
      return;
    }

    const res = await window.RaigonStorage.addFixedProductsBulk(selected);
    this.renderProductsModalList();
    this.renderProductsImportPreview();
    if (window.RaigonDashboardView) window.RaigonDashboardView.render();

    window.RaigonToast.show(
      res.added.length > 0
        ? `Added ${res.added.length} product(s) to ALL Lulu stores!`
        : 'All selected SKUs already exist in the fixed catalog.',
      res.added.length > 0 ? 'success' : 'info'
    );
  }

  renderProductsModalList() {
    const listEl = document.getElementById('fixedProductsList');
    const countBadge = document.getElementById('fixedProductsCountBadge');
    if (!listEl || !window.RaigonStorage) return;

    const products = window.RaigonStorage.getFixedProducts();
    if (countBadge) countBadge.textContent = `${products.length} Items`;

    listEl.innerHTML = products.map((p, idx) => `
      <div class="fixed-prod-row">
        <div class="fixed-prod-info">
          <div class="fixed-prod-title">${idx + 1}. ${p.name}</div>
          <div class="fixed-prod-meta">#${p.code} • ₹${Number(p.rate || 0).toLocaleString('en-IN')}${p.size ? ` • ${p.size}` : ''}</div>
        </div>
        ${products.length > 1 ? `
          <button type="button" class="fixed-prod-del-btn"
            title="Remove ${p.name} from all stores"
            onclick="window.RaigonStoresView.removeFixedProductItem('${p.code.replace(/'/g, "\\'")}')">
            <i class="fa-solid fa-trash-can"></i>
          </button>
        ` : ''}
      </div>
    `).join('');
  }

  async saveNewFixedProduct(e) {
    if (e) e.preventDefault();
    const name = document.getElementById('newProdName')?.value.trim() || '';
    const code = document.getElementById('newProdCode')?.value.trim() || '';
    const rate = parseFloat(document.getElementById('newProdRate')?.value || '0');
    const size = document.getElementById('newProdSize')?.value.trim() || '';

    try {
      const added = await window.RaigonStorage.addFixedProduct({ name, code, rate, size });
      document.getElementById('addProductForm')?.reset();
      this.renderProductsModalList();
      if (window.RaigonDashboardView) window.RaigonDashboardView.render();
      window.RaigonToast.show(`Added "${added.name}" (#${added.code}) to ALL Lulu stores!`, 'success');
    } catch (err) {
      window.RaigonToast.show(err.message || 'Could not add product.', 'error');
    }
  }

  removeFixedProductItem(code) {
    window.RaigonModal.confirm({
      title: 'Remove Fixed Product',
      message: `Remove SKU #${code} from ALL Kerala Lulu stores' ledger tables?`,
      confirmText: 'Remove Item',
      confirmClass: 'btn-danger',
      onConfirm: async () => {
        try {
          await window.RaigonStorage.deleteFixedProduct(code);
          this.renderProductsModalList();
          if (window.RaigonDashboardView) window.RaigonDashboardView.render();
          window.RaigonToast.show(`Removed SKU #${code}.`, 'info');
        } catch (err) {
          window.RaigonToast.show(err.message || 'Could not remove product.', 'error');
        }
      }
    });
  }
}

window.RaigonStoresView = new StoresView();
