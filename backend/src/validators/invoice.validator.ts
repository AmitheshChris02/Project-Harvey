import { z } from 'zod';

// ---------------------------------------------------------------------------
// CreateInvoiceSchema
// Requirements: 6.1, 6.3
// ---------------------------------------------------------------------------

export const CreateInvoiceSchema = z
  .object({
    invoiceNumber: z.string().min(1, 'invoiceNumber is required'),
    buyerId: z.string().min(1, 'buyerId is required'),
    supplierId: z.string().min(1, 'supplierId is required'),
    deliveryReference: z.string().min(1, 'deliveryReference is required'),
    paymentTerms: z
      .number()
      .int('paymentTerms must be an integer')
      .positive('paymentTerms must be greater than zero'),
    faceValue: z.number().positive('faceValue must be greater than zero'),
    currency: z.string().min(1, 'currency is required'),
    issueDate: z.coerce.date(),
    dueDateOrMaturity: z.coerce.date(),
  })
  .refine((data) => data.dueDateOrMaturity >= data.issueDate, {
    message: 'dueDateOrMaturity must be on or after issueDate',
    path: ['dueDateOrMaturity'],
  });

export type CreateInvoiceInput = z.infer<typeof CreateInvoiceSchema>;

// ---------------------------------------------------------------------------
// AcknowledgeInvoiceSchema
// No body fields — the asset identifier comes from the route param `assetId`.
// Requirements: 7.1, 7.3
// ---------------------------------------------------------------------------

export const AcknowledgeInvoiceSchema = z.object({});

export type AcknowledgeInvoiceInput = z.infer<typeof AcknowledgeInvoiceSchema>;

// ---------------------------------------------------------------------------
// DisputeInvoiceSchema
// Requirements: 8.2
// ---------------------------------------------------------------------------

export const DisputeInvoiceSchema = z.object({
  disputeReason: z.string().min(1, 'disputeReason is required'),
});

export type DisputeInvoiceInput = z.infer<typeof DisputeInvoiceSchema>;

// ---------------------------------------------------------------------------
// VerifyInvoiceSchema
// Requirements: 9.1, 9.2, 23.3
// ---------------------------------------------------------------------------

const VerificationOutcomeEnum = z.enum(['VERIFIED', 'REJECTED']);

export const VerifyInvoiceSchema = z.object({
  outcome: VerificationOutcomeEnum,
  reason: z.string().optional(),
});

export type VerifyInvoiceInput = z.infer<typeof VerifyInvoiceSchema>;

// ---------------------------------------------------------------------------
// RequestPurchaseSchema
// Requirements: 10.1, 10.2
// ---------------------------------------------------------------------------

export const RequestPurchaseSchema = z.object({
  requestedFinancierOrgId: z.string().optional(),
});

export type RequestPurchaseInput = z.infer<typeof RequestPurchaseSchema>;

// ---------------------------------------------------------------------------
// MakeOfferSchema
// Requirements: 11.5
// ---------------------------------------------------------------------------

export const MakeOfferSchema = z.object({
  amount: z.number().positive('amount must be greater than zero'),
});

export type MakeOfferInput = z.infer<typeof MakeOfferSchema>;

// ---------------------------------------------------------------------------
// AcceptOfferSchema
// Requirements: 12.1
// ---------------------------------------------------------------------------

export const AcceptOfferSchema = z.object({
  businessTransactionId: z.string().min(1, 'businessTransactionId is required'),
});

export type AcceptOfferInput = z.infer<typeof AcceptOfferSchema>;
