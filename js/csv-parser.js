(function (globalScope) {
  'use strict';

  const MONTH_MAP = {
    jan: 1, january: 1,
    feb: 2, february: 2,
    mar: 3, march: 3,
    apr: 4, april: 4,
    may: 5,
    jun: 6, june: 6,
    jul: 7, july: 7,
    aug: 8, august: 8,
    sep: 9, sept: 9, september: 9,
    oct: 10, october: 10,
    nov: 11, november: 11,
    dec: 12, december: 12
  };

  const MONTH_NAMES = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
  ];

  // Descriptors that strongly indicate a credit, refund, deposit, or CC payment
  const CREDIT_OR_PAYMENT_PATTERNS = [
    /\bpayment\s*[-–—]?\s*thank\s*you\b/i,
    /\bthank\s*you\b.*\bpayment\b/i,
    /\bautopay\s+payment\b/i,
    /\bonline\s+(?:banking\s+)?payment\b/i,
    /\bbill\s+payment\b/i,
    /\bcredit\s*card\s*(?:bill\s*)?payment\b/i,
    /\b(?:visa|mastercard|mc|amex)\s+(?:bill\s+)?payment\b/i,
    /\bpayment\s*[-–—]?\s*(?:visa|mastercard|mc|amex)\b/i,
    /\bmb-credit\s*card\b/i,
    /\bdirect\s+deposit\b/i,
    /\bpayroll\b/i,
    /\brefund\b/i,
    /\bcredit\s+(?:memo|adjustment|voucher|rebate)\b/i,
    /\bcash\s*back\b/i,
    /\brebate\b/i,
    /\binterest\s+(?:paid|earned|credit)\b/i,
    /\be-?transfer\s+received\b/i,
    /\binterac\s+e-?transfer\s+received\b/i,
    /\btransfer\s+from\b/i,
    /\bdeposit\b/i,
    /\breversal\b/i
  ];

  // Descriptors that should always be excluded as non-expense transfers / CC payments
  const NON_EXPENSE_TRANSFER_PATTERNS = [
    /\bpayment\s*[-–—]?\s*thank\s*you\b/i,
    /\bthank\s*you\b.*\bpayment\b/i,
    /\bcredit\s*card\s*(?:bill\s*)?payment\b/i,
    /\b(?:td|rbc|cibc|bmo|scotiabank|chase|citi|capital\s*one|amex)\s+(?:visa|mastercard|mc|credit\s*card|card)?\s*payment\b/i,
    /\b(?:visa|mastercard|mc|amex)\s+(?:bill\s+)?payment\b/i,
    /\bpayment\s*[-–—]?\s*(?:visa|mastercard|mc|amex)\b/i,
    /\bmb-credit\s*card\b/i,
    /\bautopay\s+payment\s+received\b/i,
    /\bpayment\s+received\b/i,
    /\brefund\b/i,
    /\bcredit\s+adjustment\b/i,
    /\bcash\s*back\b/i,
    /\bdirect\s+deposit\b/i,
    /\bpayroll\b/i,
    /\binterac\s+e-?transfer\b/i,
    /\be-?transfer\b/i,
    /\b(?:online\s+banking\s+|internal\s+|account\s+)?transfer\s+(?:to|from)\b/i,
    /\batm\s+(?:withdrawal|deposit)\b/i,
    /\bopening\s+balance\b/i,
    /\bclosing\s+balance\b/i
  ];

  // Common merchant tokens used only as a tie-breaker for sign convention detection
  const EXPENSE_CLUE_PATTERNS = [
    /\b(?:netflix|spotify|apple\.com|google|amazon|amzn|youtube|disney|hulu|openai|chatgpt|claude|github|adobe|microsoft|dropbox|icloud|rogers|bell|telus|fido|verizon|at&t|t-mobile|xfinity|goodlife|planet\s*fitness|equinox|starbucks|tim\s*hortons|walmart|costco|uber|lyft|doordash|loblaws|shoppers|shell|esso|petro|mcdonald|target|ikea|best\s*buy)\b/i
  ];

  /**
   * RFC-4180 compliant CSV parser supporting UTF-8 BOM, quoted fields,
   * embedded commas/newlines, escaped double quotes, and empty-row skipping.
   */
  function parseCsvRows(text) {
    if (typeof text !== 'string' || !text.length) return [];
    const cleaned = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      const next = cleaned[i + 1];

      if (inQuotes) {
        if (ch === '"') {
          if (next === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else {
        if (ch === '"' && field.trim() === '') {
          field = '';
          inQuotes = true;
        } else if (ch === ',') {
          row.push(field);
          field = '';
        } else if (ch === '\r') {
          if (next === '\n') i++;
          row.push(field);
          if (row.some((c) => c.trim() !== '')) rows.push(row);
          row = [];
          field = '';
        } else if (ch === '\n') {
          row.push(field);
          if (row.some((c) => c.trim() !== '')) rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }

    row.push(field);
    if (row.some((c) => c.trim() !== '')) {
      rows.push(row);
    }

    return rows;
  }

  function expandYear(yearNum) {
    if (yearNum >= 100) return yearNum;
    return yearNum >= 70 ? 1900 + yearNum : 2000 + yearNum;
  }

  function buildValidatedDate(year, month, day) {
    if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    const utcMs = Date.UTC(year, month - 1, day);
    const d = new Date(utcMs);
    if (
      d.getUTCFullYear() !== year ||
      d.getUTCMonth() !== month - 1 ||
      d.getUTCDate() !== day
    ) {
      return null;
    }
    const iso =
      String(year).padStart(4, '0') +
      '-' +
      String(month).padStart(2, '0') +
      '-' +
      String(day).padStart(2, '0');
    return { iso, timestamp: utcMs, year, month, day };
  }

  /**
   * Parse a single date cell into canonical { iso: 'YYYY-MM-DD', timestamp } or null.
   * `slashOrder` is 'MDY' (default) or 'DMY' for ambiguous XX/YY/ZZZZ strings.
   */
  function parseDateValue(raw, slashOrder) {
    if (typeof raw !== 'string') return null;
    let s = raw.trim();
    if (!s) return null;

    // Strip optional trailing time component (e.g., "2026-01-15T14:22:00Z" or "01/15/2026 09:30:00")
    s = s.replace(/[T\s]+\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2}|\s*(?:AM|PM))?$/i, '').trim();

    // 1. YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (m) {
      return buildValidatedDate(parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10));
    }

    // 2. MM/DD/YYYY or DD/MM/YYYY (also supports - or . separators and 2-digit year)
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
    if (m) {
      const a = parseInt(m[1], 10);
      const b = parseInt(m[2], 10);
      const y = expandYear(parseInt(m[3], 10));

      if (a > 12 && b <= 12) {
        return buildValidatedDate(y, b, a);
      }
      if (b > 12 && a <= 12) {
        return buildValidatedDate(y, a, b);
      }
      if (slashOrder === 'DMY') {
        return buildValidatedDate(y, b, a) || buildValidatedDate(y, a, b);
      }
      return buildValidatedDate(y, a, b) || buildValidatedDate(y, b, a);
    }

    // 3. MMM DD, YYYY or MMMM DD YYYY (e.g. "Jan 15, 2026", "February 3 2026")
    m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{2}|\d{4})$/);
    if (m) {
      const month = MONTH_MAP[m[1].toLowerCase()];
      if (month) {
        return buildValidatedDate(expandYear(parseInt(m[3], 10)), month, parseInt(m[2], 10));
      }
    }

    // 4. DD-MMM-YYYY or DD MMM YYYY (e.g. "15-Jan-2026", "5 Feb 2026", "15-Jan-26")
    m = s.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,9})\.?[\s,-]+(\d{2}|\d{4})$/);
    if (m) {
      const month = MONTH_MAP[m[2].toLowerCase()];
      if (month) {
        return buildValidatedDate(expandYear(parseInt(m[3], 10)), month, parseInt(m[1], 10));
      }
    }

    return null;
  }

  /**
   * Scan all date cells in a CSV to detect whether ambiguous XX/YY/ZZZZ dates
   * use MDY or DMY ordering.
   */
  function detectSlashDateOrder(rows, startRow, dateIdx) {
    let dmyVotes = 0;
    let mdyVotes = 0;

    for (let i = startRow; i < rows.length; i++) {
      const cell = (rows[i][dateIdx] || '').trim();
      const m = cell.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
      if (!m) continue;
      const a = parseInt(m[1], 10);
      const b = parseInt(m[2], 10);
      if (a > 12 && b <= 12) dmyVotes++;
      else if (b > 12 && a <= 12) mdyVotes++;
    }

    if (dmyVotes > mdyVotes) return 'DMY';
    return 'MDY';
  }

  function formatDisplayDate(isoDate) {
    if (typeof isoDate !== 'string') return '';
    const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return isoDate;
    const year = parseInt(m[1], 10);
    const monthIdx = parseInt(m[2], 10) - 1;
    const day = parseInt(m[3], 10);
    if (monthIdx < 0 || monthIdx > 11) return isoDate;
    return MONTH_NAMES[monthIdx] + ' ' + day + ', ' + year;
  }

  /**
   * Safely parse numeric amount cells.
   * Returns a finite signed number, or null for empty/malformed cells ('-', 'N/A', etc.).
   */
  function parseAmountCell(raw) {
    if (typeof raw !== 'string') return null;
    let s = raw.trim();
    if (!s) return null;

    // Explicit non-numeric placeholders
    if (/^(?:-|—|–|--+|n\/?a|null|none|\.{1,3})$/i.test(s)) return null;

    let negative = false;

    // Accounting parentheses e.g. ($12.99) or (12.99)
    if (s.startsWith('(') && s.endsWith(')')) {
      negative = true;
      s = s.slice(1, -1).trim();
    }

    // Trailing CR / DR markers
    let suffixMarker = null;
    const markerMatch = s.match(/\s+(CR|DR)$/i);
    if (markerMatch) {
      suffixMarker = markerMatch[1].toUpperCase();
      s = s.slice(0, markerMatch.index).trim();
    }

    // Strip common currency codes and symbols
    s = s.replace(/^(?:CAD|USD|EUR|GBP|AUD|NZD|CHF)\s*/i, '');
    s = s.replace(/\s*(?:CAD|USD|EUR|GBP|AUD|NZD|CHF)$/i, '');
    s = s.replace(/[$€£¥]/g, '').trim();

    // Handle trailing minus (e.g. "15.99-")
    if (s.endsWith('-') && !s.startsWith('-')) {
      negative = !negative;
      s = s.slice(0, -1).trim();
    }

    // Handle leading minus/plus
    if (s.startsWith('-')) {
      negative = !negative;
      s = s.slice(1).trim();
    } else if (s.startsWith('+')) {
      s = s.slice(1).trim();
    }

    // Remove thousands commas (only valid comma-grouped or plain decimals)
    if (!/^\d{1,3}(?:,\d{3})*(?:\.\d+)?$|^\d+(?:\.\d+)?$|^\.\d+$/.test(s)) {
      return null;
    }

    const num = parseFloat(s.replace(/,/g, ''));
    if (!Number.isFinite(num)) return null;

    let signed = negative ? -Math.abs(num) : Math.abs(num);
    if (suffixMarker === 'CR' && signed > 0) signed = -signed;
    return signed;
  }

  function looksLikeHeaderRow(row) {
    const headerKeywordRe =
      /\b(?:date|posted|posting|trans(?:action)?|desc(?:ription)?|merchant|payee|memo|details|particulars|narrative|vendor|debit|credit|withdrawal|deposit|outflow|inflow|amount|balance|type|category|card)\b/i;

    let keywordHits = 0;
    let dateHits = 0;
    let numericHits = 0;

    for (let i = 0; i < row.length; i++) {
      const cell = (row[i] || '').trim();
      if (!cell) continue;
      if (headerKeywordRe.test(cell)) keywordHits++;
      if (parseDateValue(cell, 'MDY')) dateHits++;
      if (parseAmountCell(cell) !== null) numericHits++;
    }

    // If the row contains actual dates and amounts with no header keywords, it's data (headerless)
    if (dateHits > 0 && keywordHits === 0) return false;
    if (keywordHits >= 2) return true;
    if (keywordHits === 1 && dateHits === 0 && numericHits === 0) return true;
    return false;
  }

  function findColumnIndex(headers, patterns) {
    for (let p = 0; p < patterns.length; p++) {
      const re = patterns[p];
      for (let i = 0; i < headers.length; i++) {
        if (re.test(headers[i])) return i;
      }
    }
    return -1;
  }

  function inferHeaderlessSchema(rows) {
    const sample = rows.slice(0, Math.min(rows.length, 25));
    const maxCols = sample.reduce((m, r) => Math.max(m, r.length), 0);

    // Find date column (usually 0)
    let dateIdx = -1;
    let bestDateHits = 0;
    for (let c = 0; c < maxCols; c++) {
      let hits = 0;
      for (let r = 0; r < sample.length; r++) {
        if (parseDateValue(sample[r][c] || '', 'MDY')) hits++;
      }
      if (hits > bestDateHits) {
        bestDateHits = hits;
        dateIdx = c;
      }
    }
    if (dateIdx === -1) return null;

    // Find description column: highest count of non-date, non-numeric text cells
    let descIdx = -1;
    let bestTextHits = 0;
    for (let c = 0; c < maxCols; c++) {
      if (c === dateIdx) continue;
      let hits = 0;
      for (let r = 0; r < sample.length; r++) {
        const val = (sample[r][c] || '').trim();
        if (!val) continue;
        if (parseAmountCell(val) === null && !parseDateValue(val, 'MDY') && /[A-Za-z]/.test(val)) {
          hits++;
        }
      }
      if (hits > bestTextHits) {
        bestTextHits = hits;
        descIdx = c;
      }
    }
    if (descIdx === -1) descIdx = dateIdx === 0 ? 1 : 0;

    // Remaining numeric columns
    const numericCols = [];
    for (let c = 0; c < maxCols; c++) {
      if (c === dateIdx || c === descIdx) continue;
      let numCount = 0;
      for (let r = 0; r < sample.length; r++) {
        if (parseAmountCell(sample[r][c] || '') !== null) numCount++;
      }
      if (numCount > 0) numericCols.push({ idx: c, count: numCount });
    }

    if (numericCols.length === 0) return null;

    // Standard TD/CIBC headerless format: date, description, debit, credit[, balance]
    if (numericCols.length >= 2) {
      const colA = numericCols[0].idx;
      const colB = numericCols[1].idx;
      let mutuallyExclusiveRows = 0;
      let bothPopulatedRows = 0;

      for (let r = 0; r < sample.length; r++) {
        const a = parseAmountCell(sample[r][colA] || '');
        const b = parseAmountCell(sample[r][colB] || '');
        const aHas = a !== null && a !== 0;
        const bHas = b !== null && b !== 0;
        if (aHas && bHas) bothPopulatedRows++;
        else if (aHas || bHas) mutuallyExclusiveRows++;
      }

      if (numericCols.length >= 3 || mutuallyExclusiveRows > bothPopulatedRows) {
        return {
          dateIdx,
          descIdx,
          debitIdx: colA,
          creditIdx: colB,
          amountIdx: -1,
          typeIdx: -1,
          hasHeader: false
        };
      }
    }

    // Single amount column (+ optional running balance in col 3)
    return {
      dateIdx,
      descIdx,
      debitIdx: -1,
      creditIdx: -1,
      amountIdx: numericCols[0].idx,
      typeIdx: -1,
      hasHeader: false
    };
  }

  function detectSchema(rows) {
    if (!rows.length) return null;

    if (looksLikeHeaderRow(rows[0])) {
      const headers = rows[0].map((h) => h.trim().toLowerCase());

      const dateIdx = findColumnIndex(headers, [
        /^(?:trans(?:action)?\s*)?date$/,
        /^posted\s*date$/,
        /^posting\s*date$/,
        /\bdate\b/
      ]);
      const descIdx = findColumnIndex(headers, [
        /^desc(?:ription)?$/,
        /^merchant(?:\s*name)?$/,
        /^payee$/,
        /^name$/,
        /desc|merchant|payee|memo|details|particulars|narrative|vendor/
      ]);
      const debitIdx = findColumnIndex(headers, [
        /\b(?:debit|withdrawal|outflow|spent|paid\s*out|money\s*out)\b/
      ]);
      const creditIdx = findColumnIndex(headers, [
        /\b(?:credit|deposit|inflow|received|paid\s*in|money\s*in)\b/
      ]);
      const amountIdx = findColumnIndex(headers, [
        /^amount$/,
        /\bamount\b/,
        /\b(?:cad|usd|value|total)\b/
      ]);
      const typeIdx = findColumnIndex(headers, [
        /^(?:trans(?:action)?\s*)?type$/,
        /^dr\/cr$/,
        /^d\/c$/,
        /^debit\/credit$/
      ]);

      const resolvedDate = dateIdx !== -1 ? dateIdx : 0;
      const resolvedDesc = descIdx !== -1 ? descIdx : (resolvedDate === 0 ? 1 : 0);

      // Avoid treating a single "Debit/Credit" type column as both debit & credit amounts
      const cleanDebitIdx = debitIdx !== -1 && debitIdx !== typeIdx ? debitIdx : -1;
      const cleanCreditIdx = creditIdx !== -1 && creditIdx !== typeIdx ? creditIdx : -1;

      return {
        dateIdx: resolvedDate,
        descIdx: resolvedDesc,
        debitIdx: cleanDebitIdx,
        creditIdx: cleanCreditIdx,
        amountIdx: amountIdx !== -1 && amountIdx !== cleanDebitIdx && amountIdx !== cleanCreditIdx ? amountIdx : -1,
        typeIdx,
        hasHeader: true
      };
    }

    return inferHeaderlessSchema(rows);
  }

  function matchesAny(text, patterns) {
    for (let i = 0; i < patterns.length; i++) {
      if (patterns[i].test(text)) return true;
    }
    return false;
  }

  /**
   * Detect whether expenses in a single Amount column are negative or positive.
   * Returns -1 if negative values are expenses, or +1 if positive values are expenses.
   */
  function detectAmountExpenseSign(rawEntries) {
    let negCount = 0;
    let posCount = 0;
    let negExpenseScore = 0;
    let posExpenseScore = 0;

    for (let i = 0; i < rawEntries.length; i++) {
      const { desc, amount } = rawEntries[i];
      if (amount === 0) continue;

      const isNeg = amount < 0;
      if (isNeg) negCount++;
      else posCount++;

      // Credit / payment / deposit descriptors should carry the OPPOSITE sign of expenses
      if (matchesAny(desc, CREDIT_OR_PAYMENT_PATTERNS)) {
        if (isNeg) posExpenseScore += 4;
        else negExpenseScore += 4;
      }

      // Known consumer merchants should carry the SAME sign as expenses
      if (matchesAny(desc, EXPENSE_CLUE_PATTERNS)) {
        if (isNeg) negExpenseScore += 2;
        else posExpenseScore += 2;
      }
    }

    if (negCount === 0) return 1;
    if (posCount === 0) return -1;

    if (negExpenseScore !== posExpenseScore) {
      return negExpenseScore > posExpenseScore ? -1 : 1;
    }

    // Fallback when both signs appear with no descriptor clues:
    // In bank/card statements, expenses typically outnumber credits/payments.
    return negCount >= posCount ? -1 : 1;
  }

  /**
   * Extract normalized expense transactions from a single CSV string.
   * Excludes refunds, credits, deposits, and credit-card bill payments.
   */
  function parseTransactions(csvText, sourceFile) {
    const rows = parseCsvRows(csvText);
    if (!rows.length) return [];

    const schema = detectSchema(rows);
    if (!schema) return [];

    const startRow = schema.hasHeader ? 1 : 0;
    if (rows.length <= startRow) return [];

    const slashOrder = detectSlashDateOrder(rows, startRow, schema.dateIdx);
    const hasSeparateDebit = schema.debitIdx !== -1;

    // Mode 1: Separate Debit / Credit columns
    if (hasSeparateDebit) {
      const debitRows = [];
      let posDebitCount = 0;
      let negDebitCount = 0;

      for (let i = startRow; i < rows.length; i++) {
        const r = rows[i];
        const dateObj = parseDateValue(r[schema.dateIdx] || '', slashOrder);
        const desc = (r[schema.descIdx] || '').trim();
        if (!dateObj || !desc) continue;

        const debitVal = parseAmountCell(r[schema.debitIdx] || '');
        const creditVal = schema.creditIdx !== -1 ? parseAmountCell(r[schema.creditIdx] || '') : null;

        // If debit is missing or zero, it's a credit/deposit/non-expense row
        if (debitVal === null || debitVal === 0) continue;
        // If both debit and credit somehow exist and credit dominates, skip
        if (creditVal !== null && creditVal !== 0 && Math.abs(creditVal) >= Math.abs(debitVal)) continue;

        if (debitVal > 0) posDebitCount++;
        else negDebitCount++;

        debitRows.push({ dateObj, desc, debitVal });
      }

      // Most banks put positive numbers in Debit; some put negative numbers in Debit.
      const debitSign = negDebitCount > posDebitCount ? -1 : 1;
      const transactions = [];

      for (let i = 0; i < debitRows.length; i++) {
        const item = debitRows[i];
        // Skip opposite-sign entries inside a debit column (reversals/refunds)
        if ((debitSign === 1 && item.debitVal <= 0) || (debitSign === -1 && item.debitVal >= 0)) {
          continue;
        }
        if (matchesAny(item.desc, NON_EXPENSE_TRANSFER_PATTERNS)) {
          continue;
        }

        const amount = Math.round(Math.abs(item.debitVal) * 100) / 100;
        if (amount <= 0) continue;

        transactions.push({
          date: item.dateObj.iso,
          timestamp: item.dateObj.timestamp,
          merchant: item.desc,
          amount,
          sourceFile: sourceFile || ''
        });
      }

      return transactions;
    }

    // Mode 2: Single Amount column (+ optional Type/DR-CR column)
    if (schema.amountIdx === -1) return [];

    const rawEntries = [];
    for (let i = startRow; i < rows.length; i++) {
      const r = rows[i];
      const dateObj = parseDateValue(r[schema.dateIdx] || '', slashOrder);
      const desc = (r[schema.descIdx] || '').trim();
      if (!dateObj || !desc) continue;

      const amt = parseAmountCell(r[schema.amountIdx] || '');
      if (amt === null || amt === 0) continue;

      const typeCell = schema.typeIdx !== -1 ? (r[schema.typeIdx] || '').trim().toLowerCase() : '';
      rawEntries.push({ dateObj, desc, amount: amt, typeCell });
    }

    if (!rawEntries.length) return [];

    const hasExplicitType =
      schema.typeIdx !== -1 &&
      rawEntries.some((e) => /\b(?:debit|credit|dr|cr|withdrawal|deposit|charge|refund)\b/i.test(e.typeCell));

    const expenseSign = hasExplicitType ? 0 : detectAmountExpenseSign(rawEntries);
    const transactions = [];

    for (let i = 0; i < rawEntries.length; i++) {
      const entry = rawEntries[i];

      if (hasExplicitType) {
        if (/\b(?:credit|cr|deposit|inflow|refund|payment\s*received)\b/i.test(entry.typeCell)) {
          continue;
        }
      } else {
        // Keep only entries matching the detected expense sign
        if (expenseSign === -1 && entry.amount > 0) continue;
        if (expenseSign === 1 && entry.amount < 0) continue;
      }

      if (matchesAny(entry.desc, NON_EXPENSE_TRANSFER_PATTERNS)) {
        continue;
      }

      const amount = Math.round(Math.abs(entry.amount) * 100) / 100;
      if (amount <= 0) continue;

      transactions.push({
        date: entry.dateObj.iso,
        timestamp: entry.dateObj.timestamp,
        merchant: entry.desc,
        amount,
        sourceFile: sourceFile || ''
      });
    }

    return transactions;
  }

  const CsvParser = {
    parseCsvRows,
    parseDateValue,
    detectSlashDateOrder,
    formatDisplayDate,
    parseAmountCell,
    parseTransactions
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CsvParser;
  }
  globalScope.Trace = globalScope.Trace || {};
  globalScope.Trace.CsvParser = CsvParser;
})(typeof window !== 'undefined' ? window : globalThis);
