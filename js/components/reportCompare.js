/* ==========================================================================
   Raigon Arts Management System - PDF vs Excel Stock & Sales Compare Module
   Mirrors Raigon-stocks InvoicePdfParser + SalesCsvParser + Supabase Sync
   ========================================================================== */

const COMPARE_STORAGE_KEY = 'raigon_lulu_comparisons';

class ReportCompareManager {
  constructor() {
    this.selectedStore = '';
    this.stateMap = this.loadState();
    this.pendingInvoice = null;
    this.pendingSiteResolve = null;
  }

  selectStore(storeName) {
    this.selectedStore = storeName;
    this.renderView();
  }

  loadState() {
    try {
      return JSON.parse(localStorage.getItem(COMPARE_STORAGE_KEY)) || {};
    } catch (e) {
      return {};
    }
  }

  saveState() {
    try {
      localStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(this.stateMap));
    } catch (e) {
      console.warn('Could not persist comparison state:', e);
    }
  }

  getStoreState(storeName) {
    if (!this.stateMap[storeName]) {
      this.stateMap[storeName] = {
        pdfMeta: null,
        excelMeta: null,
        pdfItems: [],
        excelItems: []
      };
    }
    return this.stateMap[storeName];
  }

  getAttachedInvoices(storeName) {
    if (!window.RaigonSupabase) return [];
    return window.RaigonSupabase.getInvoicesForStore(storeName);
  }

  getAttachedSalesReports(storeName) {
    if (!window.RaigonSupabase) return [];
    return window.RaigonSupabase.getSalesReportsForStore(storeName);
  }

  async clearStoreComparison(storeName) {
    delete this.stateMap[storeName];
    this.saveState();
    if (window.RaigonSupabase) {
      await window.RaigonSupabase.clearBranchFiles(storeName);
    }
    if (window.RaigonStorage) {
      window.RaigonStorage.syncStoreFromSupabase(storeName);
    }
    window.RaigonToast.show(`Cleared attached invoices & sales reports for ${storeName}.`, 'info');
    this.renderView();
    if (window.RaigonDashboardView) window.RaigonDashboardView.render();
  }

  // --- Sample Demo Loader tailored to the selected Lulu store ---
  loadSampleReports(storeName) {
    const state = this.getStoreState(storeName);
    const shortCode = storeName.replace(/^Lulu\s+/i, '').slice(0, 3).toUpperCase();

    const samplePdfItems = [
      { code: '1912352', name: 'HW P/Frame Raigonart 20 X 30', hsn: '39211100', qty: 12, rate: 1541.00, amount: 18492.00 },
      { code: '1912355', name: 'HW P/Frame RJ 12 X 24', hsn: '39211100', qty: 15, rate: 828.03, amount: 12420.45 },
      { code: '2428215', name: 'HW P/Frame Raigonart 12*24 KCR', hsn: '39211100', qty: 10, rate: 760.00, amount: 7600.00 },
      { code: '2865448', name: 'HWP/FrameRaigon18*12Leather', hsn: '39211100', qty: 18, rate: 949.55, amount: 17091.90 },
      { code: '2011873', name: 'HW P/Frame Raigonart K/Mat 20*30', hsn: '39211100', qty: 20, rate: 991.50, amount: 19830.00 }
    ];

    const sampleExcelItems = [
      { code: '1912352', name: 'HW P/Frame Raigonart 20 X 30', soldQty: 8, salesAmount: 12328.00 },
      { code: '1912355', name: 'HW P/Frame RJ 12 X 24', soldQty: 12, salesAmount: 9936.36 },
      { code: '2428215', name: 'HW P/Frame Raigonart 12*24 KCR', soldQty: 10, salesAmount: 7600.00 },
      { code: '2865448', name: 'HWP/FrameRaigon18*12Leather', soldQty: 14, salesAmount: 13293.70 },
      { code: '2011873', name: 'HW P/Frame Raigonart K/Mat 20*30', soldQty: 17, salesAmount: 16855.50 }
    ];

    state.pdfMeta = {
      fileName: `Raigon_Transported_Stock_${shortCode}_Dec2026.pdf`,
      fileSize: '248 KB',
      uploadedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    state.excelMeta = {
      fileName: `${storeName.replace(/\s+/g, '_')}_LastMonth_Sales_Dec2026.xlsx`,
      fileSize: '42 KB',
      uploadedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    state.pdfItems = samplePdfItems;
    state.excelItems = sampleExcelItems;

    this.saveState();
    window.RaigonToast.show(`Loaded sample PDF & Excel comparison for ${storeName}!`, 'success');
    this.renderView();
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
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      window.RaigonToast.show('Please upload a valid .pdf invoice file.', 'error');
      return;
    }

    try {
      const rawText = await this.extractPdfText(file);
      const parsed = this.parseInvoicePdfText(rawText);

      if (parsed.items.length === 0) {
        window.RaigonToast.show(`Could not find line items in ${file.name}.`, 'error');
        return;
      }

      // Auto-match store from consignee text or fallback to currently selected store
      let targetStore = storeName;
      if (window.RaigonSupabase) {
        const matchedBranch = window.RaigonSupabase.matchBranchByConsignee(parsed.consigneeText);
        if (matchedBranch) {
          targetStore = window.RaigonSupabase.getStoreDisplayName(matchedBranch);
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

    if (window.RaigonSupabase && window.RaigonSupabase.isDuplicateInvoice(invoiceNumber)) {
      window.RaigonToast.show(`Invoice ${invoiceNumber} is already uploaded!`, 'error');
      return;
    }

    try {
      let shop = window.RaigonSupabase ? await window.RaigonSupabase.ensureLuluShopAndBranches() : null;
      let branch = window.RaigonSupabase ? window.RaigonSupabase.findBranchForStore(targetStore) : null;
      if (window.RaigonSupabase && !branch) {
        branch = await window.RaigonSupabase.addBranch(targetStore);
      }

      if (window.RaigonSupabase && shop && branch) {
        await window.RaigonSupabase.addInvoice({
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
        window.RaigonStorage.syncStoreFromSupabase(targetStore);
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

  async deleteAttachedInvoice(invoiceId, invoiceNumber, storeName) {
    if (!window.RaigonSupabase) return;
    try {
      await window.RaigonSupabase.deleteInvoice(invoiceId);
      if (window.RaigonStorage) {
        window.RaigonStorage.syncStoreFromSupabase(storeName);
      }
      window.RaigonToast.show(`Removed invoice ${invoiceNumber}.`, 'info');
      this.renderView();
      if (window.RaigonDashboardView) window.RaigonDashboardView.render();
    } catch (err) {
      window.RaigonToast.show(`Failed to remove invoice: ${err.message || err}`, 'error');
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
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls') && !lower.endsWith('.csv')) {
      window.RaigonToast.show('Please upload an Excel (.xlsx, .xls) or .csv sales report file.', 'error');
      return;
    }

    try {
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

      const selectedBranch = window.RaigonSupabase
        ? window.RaigonSupabase.findBranchForStore(storeName)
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
      const shop = window.RaigonSupabase ? await window.RaigonSupabase.ensureLuluShopAndBranches() : null;

      for (const group of parsed.siteGroups) {
        const isDefaultSite = group.siteCode.trim().toLowerCase() === 'default';
        let branch = null;

        if (isDefaultSite) {
          branch = selectedBranch;
        } else if (group.siteName && window.RaigonSupabase) {
          // Prefer explicit Site Name (e.g. "Lulu Mall, Thiruvananthapuram") over legacy site_codes
          branch = window.RaigonSupabase.matchBranchByConsignee(group.siteName);
        }

        if (!branch && !isDefaultSite) {
          if (
            selectedBranch &&
            Array.isArray(selectedBranch.site_codes) &&
            selectedBranch.site_codes.some(c => String(c).trim().toLowerCase() === group.siteCode.trim().toLowerCase())
          ) {
            branch = selectedBranch;
          } else if (window.RaigonSupabase) {
            branch = window.RaigonSupabase.findBranchBySiteCode(group.siteCode);
          }
        }

        if (!branch && window.RaigonSupabase) {
          const mappedStoreName = await this.promptSiteCodeMapping(group.siteCode, group.siteName, storeName);
          if (!mappedStoreName) continue;
          branch = window.RaigonSupabase.findBranchForStore(mappedStoreName) ||
            await window.RaigonSupabase.addBranch(mappedStoreName, isDefaultSite ? [] : [group.siteCode]);
          if (branch && !isDefaultSite) {
            await window.RaigonSupabase.linkSiteCodeToBranch(branch.id, group.siteCode);
          }
        }

        if (!branch || !shop) continue;

        if (window.RaigonSupabase.isDuplicateReport(branch.id, parsed.fileHash)) {
          skippedDup++;
          continue;
        }

        await window.RaigonSupabase.addSalesReport({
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

        const branchStoreName = window.RaigonSupabase.getStoreDisplayName(branch);
        if (window.RaigonStorage) {
          window.RaigonStorage.syncStoreFromSupabase(branchStoreName);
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

  async deleteAttachedSalesReport(reportId, fileName, storeName) {
    if (!window.RaigonSupabase) return;
    try {
      await window.RaigonSupabase.deleteSalesReport(reportId);
      if (window.RaigonStorage) {
        window.RaigonStorage.syncStoreFromSupabase(storeName);
      }
      window.RaigonToast.show(`Removed sales report ${fileName}.`, 'info');
      this.renderView();
      if (window.RaigonDashboardView) window.RaigonDashboardView.render();
    } catch (err) {
      window.RaigonToast.show(`Failed to remove sales report: ${err.message || err}`, 'error');
    }
  }

  getAvailableStoreNames() {
    const names = new Set();
    if (window.RaigonStorage) {
      window.RaigonStorage.getStoreSummaries().forEach(s => names.add(s.storeName));
    }
    if (window.RaigonSupabase) {
      window.RaigonSupabase.getBranchesForLulu().forEach(b => {
        names.add(window.RaigonSupabase.getStoreDisplayName(b));
      });
    }
    if (names.size === 0) {
      ['Lulu Trivandrum', 'Lulu Kochi', 'Lulu Kottayam', 'Lulu Kozhikode'].forEach(n => names.add(n));
    }
    return Array.from(names);
  }

  // =========================================================================
  // 3. RECONCILED COMPARISON BUILDER (Aggregates all attached Invoices & Reports)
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
    const localState = this.getStoreState(storeName);

    const map = new Map();

    // Use Supabase attached invoices if present, else fallback to demo localState.pdfItems
    const pdfSourceItems = attachedInvoices.length > 0
      ? attachedInvoices.flatMap(inv => (inv.items || []).map(it => ({
          code: it.article_code,
          name: it.description,
          hsn: it.hsn || '',
          rate: Number(it.rate) || 0,
          qty: Number(it.quantity) || 0
        })))
      : localState.pdfItems;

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

    const excelSourceItems = attachedReports.length > 0
      ? attachedReports.flatMap(rep => (rep.items || []).map(it => ({
          code: it.article_code,
          name: it.description,
          soldQty: Number(it.quantity) || 0,
          salesAmount: Number(it.sales_amount) || 0
        })))
      : localState.excelItems;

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

    const rows = Array.from(map.values()).map(r => {
      const effectiveSold = r.sentQty > 0 ? Math.min(r.soldQty, r.sentQty) : r.soldQty;
      const balance = Math.max(0, r.sentQty - effectiveSold);
      const sellPct = r.sentQty > 0 ? Math.min(100, Math.round((effectiveSold / r.sentQty) * 100)) : 0;
      // Estimate sales amount from invoice rate if report didn't include a monetary column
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
    const totalBalance = rows.reduce((s, r) => s + r.balance, 0);
    const totalSales = rows.reduce((s, r) => s + r.salesAmount, 0);

    return {
      rows,
      totalSent,
      totalSold,
      totalBalance,
      totalSales,
      attachedInvoices,
      attachedReports
    };
  }

  exportComparisonCSV(storeName) {
    const { rows } = this.buildComparison(storeName);
    if (!rows.length) {
      window.RaigonToast.show('No comparison rows available to export.', 'warning');
      return;
    }
    const headers = ['Article Code', 'Description of Goods', 'Rate', 'Raigon PDF Sent', 'Lulu Excel Sold', 'Balance', 'Sales %', 'Sales Amount'];
    const csvRows = rows.map(r => [
      `"${r.code}"`,
      `"${r.name}"`,
      r.rate,
      r.sentQty,
      r.soldQty,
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
          <p class="page-subtitle">Tally <strong>Raigon Stock (PDF)</strong> against <strong>Lulu Sales (Excel)</strong> · Synced with Supabase</p>
        </div>
        <div class="compare-store-picker">
          <span class="compare-store-picker-label">
            <i class="fa-solid fa-store" style="color: #C89D3C;"></i> Select Store
          </span>
          <select id="compareStoreSelect" class="form-select font-semibold"
            onchange="window.RaigonCompare.selectStore(this.value)">
            ${storeNames.map(name => `
              <option value="${name}" ${name === this.selectedStore ? 'selected' : ''}>${name}</option>
            `).join('')}
          </select>
        </div>
      </div>

      ${this.renderSection(this.selectedStore)}
    `;

    if (window.RaigonSelect2) {
      window.RaigonSelect2.enhanceAll(container);
    }
  }

  // --- Render Section UI ---
  renderSection(selectedStore) {
    const safeStore = selectedStore.replace(/'/g, "\\'");
    const state = this.getStoreState(selectedStore);
    const summary = this.buildComparison(selectedStore);
    const { attachedInvoices, attachedReports } = summary;
    const hasInvoices = attachedInvoices.length > 0 || Boolean(state.pdfMeta);
    const hasReports = attachedReports.length > 0 || Boolean(state.excelMeta);
    const hasData = summary.rows.length > 0;
    const visibleRows = summary.rows;

    return `
      <section class="compare-section-card" id="storeCompareSection">
        <div class="compare-header">
          <div class="compare-title-group">
            <span class="lulu-title-pill" style="width: 42px; height: 42px;"><img src="${window.RaigonStorage ? window.RaigonStorage.getStoreLogo(selectedStore) : 'assets/images/lulu_logo.png'}" alt="${selectedStore}"></span>
            <div>
              <h3 class="compare-section-title">${selectedStore} — Dispatch vs Sales Tally</h3>
              <p class="compare-section-subtitle">Raigon stock dispatch vs Lulu Mall monthly sales analysis</p>
            </div>
          </div>

          <div class="compare-header-actions">
            <button type="button" class="btn btn-secondary btn-sm" onclick="window.RaigonCompare.loadSampleReports('${safeStore}')">
              <i class="fa-solid fa-wand-magic-sparkles"></i> Load Demo PDF &amp; Excel
            </button>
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

        <!-- 2-COLUMN FILE UPLOAD CARDS -->
        <div class="compare-upload-grid">
          <!-- LEFT: RAIGON STOCK REPORT (PDF) -->
          <div class="compare-upload-card compare-pdf-card ${hasInvoices ? 'has-file' : ''}"
            onclick="document.getElementById('comparePdfInput').click()"
            ondragover="event.preventDefault(); this.classList.add('drag-over');"
            ondragleave="this.classList.remove('drag-over');"
            ondrop="event.preventDefault(); this.classList.remove('drag-over'); window.RaigonCompare.handlePdfUpload('${safeStore}', event.dataTransfer.files);">
            <div class="compare-upload-icon pdf-icon">
              <i class="fa-solid fa-file-pdf"></i>
            </div>
            <div class="compare-upload-info">
              <div class="compare-upload-badge-row">
                <span class="compare-source-tag tag-pdf">RAIGON DISPATCH</span>
                ${hasInvoices ? `<span class="compare-status-tag ok"><i class="fa-solid fa-circle-check"></i> ${attachedInvoices.length > 0 ? `${attachedInvoices.length} Invoice(s)` : 'Loaded'}</span>` : ''}
              </div>
              <h4 class="compare-upload-title">Raigon Invoice (PDF)</h4>
              ${attachedInvoices.length > 0 ? `
                <p class="compare-file-meta"><strong>${attachedInvoices.length} attached</strong> • ${summary.totalSent} pcs total dispatched</p>
              ` : state.pdfMeta ? `
                <p class="compare-file-meta"><strong>${state.pdfMeta.fileName}</strong> • ${state.pdfMeta.fileSize} • ${state.pdfItems.length} items (${summary.totalSent} Sent)</p>
              ` : `
                <p class="compare-upload-desc">Drag &amp; drop or click to attach dispatch invoice (.pdf)</p>
              `}
            </div>
            <button type="button" class="btn btn-sm compare-browse-btn"
              onclick="event.stopPropagation(); document.getElementById('comparePdfInput').click()">
              <i class="fa-solid fa-plus"></i> Attach PDF
            </button>
            <input type="file" id="comparePdfInput" accept=".pdf,application/pdf" style="display: none;"
              onchange="window.RaigonCompare.handlePdfUpload('${safeStore}', this.files); this.value='';">
          </div>

          <!-- RIGHT: LULU SALES REPORT (EXCEL) -->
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
                ${hasReports ? `<span class="compare-status-tag ok"><i class="fa-solid fa-circle-check"></i> ${attachedReports.length > 0 ? `${attachedReports.length} Report(s)` : 'Loaded'}</span>` : ''}
              </div>
              <h4 class="compare-upload-title">Lulu Sales Report (Excel / CSV)</h4>
              ${attachedReports.length > 0 ? `
                <p class="compare-file-meta"><strong>${attachedReports.length} attached</strong> • ${summary.totalSold} pcs total sold</p>
              ` : state.excelMeta ? `
                <p class="compare-file-meta"><strong>${state.excelMeta.fileName}</strong> • ${state.excelMeta.fileSize} • ${state.excelItems.length} rows (${summary.totalSold} Sold)</p>
              ` : `
                <p class="compare-upload-desc">Drag &amp; drop or click to attach Excel / CSV (.xlsx, .xls, .csv)</p>
              `}
            </div>
            <button type="button" class="btn btn-sm compare-browse-btn"
              onclick="event.stopPropagation(); document.getElementById('compareExcelInput').click()">
              <i class="fa-solid fa-plus"></i> Attach Excel
            </button>
            <input type="file" id="compareExcelInput" accept=".xlsx,.xls,.csv" style="display: none;"
              onchange="window.RaigonCompare.handleExcelUpload('${safeStore}', this.files); this.value='';">
          </div>
        </div>

        ${(attachedInvoices.length > 0 || attachedReports.length > 0) ? `
          <div class="compare-attached-files-grid">
            <div class="compare-attached-col">
              <div class="compare-attached-col-title"><i class="fa-solid fa-file-invoice" style="color: #EA5455;"></i> Attached Invoices (${attachedInvoices.length})</div>
              ${attachedInvoices.length === 0 ? `<p class="text-xs text-muted">No invoices attached yet.</p>` : attachedInvoices.map(inv => `
                <div class="compare-attached-chip">
                  <div class="compare-attached-chip-info">
                    <strong>${inv.invoice_number}</strong>
                    <span>${inv.invoice_date || 'No date'}${inv.po_number ? ` · PO ${inv.po_number}` : ''} · ${inv.total_qty} pcs</span>
                  </div>
                  <button type="button" class="compare-chip-del" title="Remove ${inv.invoice_number}"
                    onclick="window.RaigonCompare.deleteAttachedInvoice('${inv.id}', '${String(inv.invoice_number).replace(/'/g, "\\'")}', '${safeStore}')">
                    <i class="fa-solid fa-trash-can"></i>
                  </button>
                </div>
              `).join('')}
            </div>

            <div class="compare-attached-col">
              <div class="compare-attached-col-title"><i class="fa-solid fa-file-csv" style="color: #28C76F;"></i> Attached Sales Reports (${attachedReports.length})</div>
              ${attachedReports.length === 0 ? `<p class="text-xs text-muted">No sales reports attached yet.</p>` : attachedReports.map(rep => `
                <div class="compare-attached-chip">
                  <div class="compare-attached-chip-info">
                    <strong>${rep.file_name}</strong>
                    <span>${rep.site_code && rep.site_code !== 'default' ? `Site ${rep.site_code} · ` : ''}${rep.date_range_start ? `${rep.date_range_start}${rep.date_range_end && rep.date_range_end !== rep.date_range_start ? ` – ${rep.date_range_end}` : ''} · ` : ''}${rep.total_sold_qty} pcs sold</span>
                  </div>
                  <button type="button" class="compare-chip-del" title="Remove ${rep.file_name}"
                    onclick="window.RaigonCompare.deleteAttachedSalesReport('${rep.id}', '${String(rep.file_name).replace(/'/g, "\\'")}', '${safeStore}')">
                    <i class="fa-solid fa-trash-can"></i>
                  </button>
                </div>
              `).join('')}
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
                <span>In Store Inventory</span>
                <span class="compare-kpi-chip" style="background: rgba(212, 191, 138, 0.2); color: #9A741B;">${100 - overallPct}% Left</span>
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
                  <th>Raigon PDF (Sent)</th>
                  <th>Lulu Excel (Sold)</th>
                  <th>Balance</th>
                  <th>Sales %</th>
                  <th>Sales (₹)</th>
                </tr>
              </thead>
              <tbody>
                ${visibleRows.length === 0 ? `
                  <tr>
                    <td colspan="8" style="text-align: center; padding: 24px; color: var(--text-muted);">
                      No items found in uploaded reports.
                    </td>
                  </tr>
                ` : visibleRows.map(r => {
          const barColor = r.sellPct >= 75 ? '#28C76F' : '#C89D3C';
          const balColor = r.balance === 0 ? '#EA5455' : (r.balance <= 3 ? '#FF9F43' : 'var(--text-primary)');
          return `
                    <tr>
                      <td class="font-bold text-primary">${r.code}</td>
                      <td>
                        <div class="font-semibold">${r.name}</div>
                        ${r.hsn ? `<div class="text-xs text-muted">HSN: ${r.hsn}</div>` : ''}
                      </td>
                      <td class="font-medium">${r.rate > 0 ? `₹${r.rate.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}</td>
                      <td class="font-bold">${r.sentQty} <span class="text-xs text-muted">nos</span></td>
                      <td class="font-bold" style="color: #28C76F;">${r.soldQty} <span class="text-xs text-muted">nos</span></td>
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
            <p>Attach <strong>Raigon Invoice PDF</strong> and <strong>Lulu Sales Excel / CSV</strong> above—or click <strong>Load Demo PDF &amp; Excel</strong> to preview the comparison.</p>
          </div>
        `}
      </section>
    `;
  }
}

window.RaigonCompare = new ReportCompareManager();
