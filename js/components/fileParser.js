/* ==========================================================================
   Raigon Arts Management System - Shared PDF, Excel & CSV File Parser
   Unified text/row extraction for Ledger Auto-Fill, Report Compare & Catalog Import
   ========================================================================== */

class FileParserHelper {
  async extractPdfLines(file) {
    if (!window.pdfjsLib || !file) return [];
    if (!window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }

    const buffer = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
    const lines = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const lineMap = new Map();

      content.items.forEach(item => {
        const y = Math.round(item.transform[5] / 4) * 4;
        if (!lineMap.has(y)) lineMap.set(y, []);
        lineMap.get(y).push({ x: item.transform[4], str: item.str });
      });

      Array.from(lineMap.keys())
        .sort((a, b) => b - a)
        .forEach(y => {
          const lineStr = lineMap.get(y)
            .sort((a, b) => a.x - b.x)
            .map(part => part.str)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (lineStr) lines.push(lineStr);
        });
    }

    return lines;
  }

  parseCsvObjects(text) {
    const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) return [];
    const splitLine = (line) => line.split(',').map(cell => cell.replace(/^"|"$/g, '').trim());
    const headers = splitLine(lines[0]);
    return lines.slice(1).map(line => {
      const cols = splitLine(line);
      const obj = {};
      headers.forEach((h, i) => {
        obj[h] = cols[i] || '';
      });
      return obj;
    });
  }

  async extractSpreadsheetRows(file, requireQtyHeader = true) {
    if (!file) return [];
    const lower = file.name.toLowerCase();

    if (window.XLSX && !lower.endsWith('.csv')) {
      const buffer = await file.arrayBuffer();
      const wb = window.XLSX.read(buffer, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const matrix = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

      let headerRowIdx = 0;
      for (let r = 0; r < Math.min(10, matrix.length); r++) {
        const joined = matrix[r].map(c => String(c || '').toLowerCase()).join(' ');
        const hasIdCol = joined.includes('code') || joined.includes('sku') || joined.includes('item')
          || joined.includes('product') || joined.includes('article') || joined.includes('description');
        const hasQtyCol = joined.includes('qty') || joined.includes('sold') || joined.includes('dispatch')
          || joined.includes('return') || joined.includes('damage') || joined.includes('nos');
        if (hasIdCol && (!requireQtyHeader || hasQtyCol)) {
          headerRowIdx = r;
          break;
        }
      }

      return window.XLSX.utils.sheet_to_json(ws, { range: headerRowIdx, defval: '' });
    }

    if (window.XLSX && lower.endsWith('.csv')) {
      const buffer = await file.arrayBuffer();
      const wb = window.XLSX.read(buffer, { type: 'array' });
      return window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
    }

    if (lower.endsWith('.csv')) {
      const text = await file.text();
      return this.parseCsvObjects(text);
    }

    return [];
  }

  findField(row, patterns) {
    const entries = Object.entries(row || {});
    for (const p of patterns) {
      for (const [k, v] of entries) {
        const norm = String(k || '').toLowerCase().trim();
        if (norm.includes(p)) return v;
      }
    }
    return '';
  }
}

window.RaigonFileParser = new FileParserHelper();
