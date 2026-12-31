/* ==========================================================================
   Raigon Arts Management System - PDF vs Excel Stock & Sales Compare Module
   Mirrors Raigon-stocks InvoicePdfParser + SalesCsvParser + Server Sync
   ========================================================================== */

class ReportCompareManager {
  constructor() {
    this.selectedStore = '';
    this.selectedMonth = 'all'; // 'all' | 'YYYY-MM'
    this.reportDate = new Date().toISOString().slice(0, 10);
    this.pendingInvoice = null;
    this.pendingSiteResolve = null;
    try {
      localStorage.removeItem('raigon_lulu_comparisons');
    } catch (e) {
      // ignore
    }
  }

  setMonthFilter(monthOrDate, shouldRender = true) {
    const raw = String(monthOrDate || 'all').trim();
    if (!raw || raw === 'all') {
      this.selectedMonth = 'all';
    } else {
      this.selectedMonth = raw.slice(0, 7);
      this.reportDate = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : `${this.selectedMonth}-01`;
    }
    if (shouldRender) this.renderView();
  }

  setReportDate(val) {
    this.setMonthFilter(val || 'all', true);
  }

  selectStore(storeName) {
    this.selectedStore = storeName;
    this.renderView();
  }

  getAttachedInvoices(storeName) {
    if (!window.RaigonServer) return [];
    const list = window.RaigonServer.getInvoicesForStore(storeName);
    if (!this.selectedMonth || this.selectedMonth === 'all' || !window.RaigonStorage) return list;
    return list.filter(inv => window.RaigonStorage.parseMonthKey(inv.invoice_date, inv.uploaded_at) === this.selectedMonth);
  }

  getAttachedSalesReports(storeName) {
    if (!window.RaigonServer) return [];
    const list = window.RaigonServer.getSalesReportsForStore(storeName);
    if (!this.selectedMonth || this.selectedMonth === 'all' || !window.RaigonStorage) return list;
    return list.filter(rep => window.RaigonStorage.parseMonthKey(rep.date_range_end || rep.date_range_start, rep.uploaded_at) === this.selectedMonth);
  }

  getAttachedReturns(storeName) {
    if (!window.RaigonServer || !window.RaigonServer.getReturnsForStore) return [];
    const list = window.RaigonServer.getReturnsForStore(storeName);
    if (!this.selectedMonth || this.selectedMonth === 'all' || !window.RaigonStorage) return list;
    return list.filter(adj => {
      let mKey = '';
      try { mKey = JSON.parse(adj.note || '{}').monthKey || ''; } catch (_) {}
      if (!mKey) mKey = window.RaigonStorage.parseMonthKey('', adj.created_at);
      return mKey === this.selectedMonth;
    });
  }

  clearStoreComparison(storeName) {
    const runClear = async () => {
      if (window.RaigonServer) {
        await window.RaigonServer.clearBranchFiles(storeName);
        if (window.RaigonServer.clearReturnsForStore) {
          await window.RaigonServer.clearReturnsForStore(storeName);
        }
      }
      if (window.RaigonStorage) {
        window.RaigonStorage.syncStoreFromServer(storeName);
      }
      window.RaigonToast.show(`Cleared attached invoices, sales & return reports for ${storeName}.`, 'info');
      this.renderView();
      if (window.RaigonDashboardView) window.RaigonDashboardView.render();
    };

    if (window.RaigonModal && typeof window.RaigonModal.confirm === 'function') {
      window.RaigonModal.confirm({
        title: 'Clear All Store Reports',
        message: `Are you sure you want to remove all attached invoices, sales reports, and return bills for "${storeName}"?`,
        confirmText: 'Clear All',
        confirmClass: 'btn-danger',
        onConfirm: runClear
      });
    } else {
      runClear();
    }
  }

  // =========================================================================
  // 1. INVOICE PDF PARSER & UPLOAD FLOW (mirrors Raigon-stocks InvoicePdfParser)
  // =========================================================================
  async extractPdfText(file) {
    if (!window.pdfjsLib) {
      throw new Error('PDF.js library is not loaded.');
    }
    if (!window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    const buffer = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
    const pages = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const lineMap = new Map();
      content.items.forEach(item => {
        const y = Math.round(item.transform[5] / 4) * 4;
        if (!lineMap.has(y)) lineMap.set(y, []);
        lineMap.get(y).push({ x: item.transform[4], str: item.str });
      });
      const pageLines = Array.from(lineMap.keys())
        .sort((a, b) => b - a)
        .map(y =>
          lineMap.get(y)
            .sort((a, b) => a.x - b.x)
            .map(part => part.str)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim()
        )
        .filter(Boolean);
      pages.push(pageLines.join('\n'));
    }

    return pages.join('\n');
  }

  stripEwayBillPages(rawText) {
    const ewayPageMatch = rawText.match(/(?:^|\n)\s*(?:Page\s+\d+\s*\n\s*)?e-Way Bill\s*(?:\n|$)/i);
    if (ewayPageMatch && ewayPageMatch.index > 100) {
      return rawText.slice(0, ewayPageMatch.index);
    }
    const fallbackIdx = rawText.search(/\be-Way Bill\b/i);
    if (fallbackIdx > 500) {
      const snippet = rawText.slice(fallbackIdx, Math.min(fallbackIdx + 20, rawText.length)).toLowerCase();
      if (!snippet.includes('no.')) {
        return rawText.slice(0, fallbackIdx);
      }
    }
    return rawText;
  }

