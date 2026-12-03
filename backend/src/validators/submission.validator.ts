import { z } from 'zod';

const wholeRupeesAmount = z.string().regex(/^[1-9]\d{0,18}$/)
  .refine((amount) => /^[1-9]\d{0,18}$/.test(amount) && BigInt(amount) <= 9223372036854775807n,
    'Amount exceeds the supported range');

export const invoiceDraftSchema = z.object({
  invoiceNumber: z.string().trim().min(1).max(80).nullable().optional(),
  supplierName: z.string().trim().min(1).max(180).nullable().optional(),
  payerName: z.string().trim().min(1).max(180).nullable().optional(),
  invoiceDate: z.string().date().nullable().optional(),
  dueDate: z.string().date().nullable().optional(),
  amountMinor: wholeRupeesAmount.nullable().optional(),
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

export const bondDraftSchema = z.object({
  issuanceReference: z.string().trim().min(1).max(100).regex(/^[A-Z0-9][A-Z0-9-]*$/).nullable().optional(),
  issuerName: z.string().trim().min(1).max(180).nullable().optional(),
  faceValueMinor: wholeRupeesAmount.nullable().optional(),
  currency: z.literal('INR').nullable().optional(),
  issueDate: z.string().date().nullable().optional(),
  maturityDate: z.string().date().nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
}).strict();

export type BondDraft = z.infer<typeof bondDraftSchema>;

export const updateBondDraftSchema = z.object({
  expectedRevision: z.number().int().positive().max(2147483646),
  fields: bondDraftSchema.refine((fields) => Object.keys(fields).length > 0, 'Provide at least one field'),
}).strict();

export function reviewBondDraft(fields: BondDraft): string[] {
  const issues = ['issuanceReference', 'issuerName', 'faceValueMinor', 'currency', 'issueDate', 'maturityDate']
    .filter((name) => !fields[name as keyof BondDraft])
    .map((name) => `MISSING_${name.replace(/([a-z])([A-Z])/g, '$1_$2').toUpperCase()}`);
  if (fields.issueDate && fields.maturityDate && fields.maturityDate <= fields.issueDate) {
    issues.push('MATURITY_NOT_AFTER_ISSUE_DATE');
  }
  return issues;
}
