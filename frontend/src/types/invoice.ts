export type SubmissionStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'PLATFORM_VALIDATION'
  | 'PAYER_PENDING'
  | 'PAYER_ACKNOWLEDGED'
  | 'PAYER_DISPUTED'
  | 'CUSTODIAN_PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED';

export interface InvoiceFields {
  invoiceNumber: string;
  invoiceDate: string;       // DD/MM/YYYY
  dueDate: string;           // DD/MM/YYYY
  sellerName: string;
  sellerGSTIN: string;
  buyerName: string;
  buyerGSTIN: string;
  poNumber?: string;
  invoiceAmount: number;
  taxAmount: number;
  totalAmount: number;
  paymentTerms: number;
}

export interface ReviewIssue {
  field: keyof InvoiceFields;
  code: string;
  message: string;
}

export interface AssetSubmission {
  id: string;
  status: SubmissionStatus;
  statusReasonCode?: string;
  draftFields?: InvoiceFields;
  reviewIssues?: ReviewIssue[];
  draftRevision: number;
  createdAt: string;
  updatedAt: string;
}

export interface ValidationStage {
  name: 'PLATFORM' | 'PAYER' | 'CUSTODIAN';
  status: 'PENDING' | 'IN_PROGRESS' | 'WAITING' | 'COMPLETE' | 'FAILED';
  completedAt?: string;
  failureReason?: string;
  reasonCode?: string;
  remarks?: string;
}

export interface TokenizationParams {
  approvedValue: number;
  discountRate: number;
  maxTokenizableAmount: number;
  maxFractionalUnits: number;
  unitPrice: number;
  eligibilityNote: string;
}