  extractConsignee(text) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
      const lower = lines[i].toLowerCase();
      if (lower.includes('consignee') || lower.includes('buyer (bill to)')) {
        const collected = [];
        for (let j = i + 1; j < lines.length && j <= i + 5; j++) {
          const nextLower = lines[j].toLowerCase();
          if (
            nextLower.startsWith('gstin') ||
            nextLower.startsWith('state name') ||
            nextLower.startsWith('buyer (bill to)') ||
            nextLower.startsWith('invoice no')
          ) {
            break;
          }
          collected.push(lines[j]);
        }
        if (collected.length > 0) return collected.join(', ');
      }
    }
    return '';
  }

  parseInvoicePdfText(rawText) {
    const taxInvoiceOnly = this.stripEwayBillPages(rawText);

    const invoiceNumber = (taxInvoiceOnly.match(/\b(B2B-[A-Z0-9-]+)\b/i)?.[1] || '').trim();
    const invoiceDate = (taxInvoiceOnly.match(/\b(\d{1,2}-[A-Za-z]{3}-\d{2,4})\b/)?.[1] || '').trim() || null;
    const poNumber = (taxInvoiceOnly.match(/PONumber\s*:\s*([A-Za-z0-9-]+)/i)?.[1] || '').trim() || null;
    const consigneeText = this.extractConsignee(taxInvoiceOnly);

    const rawLines = taxInvoiceOnly.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const mergedLines = [];
    for (const line of rawLines) {
      const isContinuation =
        mergedLines.length > 0 &&
        (line.startsWith('-HW') || line.startsWith('HW') || line.startsWith('& Sales')) &&
        !/^\d+\s+\d{6,9}/.test(line);

      if (isContinuation) {
        mergedLines[mergedLines.length - 1] = `${mergedLines[mergedLines.length - 1]} ${line}`.replace(/\s+/g, ' ');
      } else {
        mergedLines.push(line);
      }
    }

    const byArticle = new Map();
    const itemLineRegex = /(?:^\d+\s+)?(\d{6,9})[\s\-]*([A-Za-z].*?)\s+(\d{6,8})\s+(\d+(?:\.\d+)?)\s*(?:NOS|PCS|UNT|SET)\b(.*)$/i;

    for (const line of mergedLines) {
      const match = line.match(itemLineRegex);
      if (!match) continue;

      const articleCode = match[1].trim();
      let description = match[2].trim();
      if (description.startsWith('-')) {
        description = description.slice(1).trim();
      }
      const hsn = match[3].trim();
      const qty = Math.round(parseFloat(match[4])) || 0;
      if (qty <= 0) continue;

      // Optional trailing rate & amount (e.g. "1,541.00 nos 18,492.00")
      const tail = (match[5] || '').trim();
      const tailNums = tail.match(/([\d,]+\.\d{2})/g) || [];
      const rate = tailNums.length >= 1 ? parseFloat(tailNums[0].replace(/,/g, '')) || 0 : 0;

      const existing = byArticle.get(articleCode);
      if (existing) {
        existing.quantity += qty;
        if (!existing.rate && rate) existing.rate = rate;
      } else {
        byArticle.set(articleCode, {
          article_code: articleCode,
          description,
          quantity: qty,
          hsn,
          rate
        });
      }
    }

    const items = Array.from(byArticle.values());
    const totalQty = items.reduce((s, it) => s + it.quantity, 0);

    return {
      invoiceNumber,
      invoiceDate,
      poNumber,
      consigneeText,
      items,
      totalQty
    };
  }

  async handlePdfUpload(storeName, files) {
    if (!files || !files.length) return;
    const file = files[0];
    const lower = file.name.toLowerCase();
    const isPdf = lower.endsWith('.pdf');
    const isSheet = lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv');
    if (!isPdf && !isSheet) {
      window.RaigonToast.show('Please upload a valid PDF or Excel (.pdf, .xlsx, .xls, .csv) dispatch report.', 'error');
      return;
    }

    try {
      let parsed;
      if (isPdf) {
        const rawText = await this.extractPdfText(file);
        parsed = this.parseInvoicePdfText(rawText);
      } else {
        if (!window.RaigonFileParser) {
          throw new Error('File parser is not loaded.');
        }
        const rows = await window.RaigonFileParser.extractSpreadsheetRows(file, false);
        const byArticle = new Map();
        rows.forEach((row, idx) => {
          const code = String(window.RaigonFileParser.findField(row, ['article', 'sku', 'code', 'item code', 'id']) || '').trim();
          const desc = String(window.RaigonFileParser.findField(row, ['description', 'material', 'goods', 'item', 'product', 'name']) || '').trim();
          const qtyRaw = window.RaigonFileParser.findField(row, ['dispatch', 'sent', 'qty', 'quantity', 'nos', 'units']);
          const rateRaw = window.RaigonFileParser.findField(row, ['rate', 'price', 'mrp', 'unit price']);
          const qty = Math.max(0, Math.round(parseFloat(String(qtyRaw).replace(/[^0-9.-]/g, '')) || 0));
          const rate = Math.max(0, parseFloat(String(rateRaw).replace(/[^0-9.]/g, '')) || 0);
          if (!desc || /^total$/i.test(desc) || qty <= 0) return;
          const finalCode = code || `ITM-${String(idx + 1).padStart(2, '0')}`;
          if (byArticle.has(finalCode)) {
            byArticle.get(finalCode).quantity += qty;
          } else {
            byArticle.set(finalCode, { article_code: finalCode, description: desc, quantity: qty, hsn: '', rate });
          }
        });
        const items = Array.from(byArticle.values());
        parsed = {
          invoiceNumber: file.name.replace(/\.[^.]+$/, ''),
          invoiceDate: this.reportDate || new Date().toISOString().slice(0, 10),
          poNumber: null,
          consigneeText: storeName,
          items,
          totalQty: items.reduce((s, it) => s + it.quantity, 0)
        };
      }

      if (parsed.items.length === 0) {
        window.RaigonToast.show(`Could not find line items in ${file.name}.`, 'error');
        return;
      }

      // Auto-match store from consignee text or fallback to currently selected store
      let targetStore = storeName;
      if (window.RaigonServer) {
        const matchedBranch = window.RaigonServer.matchBranchByConsignee(parsed.consigneeText);
        if (matchedBranch) {
          targetStore = window.RaigonServer.getStoreDisplayName(matchedBranch);
        }
      }

      this.openInvoicePreviewModal(file, parsed, targetStore);
    } catch (err) {
      console.error('PDF parse failed:', err);
      window.RaigonToast.show(`PDF read failed: ${err.message || err}`, 'error');
    }
  }

  openInvoicePreviewModal(file, parsed, targetStore) {
    this.pendingInvoice = { file, parsed };

    const metaEl = document.getElementById('invPreviewFileMeta');
    const numInput = document.getElementById('invPreviewNumber');
    const dateInput = document.getElementById('invPreviewDate');
    const poInput = document.getElementById('invPreviewPo');
    const consInput = document.getElementById('invPreviewConsignee');
    const storeSelect = document.getElementById('invPreviewStoreSelect');
    const itemsBox = document.getElementById('invPreviewItemsBox');

    if (metaEl) metaEl.textContent = `${file.name} • ${parsed.items.length} items (${parsed.totalQty} pcs)`;
    if (numInput) numInput.value = parsed.invoiceNumber || `INV-${Date.now().toString().slice(-6)}`;
    if (dateInput) dateInput.value = parsed.invoiceDate || '—';
    if (poInput) poInput.value = parsed.poNumber || '—';
    if (consInput) consInput.value = parsed.consigneeText || '—';

    if (storeSelect) {
      const storeNames = this.getAvailableStoreNames();
      storeSelect.innerHTML = storeNames
        .map(name => `<option value="${name}" ${name === targetStore ? 'selected' : ''}>${name}</option>`)
        .join('');
    }

    if (itemsBox) {
      itemsBox.innerHTML = `
        <div class="compare-preview-items-head">
          <span>Parsed Line Items (${parsed.items.length})</span>
          <strong>Total: ${parsed.totalQty} nos</strong>
        </div>
        <div class="compare-preview-items-list">
          ${parsed.items.map(it => `
            <div class="compare-preview-item-row">
              <span><strong>${it.article_code}</strong> · ${it.description}</span>
              <span class="font-bold">${it.quantity} nos</span>
            </div>
          `).join('')}
        </div>
      `;
    }

    window.RaigonModal.open('invoicePreviewModal');
  }

  async confirmInvoiceModal(e) {
    if (e) e.preventDefault();
    if (!this.pendingInvoice) return;

    const invoiceNumber = (document.getElementById('invPreviewNumber')?.value || '').trim();
    const targetStore = (document.getElementById('invPreviewStoreSelect')?.value || this.selectedStore).trim();
    const { file, parsed } = this.pendingInvoice;

    if (!invoiceNumber) {
      window.RaigonToast.show('Invoice Number is required.', 'error');
      return;
    }

    if (window.RaigonServer && window.RaigonServer.isDuplicateInvoice(invoiceNumber)) {
      window.RaigonToast.show(`Invoice ${invoiceNumber} is already uploaded!`, 'error');
      return;
    }

    try {
      let shop = window.RaigonServer ? await window.RaigonServer.ensureLuluShopAndBranches() : null;
      let branch = window.RaigonServer ? window.RaigonServer.findBranchForStore(targetStore) : null;
      if (window.RaigonServer && !branch) {
        branch = await window.RaigonServer.addBranch(targetStore);
      }

      if (window.RaigonServer && shop && branch) {
        await window.RaigonServer.addInvoice({
          id: `inv_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          shop_id: shop.id,
          branch_id: branch.id,
          invoice_number: invoiceNumber,
          invoice_date: parsed.invoiceDate,
          po_number: parsed.poNumber,
          consignee_name: parsed.consigneeText,
          total_qty: parsed.totalQty,
          file_name: file.name,
          items: parsed.items.map(it => ({
            article_code: it.article_code,
            description: it.description,
            quantity: it.quantity,
            hsn: it.hsn || '',
            rate: it.rate || 0
          })),
          uploaded_at: new Date().toISOString()
        });
      }

      if (window.RaigonStorage) {
        window.RaigonStorage.syncStoreFromServer(targetStore);
      }

      this.pendingInvoice = null;
      window.RaigonModal.close('invoicePreviewModal');
      this.selectedStore = targetStore;
      window.RaigonToast.show(`Uploaded ${invoiceNumber} (${parsed.totalQty} pcs) to ${targetStore}.`, 'success');
      this.renderView();
      if (window.RaigonDashboardView) window.RaigonDashboardView.render();
    } catch (err) {
      console.error('Invoice save failed:', err);
      window.RaigonToast.show(`Failed to save invoice: ${err.message || err}`, 'error');
    }
  }

  deleteAttachedInvoice(invoiceId, invoiceNumber, storeName) {
    if (!window.RaigonServer) return;
    const runDelete = async () => {
      try {
        await window.RaigonServer.deleteInvoice(invoiceId);
        if (window.RaigonStorage) {
          window.RaigonStorage.syncStoreFromServer(storeName);
        }
        window.RaigonToast.show(`Removed invoice ${invoiceNumber}.`, 'info');
        this.renderView();
        if (window.RaigonDashboardView) window.RaigonDashboardView.render();
      } catch (err) {
        window.RaigonToast.show(`Failed to remove invoice: ${err.message || err}`, 'error');
      }
    };

    if (window.RaigonModal && typeof window.RaigonModal.confirm === 'function') {
      window.RaigonModal.confirm({
        title: 'Remove Attached Invoice',
        message: `Remove invoice "${invoiceNumber}" from ${storeName}?`,
        confirmText: 'Remove',
        confirmClass: 'btn-danger',
        onConfirm: runDelete
      });
    } else {
      runDelete();
    }
  }

  // =========================================================================
  // 2. SALES REPORT EXCEL/CSV PARSER & UPLOAD FLOW (mirrors SalesCsvParser)
  // =========================================================================
  fnv1aHex(input) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, '0');
  }

  parseCsvRow(line) {
    const result = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        result.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current);
    return result;
  }

  findColumnIdx(headers, candidates) {
    for (const c of candidates) {
      const idx = headers.indexOf(c);
      if (idx !== -1) return idx;
    }
    return -1;
  }

  parseSalesCsv(csvContent, fallbackSiteCode = null) {
    const normalized = csvContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const fileHash = this.fnv1aHex(normalized.trim());
    const lines = normalized.split('\n').filter(l => l.trim().length > 0);
    if (lines.length === 0) return { fileHash, siteGroups: [] };

    const headers = this.parseCsvRow(lines[0]).map(h => h.trim().toLowerCase());

    const articleIdx = this.findColumnIdx(headers, ['article', 'article code', 'item code', 'sku']);
    const descIdx = this.findColumnIdx(headers, ['material description', 'description', 'item name', 'material']);
    const qtyIdx = this.findColumnIdx(headers, ['sal qty sal unit', 'sal qty', 'qty', 'quantity', 'sold qty']);
    const siteIdx = this.findColumnIdx(headers, ['site', 'site code', 'branch code']);
    const siteNameIdx = this.findColumnIdx(headers, ['site name', 'branch name', 'store name']);
    const dateIdx = this.findColumnIdx(headers, ['date', 'bill date', 'sale date']);
    const amtIdx = this.findColumnIdx(headers, [
      'sales at retail with tax',
      'sales at retail',
      'amount',
      'sales',
      'sales amount',
      'net value',
      'total'
    ]);

    if (articleIdx === -1 || qtyIdx === -1) {
      throw new Error('Report is missing required columns (Article and Sal Qty).');
    }

    const siteMap = new Map();

    for (let i = 1; i < lines.length; i++) {
      const row = this.parseCsvRow(lines[i]);
      if (row.length <= articleIdx || row.length <= qtyIdx) continue;

      const articleCode = (row[articleIdx] || '').trim();
      if (!articleCode || /^total$/i.test(articleCode)) continue;

      const qty = Math.round(parseFloat((row[qtyIdx] || '').trim()) || 0);
      const description = (descIdx !== -1 && row.length > descIdx && row[descIdx].trim())
        ? row[descIdx].trim()
        : articleCode;
      const salesAmount = (amtIdx !== -1 && row.length > amtIdx)
        ? (parseFloat(String(row[amtIdx]).replace(/[^0-9.-]/g, '')) || 0)
        : 0;

      const siteCode = (siteIdx !== -1 && row.length > siteIdx && row[siteIdx].trim())
        ? row[siteIdx].trim()
        : (fallbackSiteCode || 'default');
      const siteName = (siteNameIdx !== -1 && row.length > siteNameIdx && row[siteNameIdx].trim())
        ? row[siteNameIdx].trim()
        : null;
      const dateVal = (dateIdx !== -1 && row.length > dateIdx && row[dateIdx].trim())
        ? row[dateIdx].trim()
        : null;

      if (!siteMap.has(siteCode)) {
        siteMap.set(siteCode, {
          siteCode,
          siteName,
          dates: [],
          itemsMap: new Map()
        });
      }
      const acc = siteMap.get(siteCode);
      if (siteName && !acc.siteName) acc.siteName = siteName;
      if (dateVal) acc.dates.push(dateVal);

      if (!acc.itemsMap.has(articleCode)) {
        acc.itemsMap.set(articleCode, {
          article_code: articleCode,
          description,
          quantity: qty,
          sales_amount: salesAmount
        });
      } else {
        const prev = acc.itemsMap.get(articleCode);
        prev.quantity += qty;
        prev.sales_amount = (prev.sales_amount || 0) + salesAmount;
      }
    }

    const siteGroups = Array.from(siteMap.values()).map(acc => {
      acc.dates.sort();
      const items = Array.from(acc.itemsMap.values());
      return {
        siteCode: acc.siteCode,
        siteName: acc.siteName,
        dateRangeStart: acc.dates.length ? acc.dates[0] : null,
        dateRangeEnd: acc.dates.length ? acc.dates[acc.dates.length - 1] : null,
        items,
        totalSoldQty: items.reduce((s, it) => s + it.quantity, 0)
      };
    });

    return { fileHash, siteGroups };
  }

  async handleExcelUpload(storeName, files) {
    if (!files || !files.length) return;
    const file = files[0];
    const lower = file.name.toLowerCase();
    const isPdf = lower.endsWith('.pdf');
    const isSheet = lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv');
    if (!isPdf && !isSheet) {
      window.RaigonToast.show('Please upload a valid PDF or Excel (.pdf, .xlsx, .xls, .csv) sales report.', 'error');
      return;
    }

    try {
      if (isPdf) {
        const rawText = await this.extractPdfText(file);
        const parsedPdf = this.parseInvoicePdfText(rawText);
        if (parsedPdf.items.length === 0) {
          window.RaigonToast.show(`No valid sales rows found in ${file.name}.`, 'error');
          return;
        }
        const fileHash = this.fnv1aHex(rawText.trim());
        const shop = window.RaigonServer ? await window.RaigonServer.ensureLuluShopAndBranches() : null;
        let branch = window.RaigonServer ? window.RaigonServer.findBranchForStore(storeName) : null;
        if (window.RaigonServer && !branch) branch = await window.RaigonServer.addBranch(storeName);
        if (branch && shop) {
          if (window.RaigonServer.isDuplicateReport(branch.id, fileHash)) {
            window.RaigonToast.show('This sales report was already uploaded!', 'error');
            return;
          }
          const items = parsedPdf.items.map(it => ({
            article_code: it.article_code,
            description: it.description,
            quantity: it.quantity,
            sales_amount: (Number(it.rate) || 0) * (Number(it.quantity) || 0)
          }));
          await window.RaigonServer.addSalesReport({
            id: `rep_${Date.now()}_pdf_${Math.floor(Math.random() * 1000)}`,
            shop_id: shop.id,
            branch_id: branch.id,
            site_code: (branch.site_codes && branch.site_codes[0]) || 'default',
            file_name: file.name,
            file_hash: fileHash,
            date_range_start: parsedPdf.invoiceDate || this.reportDate,
            date_range_end: parsedPdf.invoiceDate || this.reportDate,
            total_sold_qty: items.reduce((s, it) => s + it.quantity, 0),
            items,
            uploaded_at: new Date().toISOString()
          });
          if (window.RaigonStorage) window.RaigonStorage.syncStoreFromServer(storeName);
          window.RaigonToast.show(`Uploaded PDF sales report to ${storeName}.`, 'success');
          this.renderView();
          if (window.RaigonDashboardView) window.RaigonDashboardView.render();
        }
        return;
      }

      let csvText = '';
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        if (!window.XLSX) {
          throw new Error('SheetJS (XLSX) library is not loaded.');
        }
        const buffer = await file.arrayBuffer();
        const wb = window.XLSX.read(buffer, { type: 'array' });
        const firstSheet = wb.SheetNames[0];
        csvText = window.XLSX.utils.sheet_to_csv(wb.Sheets[firstSheet]);
      } else {
        csvText = await file.text();
      }

      const selectedBranch = window.RaigonServer
        ? window.RaigonServer.findBranchForStore(storeName)
        : null;
      const fallbackSite = selectedBranch?.site_codes?.[0] || null;
      const parsed = this.parseSalesCsv(csvText, fallbackSite);

      if (parsed.siteGroups.length === 0) {
        window.RaigonToast.show(`No valid sales rows found in ${file.name}.`, 'error');
        return;
      }

      let uploadedCount = 0;
      let skippedDup = 0;
      const uploadedStores = [];
      const shop = window.RaigonServer ? await window.RaigonServer.ensureLuluShopAndBranches() : null;

      for (const group of parsed.siteGroups) {
        const isDefaultSite = group.siteCode.trim().toLowerCase() === 'default';
        let branch = null;

        if (isDefaultSite) {
          branch = selectedBranch;
        } else if (group.siteName && window.RaigonServer) {
          // Prefer explicit Site Name (e.g. "Lulu Mall, Thiruvananthapuram") over legacy site_codes
          branch = window.RaigonServer.matchBranchByConsignee(group.siteName);
        }

        if (!branch && !isDefaultSite) {
          if (
            selectedBranch &&
            Array.isArray(selectedBranch.site_codes) &&
            selectedBranch.site_codes.some(c => String(c).trim().toLowerCase() === group.siteCode.trim().toLowerCase())
          ) {
            branch = selectedBranch;
          } else if (window.RaigonServer) {
            branch = window.RaigonServer.findBranchBySiteCode(group.siteCode);
          }
        }

        if (!branch && window.RaigonServer) {
          const mappedStoreName = await this.promptSiteCodeMapping(group.siteCode, group.siteName, storeName);
          if (!mappedStoreName) continue;
          branch = window.RaigonServer.findBranchForStore(mappedStoreName) ||
            await window.RaigonServer.addBranch(mappedStoreName, isDefaultSite ? [] : [group.siteCode]);
          if (branch && !isDefaultSite) {
            await window.RaigonServer.linkSiteCodeToBranch(branch.id, group.siteCode);
          }
        }

        if (!branch || !shop) continue;

        if (window.RaigonServer.isDuplicateReport(branch.id, parsed.fileHash)) {
          skippedDup++;
          continue;
        }

        await window.RaigonServer.addSalesReport({
          id: `rep_${Date.now()}_${group.siteCode}_${Math.floor(Math.random() * 1000)}`,
          shop_id: shop.id,
          branch_id: branch.id,
          site_code: group.siteCode,
          file_name: file.name,
          file_hash: parsed.fileHash,
          date_range_start: group.dateRangeStart,
          date_range_end: group.dateRangeEnd,
          total_sold_qty: group.totalSoldQty,
          items: group.items,
          uploaded_at: new Date().toISOString()
        });

        const branchStoreName = window.RaigonServer.getStoreDisplayName(branch);
        if (window.RaigonStorage) {
          window.RaigonStorage.syncStoreFromServer(branchStoreName);
        }
        uploadedStores.push(branchStoreName);
        uploadedCount++;
      }

      if (uploadedCount > 0) {
        if (uploadedStores.length === 1) {
          this.selectedStore = uploadedStores[0];
        }
        window.RaigonToast.show(`Uploaded sales report to ${uploadedStores.join(', ')}.`, 'success');
      } else if (skippedDup > 0) {
        window.RaigonToast.show('This sales report was already uploaded!', 'error');
      }

      this.renderView();
      if (window.RaigonDashboardView) window.RaigonDashboardView.render();
    } catch (err) {
      console.error('Report parse failed:', err);
      window.RaigonToast.show(`Report parse failed: ${err.message || err}`, 'error');
    }
  }

  promptSiteCodeMapping(siteCode, siteNameHint, defaultStore) {
    return new Promise((resolve) => {
      this.pendingSiteResolve = resolve;
      const descEl = document.getElementById('mapSiteCodeDesc');
      const selectEl = document.getElementById('mapSiteStoreSelect');

      if (descEl) {
        descEl.innerHTML = `Site Code <strong>${siteCode}</strong>${siteNameHint ? ` (${siteNameHint})` : ''} is not linked to any Lulu store yet. Choose which store it belongs to:`;
      }
      if (selectEl) {
        const names = this.getAvailableStoreNames();
        selectEl.innerHTML = names
          .map(n => `<option value="${n}" ${n === defaultStore ? 'selected' : ''}>${n}</option>`)
          .join('');
      }
      window.RaigonModal.open('mapSiteCodeModal');
    });
  }

  confirmSiteCodeModal(e) {
    if (e) e.preventDefault();
    const chosen = document.getElementById('mapSiteStoreSelect')?.value || '';
    window.RaigonModal.close('mapSiteCodeModal');
    if (this.pendingSiteResolve) {
      const fn = this.pendingSiteResolve;
      this.pendingSiteResolve = null;
      fn(chosen || null);
    }
  }

  cancelSiteCodeModal() {
    window.RaigonModal.close('mapSiteCodeModal');
    if (this.pendingSiteResolve) {
      const fn = this.pendingSiteResolve;
      this.pendingSiteResolve = null;
      fn(null);
    }
  }

  deleteAttachedSalesReport(reportId, fileName, storeName) {
    if (!window.RaigonServer) return;
    const runDelete = async () => {
      try {
        await window.RaigonServer.deleteSalesReport(reportId);
        if (window.RaigonStorage) {
          window.RaigonStorage.syncStoreFromServer(storeName);
        }
        window.RaigonToast.show(`Removed sales report ${fileName}.`, 'info');
        this.renderView();
        if (window.RaigonDashboardView) window.RaigonDashboardView.render();
      } catch (err) {
        window.RaigonToast.show(`Failed to remove sales report: ${err.message || err}`, 'error');
      }
    };

    if (window.RaigonModal && typeof window.RaigonModal.confirm === 'function') {
      window.RaigonModal.confirm({
        title: 'Remove Sales Report',
        message: `Remove sales report "${fileName}" from ${storeName}?`,
        confirmText: 'Remove',
        confirmClass: 'btn-danger',
        onConfirm: runDelete
      });
    } else {
      runDelete();
    }
  }

  getAvailableStoreNames() {
    const names = new Set();
    if (window.RaigonStorage) {
      window.RaigonStorage.getStoreSummaries().forEach(s => names.add(s.storeName));
    }
    if (window.RaigonServer) {
      window.RaigonServer.getBranchesForLulu().forEach(b => {
        names.add(window.RaigonServer.getStoreDisplayName(b));
      });
    }
    if (names.size === 0) {
      ['Lulu Trivandrum', 'Lulu Kochi', 'Lulu Kottayam', 'Lulu Kozhikode'].forEach(n => names.add(n));
    }
    return Array.from(names);
  }

  async handleReturnUpload(storeName, files) {
    if (!files || !files.length) return;
    const file = files[0];
    const lower = file.name.toLowerCase();
    const isPdf = lower.endsWith('.pdf');
    const isSheet = lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv');
    if (!isPdf && !isSheet) {
      window.RaigonToast.show('Please upload a PDF or Excel/CSV return/damage file.', 'error');
      return;
    }

    try {
      let parsedItems = [];
      if (isPdf) {
        const rawText = await this.extractPdfText(file);
        const parsed = this.parseInvoicePdfText(rawText);
        parsedItems = parsed.items.map(it => ({
          article_code: it.article_code,
          description: it.description,
          quantity: it.quantity
        }));
      } else if (window.RaigonFileParser) {
        const rows = await window.RaigonFileParser.extractSpreadsheetRows(file, false);
        rows.forEach(row => {
          const code = String(window.RaigonFileParser.findField(row, ['article', 'sku', 'code', 'item code', 'id']) || '').trim();
          const desc = String(window.RaigonFileParser.findField(row, ['description', 'material', 'item', 'product', 'name']) || code).trim();
          const qty = Math.max(0, Math.round(parseFloat(String(window.RaigonFileParser.findField(row, ['return', 'damage', 'qty', 'quantity', 'nos']) || '0').replace(/[^0-9.-]/g, '')) || 0));
          if (code && qty > 0) {
            parsedItems.push({ article_code: code, description: desc, quantity: qty });
          }
        });
      }

      if (parsedItems.length === 0) {
        window.RaigonToast.show(`No return/damage rows detected in ${file.name}.`, 'warning');
        return;
      }

      if (window.RaigonServer) {
        const shop = await window.RaigonServer.ensureLuluShopAndBranches();
        let branch = window.RaigonServer.findBranchForStore(storeName);
        if (!branch) branch = await window.RaigonServer.addBranch(storeName);
        const monthKey = (this.reportDate || new Date().toISOString().slice(0, 10)).slice(0, 7);

        for (const it of parsedItems) {
          await window.RaigonServer.addReturnAdjustment({
            id: `ret_${Date.now()}_${it.article_code}_${Math.floor(Math.random() * 1000)}`,
            shop_id: shop.id,
            branch_id: branch.id,
            article_code: it.article_code,
            delta_qty: it.quantity,
            note: JSON.stringify({
              type: 'return',
              fileName: file.name,
              description: it.description,
              monthKey,
              date: this.reportDate
            }),
            created_at: new Date().toISOString()
          });
        }
      }

      if (window.RaigonStorage) window.RaigonStorage.syncStoreFromServer(storeName);
      window.RaigonToast.show(`Attached ${parsedItems.length} return/damage item(s) from ${file.name}.`, 'success');
      this.renderView();
      if (window.RaigonDashboardView) window.RaigonDashboardView.render();
    } catch (err) {
      window.RaigonToast.show(`Return file parse failed: ${err.message || err}`, 'error');
    }
  }

  deleteAttachedReturn(adjId, storeName) {
    if (!window.RaigonServer) return;
    const runDelete = async () => {
      try {
        await window.RaigonServer.deleteAdjustment(adjId);
        if (window.RaigonStorage) window.RaigonStorage.syncStoreFromServer(storeName);
        window.RaigonToast.show('Removed return/damage entry.', 'info');
        this.renderView();
        if (window.RaigonDashboardView) window.RaigonDashboardView.render();
      } catch (err) {
        window.RaigonToast.show(`Failed to remove return entry: ${err.message || err}`, 'error');
      }
    };

    if (window.RaigonModal && typeof window.RaigonModal.confirm === 'function') {
      window.RaigonModal.confirm({
        title: 'Remove Return / Damage Entry',
        message: `Remove this return/damage entry from ${storeName}?`,
        confirmText: 'Remove',
        confirmClass: 'btn-danger',
        onConfirm: runDelete
      });
    } else {
      runDelete();
    }
  }

  // =========================================================================
  // 3. RECONCILED COMPARISON BUILDER (Aggregates all attached Invoices, Reports & Returns)
  // =========================================================================
  normalizeKey(code, name) {
    const numCodeMatch = String(code || '').match(/\d{5,9}/) || String(name || '').match(/^(\d{5,9})/);
    if (numCodeMatch) return numCodeMatch[0];
    const cleanCode = (code || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const cleanName = (name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return cleanCode || cleanName;
  }

  buildComparison(storeName) {
    const attachedInvoices = this.getAttachedInvoices(storeName);
    const attachedReports = this.getAttachedSalesReports(storeName);
    const attachedReturns = this.getAttachedReturns(storeName);

    const map = new Map();

    // Use only Server attached invoices & sales reports (no local fallback)
    const pdfSourceItems = attachedInvoices.flatMap(inv => (inv.items || []).map(it => ({
      code: it.article_code,
      name: it.description,
      hsn: it.hsn || '',
      rate: Number(it.rate) || 0,
      qty: Number(it.quantity) || 0
    })));

    pdfSourceItems.forEach(p => {
      const key = this.normalizeKey(p.code, p.name);
      if (!map.has(key)) {
        map.set(key, {
          code: p.code,
          name: p.name,
          hsn: p.hsn || '',
          rate: Number(p.rate) || 0,
          sentQty: 0,
          soldQty: 0,
          returnQty: 0,
          salesAmount: 0,
          inPdf: true,
          inExcel: false
        });
      }
      const row = map.get(key);
      row.sentQty += Number(p.qty) || 0;
      if (p.hsn) row.hsn = p.hsn;
      if (p.rate) row.rate = Number(p.rate);
      row.inPdf = true;
    });

    const excelSourceItems = attachedReports.flatMap(rep => (rep.items || []).map(it => ({
      code: it.article_code,
      name: it.description,
      soldQty: Number(it.quantity) || 0,
      salesAmount: Number(it.sales_amount) || 0
    })));

    excelSourceItems.forEach(e => {
      const key = this.normalizeKey(e.code, e.name);
      let targetKey = key;
      if (!map.has(targetKey)) {
        const nameKey = (e.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        for (const [k, val] of map.entries()) {
          if ((val.name || '').toLowerCase().replace(/[^a-z0-9]/g, '') === nameKey) {
            targetKey = k;
            break;
          }
        }
      }
      if (!map.has(targetKey)) {
        map.set(targetKey, {
          code: e.code,
          name: e.name,
          hsn: '',
          rate: 0,
          sentQty: 0,
          soldQty: 0,
          returnQty: 0,
          salesAmount: 0,
          inPdf: false,
          inExcel: true
        });
      }
      const row = map.get(targetKey);
      row.soldQty += Number(e.soldQty) || 0;
      row.salesAmount += Number(e.salesAmount) || 0;
      row.inExcel = true;
    });

    attachedReturns.forEach(adj => {
      let desc = adj.article_code;
      try {
        const meta = JSON.parse(adj.note || '{}');
        if (meta.description) desc = meta.description;
      } catch (_) {}
      const key = this.normalizeKey(adj.article_code, desc);
      if (!map.has(key)) {
        map.set(key, {
          code: adj.article_code,
          name: desc,
          hsn: '',
          rate: 0,
          sentQty: 0,
          soldQty: 0,
          returnQty: 0,
          salesAmount: 0,
          inPdf: false,
          inExcel: false
        });
      }
      const row = map.get(key);
      row.returnQty += Math.max(0, Number(adj.delta_qty) || 0);
    });

    const rows = Array.from(map.values()).map(r => {
      const effectiveSold = r.sentQty > 0 ? Math.min(r.soldQty, r.sentQty) : r.soldQty;
      const balance = Math.max(0, r.sentQty - effectiveSold - r.returnQty);
      const sellPct = r.sentQty > 0 ? Math.min(100, Math.round((effectiveSold / r.sentQty) * 100)) : 0;
      const computedSalesAmt = r.salesAmount > 0 ? r.salesAmount : (r.rate > 0 ? effectiveSold * r.rate : 0);

      return {
        ...r,
        soldQty: effectiveSold,
        balance,
        sellPct,
        salesAmount: computedSalesAmt
      };
    });

    const totalSent = rows.reduce((s, r) => s + r.sentQty, 0);
    const totalSold = rows.reduce((s, r) => s + r.soldQty, 0);
    const totalReturn = rows.reduce((s, r) => s + r.returnQty, 0);
    const totalBalance = rows.reduce((s, r) => s + r.balance, 0);
    const totalSales = rows.reduce((s, r) => s + r.salesAmount, 0);

    return {
      rows,
      totalSent,
      totalSold,
      totalReturn,
      totalBalance,
      totalSales,
      attachedInvoices,
      attachedReports,
      attachedReturns
    };
  }

  exportComparisonCSV(storeName) {
    const { rows } = this.buildComparison(storeName);
    if (!rows.length) {
      window.RaigonToast.show('No comparison rows available to export.', 'warning');
      return;
    }
    const headers = ['Article Code', 'Description of Goods', 'Rate', 'Dispatch Sent', 'Lulu Sold', 'Return / Damage', 'Balance', 'Sales %', 'Sales Amount'];
    const csvRows = rows.map(r => [
      `"${r.code}"`,
      `"${r.name}"`,
      r.rate,
      r.sentQty,
      r.soldQty,
      r.returnQty,
      r.balance,
      `${r.sellPct}%`,
      r.salesAmount
    ]);
    const csv = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...csvRows.map(r => r.join(','))].join('\n');
    const link = document.createElement('a');
    link.href = encodeURI(csv);
    link.download = `${storeName.replace(/\s+/g, '_')}_PDF_vs_Excel_Compare.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.RaigonToast.show(`Exported ${storeName} comparison CSV.`, 'success');
  }

  // --- Render Standalone Report Compare Tab View ---
  renderView() {
    const container = document.getElementById('compareView');
    if (!container) return;

    const storeNames = this.getAvailableStoreNames();
    if (!this.selectedStore || !storeNames.includes(this.selectedStore)) {
      this.selectedStore = storeNames[0] || 'Lulu Trivandrum';
    }

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-block">
          <h1 class="page-title">Report <span class="page-title-accent">Compare</span></h1>
          <p class="page-subtitle">Tally <strong>Raigon Dispatch</strong>, <strong>Lulu Sales</strong> &amp; <strong>Return/Damage</strong></p>
        </div>
        <div class="compare-header-controls">
          <div class="compare-store-picker">
            <span class="compare-store-picker-label">Month</span>
            <input type="hidden" id="compareReportDate" value="${this.selectedMonth === 'all' ? 'all' : this.reportDate}"
              data-allow-all="true" data-compact="true" data-rg-calendar="true"
              onchange="window.RaigonCompare.setReportDate(this.value)">
            ${this.selectedMonth !== 'all' ? `
              <button type="button" class="ledger-reset-all-btn"
                onclick="window.RaigonCompare.setMonthFilter('all')"
                title="Show all months">
                <i class="fa-solid fa-rotate-left"></i> All
              </button>
            ` : ''}
          </div>
          <div class="compare-store-picker">
            <span class="compare-store-picker-label">
              <i class="fa-solid fa-store" style="color: #C89D3C;"></i> Store
            </span>
            <select id="compareStoreSelect" class="form-select font-semibold"
              onchange="window.RaigonCompare.selectStore(this.value)">
              ${storeNames.map(name => `
                <option value="${name}" ${name === this.selectedStore ? 'selected' : ''}>${name}</option>
              `).join('')}
            </select>
          </div>
        </div>
      </div>

      ${this.renderSection(this.selectedStore)}
    `;

    if (window.RaigonSelect2) {
      window.RaigonSelect2.enhanceAll(container);
    }
    const dateInput = document.getElementById('compareReportDate');
    if (dateInput && window.RaigonMonthPicker) {
      window.RaigonMonthPicker.enhance(dateInput, { allowAll: true, compact: true });
    }
  }

  // --- Render Section UI ---
  renderSection(selectedStore) {
    const safeStore = selectedStore.replace(/'/g, "\\'");
    const summary = this.buildComparison(selectedStore);
    const { attachedInvoices, attachedReports, attachedReturns } = summary;
    const hasInvoices = attachedInvoices.length > 0;
    const hasReports = attachedReports.length > 0;
    const hasReturns = attachedReturns.length > 0;
    const hasData = summary.rows.length > 0;
    const visibleRows = summary.rows;

    return `
      <section class="compare-section-card" id="storeCompareSection">
        <div class="compare-header">
          <div class="compare-title-group">
            <span class="lulu-title-pill" style="width: 42px; height: 42px;"><img src="${window.RaigonStorage ? window.RaigonStorage.getStoreLogo(selectedStore) : 'assets/images/lulu_logo.png'}" alt="${selectedStore}"></span>
            <div>
              <h3 class="compare-section-title">${selectedStore} — Dispatch vs Sales &amp; Return Tally</h3>
              <p class="compare-section-subtitle">
                ${this.selectedMonth !== 'all' && window.RaigonStorage ? `Showing: <strong>${window.RaigonStorage.formatMonthLabel(this.selectedMonth)}</strong> • ` : 'Showing: <strong>All Months</strong> • '}Upload PDF or Excel bills for Dispatch, Lulu Sales, and Return/Damage reconciliation
              </p>
            </div>
          </div>

          <div class="compare-header-actions">
            ${hasData ? `
              <button type="button" class="btn btn-secondary btn-sm" onclick="window.RaigonCompare.exportComparisonCSV('${safeStore}')">
                <i class="fa-solid fa-file-export"></i> Export CSV
              </button>
              <button type="button" class="btn btn-sm" style="background: #FCE4E4; color: #EA5455; border: 1px solid #F7C5C5;" onclick="window.RaigonCompare.clearStoreComparison('${safeStore}')">
                <i class="fa-solid fa-rotate-left"></i> Clear
              </button>
            ` : ''}
          </div>
        </div>

        <!-- 3-COLUMN FILE UPLOAD CARDS (EACH SUPPORTS BOTH PDF & EXCEL) -->
        <div class="compare-upload-grid">
          <!-- 1: RAIGON DISPATCH REPORT (PDF or EXCEL) -->
          <div class="compare-upload-card compare-pdf-card ${hasInvoices ? 'has-file' : ''}"
            onclick="document.getElementById('comparePdfInput').click()"
            ondragover="event.preventDefault(); this.classList.add('drag-over');"
            ondragleave="this.classList.remove('drag-over');"
            ondrop="event.preventDefault(); this.classList.remove('drag-over'); window.RaigonCompare.handlePdfUpload('${safeStore}', event.dataTransfer.files);">
            <div class="compare-upload-icon pdf-icon">
              <i class="fa-solid fa-truck-fast"></i>
            </div>
            <div class="compare-upload-info">
              <div class="compare-upload-badge-row">
                <span class="compare-source-tag tag-pdf">RAIGON DISPATCH</span>
                ${hasInvoices ? `<span class="compare-status-tag ok"><i class="fa-solid fa-circle-check"></i> ${attachedInvoices.length} Invoice(s)</span>` : ''}
              </div>
              <h4 class="compare-upload-title">Raigon Stock Report (PDF / Excel)</h4>
              ${attachedInvoices.length > 0 ? `
                <p class="compare-file-meta"><strong>${attachedInvoices.length} attached</strong> • ${summary.totalSent} pcs total dispatched</p>
              ` : `
                <p class="compare-upload-desc">Drag &amp; drop or click to upload PDF or Excel (.pdf, .xlsx, .xls, .csv)</p>
              `}
            </div>
            <button type="button" class="btn btn-sm compare-browse-btn"
              onclick="event.stopPropagation(); document.getElementById('comparePdfInput').click()">
              <i class="fa-solid fa-upload"></i> Upload PDF / Excel
            </button>
            <input type="file" id="comparePdfInput" accept=".pdf,application/pdf,.xlsx,.xls,.csv" style="display: none;"
              onchange="window.RaigonCompare.handlePdfUpload('${safeStore}', this.files); this.value='';">
          </div>

          <!-- 2: LULU SALES REPORT (PDF or EXCEL) -->
          <div class="compare-upload-card compare-excel-card ${hasReports ? 'has-file' : ''}"
            onclick="document.getElementById('compareExcelInput').click()"
            ondragover="event.preventDefault(); this.classList.add('drag-over');"
            ondragleave="this.classList.remove('drag-over');"
            ondrop="event.preventDefault(); this.classList.remove('drag-over'); window.RaigonCompare.handleExcelUpload('${safeStore}', event.dataTransfer.files);">
            <div class="compare-upload-icon excel-icon">
              <i class="fa-solid fa-file-excel"></i>
            </div>
            <div class="compare-upload-info">
              <div class="compare-upload-badge-row">
                <span class="compare-source-tag tag-excel">LULU MALL REPORT</span>
                ${hasReports ? `<span class="compare-status-tag ok"><i class="fa-solid fa-circle-check"></i> ${attachedReports.length} Report(s)</span>` : ''}
              </div>
              <h4 class="compare-upload-title">Lulu Sales Report (PDF / Excel)</h4>
              ${attachedReports.length > 0 ? `
                <p class="compare-file-meta"><strong>${attachedReports.length} attached</strong> • ${summary.totalSold} pcs total sold</p>
              ` : `
                <p class="compare-upload-desc">Drag &amp; drop or click to upload PDF or Excel (.pdf, .xlsx, .xls, .csv)</p>
              `}
            </div>
            <button type="button" class="btn btn-sm compare-browse-btn"
              onclick="event.stopPropagation(); document.getElementById('compareExcelInput').click()">
              <i class="fa-solid fa-upload"></i> Upload PDF / Excel
            </button>
            <input type="file" id="compareExcelInput" accept=".pdf,application/pdf,.xlsx,.xls,.csv" style="display: none;"
              onchange="window.RaigonCompare.handleExcelUpload('${safeStore}', this.files); this.value='';">
          </div>

          <!-- 3: RETURN / DAMAGE ITEMS (PDF or EXCEL) -->
          <div class="compare-upload-card compare-return-card ${hasReturns ? 'has-file' : ''}"
            onclick="document.getElementById('compareReturnInput').click()"
            ondragover="event.preventDefault(); this.classList.add('drag-over');"
            ondragleave="this.classList.remove('drag-over');"
            ondrop="event.preventDefault(); this.classList.remove('drag-over'); window.RaigonCompare.handleReturnUpload('${safeStore}', event.dataTransfer.files);">
            <div class="compare-upload-icon return-icon">
              <i class="fa-solid fa-rotate-left"></i>
            </div>
            <div class="compare-upload-info">
              <div class="compare-upload-badge-row">
                <span class="compare-source-tag tag-return">RETURN / DAMAGE</span>
                ${hasReturns ? `<span class="compare-status-tag ok"><i class="fa-solid fa-circle-check"></i> ${summary.totalReturn} pcs</span>` : ''}
              </div>
              <h4 class="compare-upload-title">Return &amp; Damage Bill (PDF / Excel)</h4>
              ${hasReturns ? `
                <p class="compare-file-meta"><strong>${attachedReturns.length} item row(s)</strong> • ${summary.totalReturn} pcs returned</p>
              ` : `
                <p class="compare-upload-desc">Drag &amp; drop or click to upload PDF or Excel (.pdf, .xlsx, .xls, .csv)</p>
              `}
            </div>
            <button type="button" class="btn btn-sm compare-browse-btn"
              onclick="event.stopPropagation(); document.getElementById('compareReturnInput').click()">
              <i class="fa-solid fa-upload"></i> Upload PDF / Excel
            </button>
            <input type="file" id="compareReturnInput" accept=".pdf,application/pdf,.xlsx,.xls,.csv" style="display: none;"
              onchange="window.RaigonCompare.handleReturnUpload('${safeStore}', this.files); this.value='';">
          </div>
        </div>

        ${(attachedInvoices.length > 0 || attachedReports.length > 0 || attachedReturns.length > 0) ? `
          <div class="compare-attached-files-grid">
            <div class="compare-attached-col">
              <div class="compare-attached-col-title"><i class="fa-solid fa-file-invoice" style="color: #EA5455;"></i> Attached Invoices (${attachedInvoices.length})</div>
              ${attachedInvoices.length === 0 ? `<p class="text-xs text-muted">No invoices attached yet.</p>` : attachedInvoices.map(inv => `
                <div class="compare-attached-chip">
                  <div class="compare-attached-chip-info">
                    <strong>${window.escapeHtml(inv.invoice_number)}</strong>
                    <span>${window.escapeHtml(inv.invoice_date || 'No date')}${inv.po_number ? ` · PO ${window.escapeHtml(inv.po_number)}` : ''} · ${inv.total_qty} pcs</span>
                  </div>
                  <button type="button" class="compare-chip-del" title="Remove ${window.escapeHtml(inv.invoice_number)}"
                    onclick="window.RaigonCompare.deleteAttachedInvoice('${inv.id}', '${String(inv.invoice_number).replace(/'/g, "\\'")}', '${safeStore}')">
                    <i class="fa-solid fa-trash-can"></i>
                  </button>
                </div>
              `).join('')}
            </div>

            <div class="compare-attached-col">
              <div class="compare-attached-col-title"><i class="fa-solid fa-file-csv" style="color: #28C76F;"></i> Attached Sales &amp; Return Reports (${attachedReports.length + attachedReturns.length})</div>
              ${attachedReports.length === 0 && attachedReturns.length === 0 ? `<p class="text-xs text-muted">No sales or return reports attached yet.</p>` : `
                ${attachedReports.map(rep => `
                  <div class="compare-attached-chip">
                    <div class="compare-attached-chip-info">
                      <strong>${window.escapeHtml(rep.file_name)}</strong>
                      <span>${rep.site_code && rep.site_code !== 'default' ? `Site ${window.escapeHtml(rep.site_code)} · ` : ''}${rep.date_range_start ? `${window.escapeHtml(rep.date_range_start)}${rep.date_range_end && rep.date_range_end !== rep.date_range_start ? ` – ${window.escapeHtml(rep.date_range_end)}` : ''} · ` : ''}${rep.total_sold_qty} pcs sold</span>
                    </div>
                    <button type="button" class="compare-chip-del" title="Remove ${window.escapeHtml(rep.file_name)}"
                      onclick="window.RaigonCompare.deleteAttachedSalesReport('${rep.id}', '${String(rep.file_name).replace(/'/g, "\\'")}', '${safeStore}')">
                      <i class="fa-solid fa-trash-can"></i>
                    </button>
                  </div>
                `).join('')}
                ${attachedReturns.map(ret => {
                  let fName = 'Return/Damage';
                  try { fName = JSON.parse(ret.note || '{}').fileName || fName; } catch (_) {}
                  return `
                    <div class="compare-attached-chip">
                      <div class="compare-attached-chip-info">
                        <strong>Return: #${window.escapeHtml(ret.article_code)}</strong>
                        <span>${window.escapeHtml(fName)} · ${ret.delta_qty} pcs returned</span>
                      </div>
                      <button type="button" class="compare-chip-del" title="Remove return entry"
                        onclick="window.RaigonCompare.deleteAttachedReturn('${ret.id}', '${safeStore}')">
                        <i class="fa-solid fa-trash-can"></i>
                      </button>
                    </div>
                  `;
                }).join('')}
              `}
            </div>
          </div>
        ` : ''}

        ${hasData ? (() => {
        const overallPct = summary.totalSent > 0 ? Math.min(100, Math.round((summary.totalSold / summary.totalSent) * 100)) : 0;
        return `
          <!-- NEXT-GEN KPI SUMMARY CARDS -->
          <div class="compare-kpi-strip">
            <div class="compare-kpi-box kpi-pdf" style="--kpi-delay: 0ms;">
              <div class="compare-kpi-top">
                <span class="compare-kpi-label">Transported (PDF)</span>
                <div class="compare-kpi-icon" style="background: rgba(234, 84, 85, 0.14); color: #EA5455;">
                  <i class="fa-solid fa-file-pdf"></i>
                </div>
              </div>
              <strong class="compare-kpi-value">${summary.totalSent} <small>nos</small></strong>
              <div class="compare-kpi-foot">
                <span>Raigon Dispatch</span>
                <span class="compare-kpi-chip" style="background: rgba(234, 84, 85, 0.12); color: #D63A3B;">${summary.rows.length} Items</span>
              </div>
            </div>

            <div class="compare-kpi-box kpi-excel" style="--kpi-delay: 70ms;">
              <div class="compare-kpi-top">
                <span class="compare-kpi-label">Sold Last Month</span>
                <div class="compare-kpi-icon" style="background: rgba(40, 199, 111, 0.14); color: #28C76F;">
                  <i class="fa-solid fa-file-excel"></i>
                </div>
              </div>
              <strong class="compare-kpi-value" style="color: #28C76F;">${summary.totalSold} <small>nos</small></strong>
              <div class="compare-kpi-foot">
                <span>Lulu Excel Report</span>
                <span class="compare-kpi-chip" style="background: rgba(40, 199, 111, 0.14); color: #1F9D57;">${overallPct}% Sold</span>
              </div>
            </div>

            <div class="compare-kpi-box kpi-balance" style="--kpi-delay: 140ms;">
              <div class="compare-kpi-top">
                <span class="compare-kpi-label">Balance Stock</span>
                <div class="compare-kpi-icon" style="background: rgba(212, 191, 138, 0.22); color: #C89D3C;">
                  <i class="fa-solid fa-boxes-stacked"></i>
                </div>
              </div>
              <strong class="compare-kpi-value" style="color: #C89D3C;">${summary.totalBalance} <small>nos</small></strong>
              <div class="compare-kpi-foot">
                <span>Return/Dmg: ${summary.totalReturn}</span>
                <span class="compare-kpi-chip" style="background: rgba(212, 191, 138, 0.2); color: #9A741B;">${Math.max(0, 100 - overallPct)}% Left</span>
              </div>
            </div>

            <div class="compare-kpi-box kpi-sales-hero" style="--kpi-delay: 210ms;">
              <div class="compare-kpi-top">
                <span class="compare-kpi-label">Excel Sales Total</span>
                <div class="compare-kpi-icon" style="background: rgba(212, 191, 138, 0.18); color: #F4DF9F; border: 1px solid rgba(212, 191, 138, 0.35);">
                  <i class="fa-solid fa-indian-rupee-sign"></i>
                </div>
              </div>
              <strong class="compare-kpi-value">₹${summary.totalSales.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</strong>
              <div class="compare-kpi-foot">
                <span>${selectedStore}</span>
                <span class="compare-kpi-chip" style="background: rgba(212, 191, 138, 0.18); color: #F4DF9F;">Gross Sales</span>
              </div>
            </div>
          </div>

          <!-- COMPARISON TABLE -->
          <div class="table-container">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Article Code</th>
                  <th>Description of Goods</th>
                  <th>Rate (₹)</th>
                  <th>Dispatch (Sent)</th>
                  <th>Lulu (Sold)</th>
                  <th>Return / Dmg</th>
                  <th>Balance</th>
                  <th>Sales %</th>
                  <th>Sales (₹)</th>
                </tr>
              </thead>
              <tbody>
                ${visibleRows.length === 0 ? `
                  <tr>
                    <td colspan="9" style="text-align: center; padding: 24px; color: var(--text-muted);">
                      No items found in uploaded reports.
                    </td>
                  </tr>
                ` : visibleRows.map(r => {
          const barColor = r.sellPct >= 75 ? '#28C76F' : '#C89D3C';
          const balColor = r.balance === 0 ? '#EA5455' : (r.balance <= 3 ? '#FF9F43' : 'var(--text-primary)');
          return `
                    <tr>
                      <td class="font-bold text-primary">${window.escapeHtml(r.code)}</td>
                      <td>
                        <div class="font-semibold">${window.escapeHtml(r.name)}</div>
                        ${r.hsn ? `<div class="text-xs text-muted">HSN: ${window.escapeHtml(r.hsn)}</div>` : ''}
                      </td>
                      <td class="font-medium">${r.rate > 0 ? `₹${r.rate.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}</td>
                      <td class="font-bold">${r.sentQty} <span class="text-xs text-muted">nos</span></td>
                      <td class="font-bold" style="color: #28C76F;">${r.soldQty} <span class="text-xs text-muted">nos</span></td>
                      <td class="font-bold" style="color: ${r.returnQty > 0 ? '#EA5455' : 'var(--text-muted)'};">${r.returnQty} <span class="text-xs text-muted">nos</span></td>
                      <td class="font-bold" style="color: ${balColor};">${r.balance} <span class="text-xs text-muted">nos</span></td>
                      <td>
                        <div class="sell-rate-cell">
                          <div class="sell-rate-track">
                            <div class="sell-rate-fill" style="width: ${r.sellPct}%; background: ${barColor};"></div>
                          </div>
                          <span class="sell-rate-pct">${r.sellPct}%</span>
                        </div>
                      </td>
                      <td class="font-bold">₹${Number(r.salesAmount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</td>
                    </tr>
                  `;
        }).join('')}
              </tbody>
            </table>
          </div>
        `;
      })() : `
          <div class="compare-empty-state">
            <i class="fa-solid fa-scale-balanced"></i>
            <p>Upload <strong>Raigon Dispatch</strong>, <strong>Lulu Sales</strong>, or <strong>Return &amp; Damage</strong> reports (PDF or Excel) above to preview the tally.</p>
          </div>
        `}
      </section>
    `;
  }
}

window.RaigonCompare = new ReportCompareManager();
