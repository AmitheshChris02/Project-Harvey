// Extracts invoice fields from PDF text using labelled lines. Uncertain or missing fields are
// reported as issues for the supplier to review; nothing extracted is trusted without review.
import type { ExtractedInvoice, ExtractorPort } from '../../ports/intake.ports';
import { isDateOnly } from '../../lib/time';

import { extractPdfText } from '../../lib/pdf/text';

/** Falls back to pdf.js (via pdf-parse) for PDFs the stream walker cannot read. */
async function pdfJsText(pdf: Buffer): Promise<string> {
  // pdf-parse's index.js runs a debug self-test when required directly; load the library file.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (data: Buffer) => Promise<{ text: string }>;
  return (await pdfParse(pdf)).text;
}

const LABELS: Record<string, RegExp> = {
  documentNumber: /Invoice\s*(?:Number|No\.?)\s*[:#]\s*(.+)/i,
  supplierName: /Supplier\s*:\s*(.+)/i,
  buyerName: /Buyer\s*:\s*(.+)/i,
  issueDate: /Invoice\s*Date\s*:\s*(.+)/i,
  dueDate: /Due\s*Date\s*:\s*(.+)/i,
  amount: /Amount\s*:\s*(.+)/i,
  financialYear: /Financial\s*Year\s*:\s*(.+)/i,
};

/** Accepts YYYY-MM-DD or DD/MM/YYYY and returns YYYY-MM-DD. */
export function normalizeDate(value: string): string | null {
  const trimmed = value.trim();
  if (isDateOnly(trimmed)) return trimmed;
  const match = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(trimmed);
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  return isDateOnly(iso) ? iso : null;
}

/** Parses "INR 72,50,000.00" or "₹72,50,000" into currency and paise. */
export function parseAmount(value: string): { currency: string; minor: string } | null {
  const match = /^(?:(INR|USD|EUR)|₹|Rs\.?)?\s*([\d,]+)(?:\.(\d{1,2}))?$/i.exec(value.trim());
  if (!match) return null;
  const whole = match[2].replace(/,/g, '');
  if (!/^\d+$/.test(whole)) return null;
  const fraction = (match[3] ?? '').padEnd(2, '0');
  const minor = BigInt(whole) * 100n + BigInt(fraction || '0');
  if (minor <= 0n) return null;
  return { currency: (match[1] ?? 'INR').toUpperCase(), minor: minor.toString() };
}

/** Indian financial year (April–March) for an invoice date, e.g. 2026-11-01 → 2026-27. */
export function financialYearFor(date: string): string {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const start = month >= 4 ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export class PdfTextExtractor implements ExtractorPort {
  async extractInvoice(pdf: Buffer): Promise<ExtractedInvoice> {
    let text = extractPdfText(pdf);
    if (!text.trim()) {
      try {
        text = await pdfJsText(pdf);
      } catch {
        text = '';
      }
    }
    const raw: Record<string, string> = {};
    for (const line of text.split(/\r?\n/)) {
      for (const [field, pattern] of Object.entries(LABELS)) {
        const match = pattern.exec(line);
        if (match && raw[field] === undefined) raw[field] = match[1].trim();
      }
    }
    const fields: ExtractedInvoice['fields'] = {};
    const issues: ExtractedInvoice['issues'] = [];
    for (const field of ['documentNumber', 'supplierName', 'buyerName'] as const) {
      if (raw[field]) fields[field] = raw[field];
      else issues.push({ field, code: 'MISSING_FIELD' });
    }
    for (const field of ['issueDate', 'dueDate'] as const) {
      if (!raw[field]) issues.push({ field, code: 'MISSING_FIELD' });
      else {
        const normalized = normalizeDate(raw[field]);
        if (normalized) fields[field] = normalized;
        else issues.push({ field, code: 'UNREADABLE_DATE' });
      }
    }
    if (!raw.amount) issues.push({ field: 'faceValueMinor', code: 'MISSING_FIELD' });
    else {
      const amount = parseAmount(raw.amount);
      if (amount) {
        fields.faceValueMinor = amount.minor;
        fields.currency = amount.currency;
      } else issues.push({ field: 'faceValueMinor', code: 'UNREADABLE_AMOUNT' });
    }
    if (raw.financialYear && /^\d{4}-\d{2}$/.test(raw.financialYear)) fields.financialYear = raw.financialYear;
    else if (fields.issueDate) fields.financialYear = financialYearFor(fields.issueDate);
    return { fields, issues, extractorVersion: 'pdf-text-v1' };
  }
}
