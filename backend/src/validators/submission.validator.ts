import { z } from 'zod';

export const invoiceDraftSchema = z.object({
  invoiceNumber: z.string().trim().min(1).max(80).nullable().optional(),
  supplierName: z.string().trim().min(1).max(180).nullable().optional(),
  payerName: z.string().trim().min(1).max(180).nullable().optional(),
  invoiceDate: z.string().date().nullable().optional(),
  dueDate: z.string().date().nullable().optional(),
  amountMinor: z.string().regex(/^[1-9]\d{0,18}$/)
    .refine((amount) => /^[1-9]\d{0,18}$/.test(amount) && BigInt(amount) <= 9223372036854775807n,
      'Amount exceeds the supported range')
    .nullable().optional(),
  currency: z.literal('INR').nullable().optional(),
}).strict();

export type InvoiceDraft = z.infer<typeof invoiceDraftSchema>;

export const updateDraftSchema = z.object({
  expectedRevision: z.number().int().positive().max(2147483646),
  fields: invoiceDraftSchema.refine((fields) => Object.keys(fields).length > 0, 'Provide at least one field'),
}).strict();

export function reviewDraft(fields: InvoiceDraft): string[] {
  const issues = ['invoiceNumber', 'supplierName', 'payerName', 'invoiceDate', 'dueDate', 'amountMinor', 'currency']
    .filter((name) => !fields[name as keyof InvoiceDraft])
    .map((name) => `MISSING_${name.replace(/([a-z])([A-Z])/g, '$1_$2').toUpperCase()}`);
  if (fields.invoiceDate && fields.dueDate && fields.dueDate < fields.invoiceDate) {
    issues.push('DUE_DATE_BEFORE_INVOICE_DATE');
  }
  return issues;
}
