import { PDFParse } from 'pdf-parse';
import { invoiceDraftSchema, reviewDraft, type InvoiceDraft } from '../../validators/submission.validator';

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

export async function extractInvoice(bytes: Buffer): Promise<{ fields: InvoiceDraft; issues: string[] }> {
  const parser = new PDFParse({ data: new Uint8Array(bytes) });
  try {
    const info = await parser.getInfo();
    if (info.total > 40) return { fields: {}, issues: ['PDF_PAGE_LIMIT', ...reviewDraft({})] };
    const text = (await parser.getText()).text.replace(/\s+$/u, '');
    const fields = extractInvoiceFields(text);
    return { fields, issues: [...(!/\p{L}/u.test(text) ? ['NO_EXTRACTABLE_TEXT'] : []), ...reviewDraft(fields)] };
  } finally {
    await parser.destroy();
  }
}
