import { PDFParse } from 'pdf-parse';
import {
  bondDraftSchema, invoiceDraftSchema, reviewBondDraft, reviewDraft,
  type BondDraft, type InvoiceDraft,
} from '../../validators/submission.validator';

function findField(text: string, label: RegExp): string | undefined {
  return text.match(label)?.[1]?.trim();
}

// Amounts are whole rupees throughout the app (no paise/minor units) — drop any cents.
function parseAmount(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const match = /^(\d[\d,]*)(?:\.\d{1,2})?$/.exec(text);
  if (!match) return undefined;
  const value = BigInt(match[1].replaceAll(',', ''));
  return value > 0n && value <= 9223372036854775807n ? value.toString() : undefined;
}

export function extractInvoiceFields(text: string): InvoiceDraft {
  const result = {
    invoiceNumber: findField(text, /^(?:invoice\s*(?:number|no\.?|#))\s*[:#]\s*([\w/-]{1,80})/im),
    supplierName: findField(text, /^(?:supplier|seller|from)\s*:\s*([^\r\n]{1,180})/im),
    payerName: findField(text, /^(?:bill to|buyer|payer)\s*:\s*([^\r\n]{1,180})/im),
    invoiceDate: findField(text, /^invoice\s+date\s*:\s*(\d{4}-\d{2}-\d{2})/im),
    dueDate: findField(text, /^(?:due date|payment due)\s*:\s*(\d{4}-\d{2}-\d{2})/im),
    amountMinor: parseAmount(findField(text, /^(?:grand total|amount due|total amount|total)\s*[:\s]+(?:INR|₹|Rs\.?\s*)?\s*([\d,]+(?:\.\d{1,2})?)(?![\d.])/im)),
    currency: /(?:\bINR\b|₹|\bRs\.)/i.test(text) ? 'INR' : undefined,
  };
  const checked = invoiceDraftSchema.safeParse(result);
  if (checked.success) return checked.data;
  const fields = Object.fromEntries(Object.entries(result).filter(([key]) => !checked.error.issues.some((issue) => issue.path[0] === key)));
  return invoiceDraftSchema.parse(fields);
}

export function extractBondFields(text: string): BondDraft {
  const rawReference = findField(text, /^(?:issuance\s*reference|bond\s*reference|isin(?:\s*reference)?|series\s*reference)\s*[:#]\s*([A-Za-z0-9-]{1,100})/im);
  const result = {
    issuanceReference: rawReference ? rawReference.toUpperCase() : undefined,
    issuerName: findField(text, /^(?:municipal\s*issuer|issuer(?:\s*name)?|issuing\s*authority)\s*:\s*([^\r\n]{1,180})/im),
    faceValueMinor: parseAmount(findField(text, /^(?:face\s*value|principal(?:\s*amount)?|issue\s*size|total\s*principal)\s*[:\s]+(?:INR|₹|Rs\.?\s*)?\s*([\d,]+(?:\.\d{1,2})?)(?![\d.])/im)),
    currency: /(?:\bINR\b|₹|\bRs\.)/i.test(text) ? 'INR' : undefined,
    issueDate: findField(text, /^(?:issue\s*date|allotment\s*date)\s*:\s*(\d{4}-\d{2}-\d{2})/im),
    maturityDate: findField(text, /^(?:maturity\s*date|redemption\s*date)\s*:\s*(\d{4}-\d{2}-\d{2})/im),
    description: findField(text, /^(?:project(?:\s*description)?|description|purpose)\s*:\s*([^\r\n]{1,500})/im),
  };
  const checked = bondDraftSchema.safeParse(result);
  if (checked.success) return checked.data;
  const fields = Object.fromEntries(Object.entries(result).filter(([key]) => !checked.error.issues.some((issue) => issue.path[0] === key)));
  return bondDraftSchema.parse(fields);
}

async function readPdfText(bytes: Buffer): Promise<{ pageLimitExceeded: boolean; text: string }> {
  const parser = new PDFParse({ data: new Uint8Array(bytes) });
  try {
    const info = await parser.getInfo();
    if (info.total > 40) return { pageLimitExceeded: true, text: '' };
    const text = (await parser.getText()).text.replace(/\s+$/u, '');
    return { pageLimitExceeded: false, text };
  } finally {
    await parser.destroy();
  }
}

export async function extractInvoice(bytes: Buffer): Promise<{ fields: InvoiceDraft; issues: string[] }> {
  const parsed = await readPdfText(bytes);
  if (parsed.pageLimitExceeded) return { fields: {}, issues: ['PDF_PAGE_LIMIT', ...reviewDraft({})] };
  const fields = extractInvoiceFields(parsed.text);
  return { fields, issues: [...(!/\p{L}/u.test(parsed.text) ? ['NO_EXTRACTABLE_TEXT'] : []), ...reviewDraft(fields)] };
}

export async function extractBond(bytes: Buffer): Promise<{ fields: BondDraft; issues: string[] }> {
  const parsed = await readPdfText(bytes);
  if (parsed.pageLimitExceeded) return { fields: {}, issues: ['PDF_PAGE_LIMIT', ...reviewBondDraft({})] };
  const fields = extractBondFields(parsed.text);
  return { fields, issues: [...(!/\p{L}/u.test(parsed.text) ? ['NO_EXTRACTABLE_TEXT'] : []), ...reviewBondDraft(fields)] };
}
