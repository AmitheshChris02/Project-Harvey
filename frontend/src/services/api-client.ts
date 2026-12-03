/**
 * api-client.ts — wired to the real backend (VITE_USE_MOCK=false).
 * All endpoint paths match the Express routes in backend/src/app.ts.
 */
import type { User, BusinessTransaction } from '../types';

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

let tokenProvider: () => string | null = () => null;
export const setTokenProvider = (fn: () => string | null) => { tokenProvider = fn; };

let unauthorizedHandler: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: (() => void) | null) => { unauthorizedHandler = fn; };

let _ikey = 0;
function ikey() { return `fe-${Date.now()}-${++_ikey}`; }

const BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('Content-Type', 'application/json');
  const token = tokenProvider();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init?.method && init.method !== 'GET' && !headers.has('Idempotency-Key')) {
    headers.set('Idempotency-Key', ikey());
  }
  const res = await fetch(`${BASE}/api${path}`, { ...init, headers });
  if (!res.ok) {
    if (res.status === 401 && unauthorizedHandler) {
      unauthorizedHandler();
      window.location.replace('/login');
    }
    const text = await res.text();
    let msg: string;
    try { msg = (JSON.parse(text) as any).error?.message ?? (JSON.parse(text) as any).error ?? text; } catch { msg = text; }
    throw new Error(msg || `API error ${res.status}`);
  }
  return res.json() as Promise<T>;
}

// ── Types matching actual backend responses ──────────────────────────────────

export type BackendAsset = {
  assetId: string;
  assetTypeCode: string;
  originatorParticipantId: string;
  counterpartyParticipantId: string | null;
  faceValueMinor: string;
  currency: string;
  issueDate: string;
  maturityDate: string;
  totalUnits: string | null;
  ledgerState: string;
  ledgerVersion: string;
  ledgerTxId: string | null;
  /** The current/most recent financing round. */
  financingRequest: AssetFinancingSummary | null;
  /** Every financing round ever offered on this asset, most recent first — includes rounds
   * that were closed early (see closeOffering) so past sold-units history doesn't disappear. */
  financingHistory: AssetFinancingSummary[];
  /** Open to any eligible buyer, unlike InvoiceDetails.valuation which 404s for them — a buyer
   * needs this to see a bond's coupon terms before purchasing. */
  valuation: {
    valuationId: string;
    amountMinor: string;
    currency: string;
    minUnits: string | null;
    maxUnits: string | null;
    unitPriceMinor: string | null;
    decision: string | null;
    couponTerms: {
      projectValueMinor: string;
      annualCouponBps: number;
      paymentsPerYear: number;
      collectionAccount: string;
    } | null;
  } | null;
};

export type InvoiceDetails = {
  assetId: string;
  assetTypeCode: string;
  counterpartyParticipantId: string | null;
  ledgerState: string;
  ledgerVersion: string;
  ledgerTxId: string | null;
  verifiedReference: string;
  invoiceDetails: Record<string, unknown> | null;
  valuation: {
    valuationId: string;
    amountMinor: string;
    currency: string;
    minUnits: string | null;
    maxUnits: string | null;
    unitPriceMinor: string | null;
    decision: string | null;
    couponTerms: {
      projectValueMinor: string;
      annualCouponBps: number;
      paymentsPerYear: number;
      collectionAccount: string;
    } | null;
  } | null;
  allowedActions: Array<{ code: string; method: string; href: string }>;
  attestations: Array<{ gateCode: string; decision: string; recordedAt: string }>;
  documents?: SubmissionDocumentRef[];
  financingRequest: AssetFinancingSummary | null;
  financingHistory: AssetFinancingSummary[];
};

export type FinancingRoute = 'PUBLIC' | 'DIRECT' | 'ALL_INSTITUTIONS' | 'CUSTODIAN' | 'ALL';

/** Live state of the ledger offering a financing request opened — shared by every route. */
export type ListingBuyer = { participantId: string; units: string; totalMinor: string };

export type ListingSummary = {
  offeringId: string;
  status: string;
  eligibility: 'PUBLIC' | 'SPECIFIC' | 'INSTITUTION' | 'CUSTODIAN' | 'ALL';
  listedUnits: string;
  availableUnits: string;
  soldUnits: string;
  unitPriceMinor: string | null;
  currency: string;
  expiresAt: string;
  buyers: ListingBuyer[];
};

export type AssetFinancingSummary = {
  requestId: string;
  route: FinancingRoute;
  status: string;
  offeringId: string;
  operationId: string | null;
  totalUnits: string;
  expiresAt: string;
  directInstitutionId: string | null;
  listing: ListingSummary | null;
};

export type MyFinancingRequest = {
  requestId: string;
  assetId: string;
  route: FinancingRoute;
  status: string;
  asset: { assetId: string; assetType: string; faceValueMinor: string; currency: string; issueDate: string; maturityDate: string };
  directInstitutionId: string | null;
  expiresAt: string;
  listing: ListingSummary | null;
};

export type PayerInvoice = {
  assetId: string;
  ledgerState: string;
  ledgerVersion: string;
  faceValueMinor: string;
  currency: string;
  maturityDate: string;
  originatorParticipantId: string;
  attestations: Array<{ gateCode: string; decision: string }>;
};

export type PublicListing = {
  assetType: string;
  assetId: string;
  offeringId: string;
  sellerParticipantId: string;
  unitPriceMinor: string | null;
  currency: string;
  availableUnits: string;
  listedUnits: string;
  /** The asset's fixed total position size — use this (not listedUnits) for per-unit maturity math. */
  totalUnits: string;
  faceValueMinor: string;
  maturityDate: string;
  closesAt: string;
};

export type Holding = {
  assetId: string;
  assetType: string;
  ownedUnits: string;
  lockedUnits: string;
  freeUnits: string;
  totalUnits: string | null;
  currency: string;
  assetState: string;
  ledgerVersion: string;
  maturityDate: string;
  ledgerTxId: string | null;
  /** This holder's proportional share (ownedUnits / totalUnits) of the asset's scheduled
   * principal and coupon payments — null until a payment schedule has been assigned. */
  maturityPayoutMinor: string | null;
  totalCouponMinor: string | null;
};

/** An institution's own inbox row: a listing it's eligible to buy from (not on the open market page). */
export type InstitutionFinancingRequest = {
  requestId: string | null;
  route: FinancingRoute;
  seller: string;
  asset: { assetId: string; assetType: string; faceValueMinor: string; currency: string; issueDate: string; maturityDate: string };
} & ListingSummary;

export type Purchase = {
  purchaseId: string;
  assetId: string;
  offeringId: string;
  buyerId: string;
  sellerId: string;
  units: string;
  totalMinor: string;
  currency: string;
  expiresAt: string;
  status: string;
  paymentStatus: string;
  completed: boolean;
  failureCode: string | null;
};

export type SubmissionDocumentRef = {
  id: string;
  kind?: string;
  fileName: string;
  contentType?: string;
  sizeBytes: string;
  sha256?: string;
  contentUrl?: string;
};

export type Submission = {
  id: string;
  assetTypeCode?: string;
  status: string;
  revision: number;
  statusUrl: string;
  createdAt?: string;
  draftFields: ({ issuanceReference?: string; invoiceNumber?: string } & Record<string, unknown>) | null;
  reviewIssues: string[];
  documents: SubmissionDocumentRef[];
  assetId: string | null;
  allowedActions: Array<{ code: string; method: string; href: string }>;
};

function uploadSubmissionPdf(path: '/invoices/submissions' | '/bonds/submissions', formData: FormData): Promise<Submission> {
  const token = tokenProvider();
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  headers.set('Idempotency-Key', ikey());
  return fetch(`${BASE}/api${path}`, { method: 'POST', headers, body: formData })
    .then(async (res) => {
      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json')) {
        throw new Error('Backend returned an unexpected response — make sure the server is running.');
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? json?.error ?? `Upload failed (${res.status})`);
      // Normalise: backend returns { submissionId } but internal code expects { id }
      return { ...json, id: json.id ?? json.submissionId } as Submission;
    });
}

export type BondSubmission = {
  submissionId: string;
  assetId: string;
  operationId: string;
  status: string;
  statusUrl: string;
};

// ── API surface ───────────────────────────────────────────────────────────────

export const api = {
  // ── Auth ──────────────────────────────────────────────────────────────────
  me: () => request<User>('/me'),

  myBalance: () => request<{ currency: string; balanceMinor: string; heldMinor: string; availableMinor: string }>('/me/balance'),

  getKyc: () => request<{ status: string; reference: string | null }>('/me/kyc'),

  submitKyc: (fields: { panNumber: string; address?: string; documentType?: string }) =>
    request<{ status: string; reference: string | null }>('/me/kyc', { method: 'POST', body: JSON.stringify(fields) }),

  notifications: () =>
    request<Array<{ id: string; title: string; body: string; time: string; unread: boolean }>>('/notifications'),

  // ── Asset read (single) ───────────────────────────────────────────────────
  asset: (id: string) => request<BackendAsset>(`/assets/${id}`),

  // ── Invoice submission lifecycle ──────────────────────────────────────────
  listSubmissions: () => request<{ items: Submission[] }>('/invoices/submissions'),

  getSubmission: (id: string) => request<Submission>(`/invoices/submissions/${id}`),

  uploadInvoice: (formData: FormData) => uploadSubmissionPdf('/invoices/submissions', formData),

  openDocument: async (docId: string): Promise<void> => {
    const headers = new Headers();
    const token = tokenProvider();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const res = await fetch(`${BASE}/api/documents/${docId}/content`, { headers });
    if (!res.ok) {
      const text = await res.text();
      let msg: string;
      try { msg = (JSON.parse(text) as any).error?.message ?? (JSON.parse(text) as any).error ?? text; } catch { msg = text; }
      throw new Error(msg || `Could not load PDF (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },

  editDraft: (id: string, expectedRevision: number, fields: Record<string, unknown>) =>
    request<Submission>(`/invoices/submissions/${id}/draft`, {
      method: 'PATCH',
      body: JSON.stringify({ expectedRevision, fields }),
    }),

  verifySubmission: (id: string, expectedRevision: number) =>
    request<{ operationId: string; submissionId: string; status: string }>(`/invoices/submissions/${id}/verify`, {
      method: 'POST',
      body: JSON.stringify({ expectedRevision }),
    }),

  challengeSubmission: (id: string, keyId: string | undefined, expectedRevision: number) =>
    request<{ challengeId: string; keyId: string; domain: string; payloadBase64: string }>(`/invoices/submissions/${id}/challenges`, {
      method: 'POST',
      body: JSON.stringify({ ...(keyId ? { keyId } : {}), expectedRevision }),
    }),

  attestSubmission: (id: string, challengeId: string, keyId: string, demo = true) =>
    request<{ submissionId: string; operationId: string; status: string }>(`/invoices/submissions/${id}/attest`, {
      method: 'POST',
      body: JSON.stringify({ challengeId, keyId, demo }),
    }),

  // ── Invoice details (registered asset) ───────────────────────────────────
  invoiceDetails: (id: string) => request<InvoiceDetails>(`/invoices/${id}/details`),

  // ── Payer (OBLIGOR) ───────────────────────────────────────────────────────
  payerInvoices: () => request<{ items: PayerInvoice[] }>('/invoices/payer'),
  payerLookup: () => request<{ organizations: string[] }>('/payer-lookup'),

  payerDecision: (id: string, decision: 'ACKNOWLEDGED' | 'DISPUTED', expectedLedgerVersion: string, reasonCode?: string) =>
    request<BackendAsset>(`/invoices/payer/${id}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision, expectedLedgerVersion, ...(reasonCode ? { reasonCode } : {}) }),
    }),

  // ── Citi custodian (CITI_OPERATIONS) ─────────────────────────────────────
  citiVerify: (id: string, expectedLedgerVersion: string, answers: Record<string, boolean>, reasonCode?: string) =>
    request<BackendAsset>(`/assets/custodian/${id}/verification`, {
      method: 'POST',
      body: JSON.stringify({ expectedLedgerVersion, answers, ...(reasonCode ? { reasonCode } : {}) }),
    }),

  citiValuate: (id: string, body: Record<string, unknown>) =>
    request<BackendAsset>(`/assets/custodian/${id}/valuation`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // ── Valuation decision (ORIGINATOR / MUNICIPAL_ISSUER) ───────────────────
  valuationDecision: (assetId: string, valuationId: string, expectedLedgerVersion: string, decision: 'ACCEPTED' | 'REJECTED', reasonCode?: string) =>
    request<BackendAsset>(`/assets/${assetId}/valuation-decisions`, {
      method: 'POST',
      body: JSON.stringify({ valuationId, expectedLedgerVersion, decision, ...(reasonCode ? { reasonCode } : {}) }),
    }),

  // ── Financing requests (post-valuation) ───────────────────────────────────
  // Every route opens its ledger offering immediately — there's no separate "respond with a
  // quote, then the seller selects a winner" step any more. An eligible institution (or
  // investor) just buys units straight off the listing via `buyUnits` below.
  createFinancingRequest: (assetId: string, body: Record<string, unknown>) =>
    request<AssetFinancingSummary>(`/assets/${assetId}/financing-requests`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  /** Ends the seller's own open offering early, freeing the asset to be re-offered on a
   * different route for whatever units are still unsold. */
  closeOffering: (assetId: string, offeringId: string) =>
    request<unknown>(`/assets/${assetId}/offerings/${offeringId}/close`, { method: 'POST' }),

  listFinancingRequests: (scope: 'direct' | 'all-institutions') =>
    request<{ items: InstitutionFinancingRequest[] }>(`/financing-requests?scope=${scope}`),

  myFinancingRequests: () => request<{ items: MyFinancingRequest[] }>('/financing-requests/mine'),

  /** Every admitted financial institution, for the "send to a specific institution" picker. */
  listInstitutions: () => request<{ items: Array<{ participantId: string }> }>('/institutions'),

  // ── Public marketplace ────────────────────────────────────────────────────
  listings: (assetType?: 'INVOICE' | 'BOND', cursor?: string, limit = 25) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (assetType) params.set('assetType', assetType);
    if (cursor) params.set('cursor', cursor);
    return request<{ items: PublicListing[]; nextCursor: string | null }>(`/marketplace/listings?${params}`);
  },

  // ── Purchases ─────────────────────────────────────────────────────────────
  buyUnits: (offeringId: string, units: string) =>
    request<{ purchaseId: string; status: string; statusUrl: string }>(`/offerings/${offeringId}/purchases`, {
      method: 'POST',
      body: JSON.stringify({ units }),
    }),

  getPurchase: (purchaseId: string) => request<Purchase>(`/purchases/${purchaseId}`),

  // ── Holdings & orders ─────────────────────────────────────────────────────
  myHoldings: () => request<{ items: Holding[] }>('/me/holdings'),

  myOrders: () =>
    request<{ sellOrders: unknown[]; trades: unknown[] }>('/me/orders'),

  sellHolding: (assetId: string, body: Record<string, unknown>) =>
    request<unknown>(`/me/holdings/${assetId}/sell-orders`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // ── Payment schedule ──────────────────────────────────────────────────────
  assignPaymentSchedule: (assetId: string, collectionAccount?: string) =>
    request<unknown>(`/assets/${assetId}/payment-schedule`, {
      method: 'POST',
      body: JSON.stringify(collectionAccount ? { collectionAccount } : {}),
    }),

  assetPayments: (assetId: string) =>
    request<{ assetId: string; assetState: string; items: Array<{
      paymentId: string; kind: string; amountMinor: string; outstandingMinor: string;
      recordDate: string; dueDate: string; status: string;
    }> }>(`/assets/${assetId}/payments`),

  // ── Bond issuance (unified PDF intake) ────────────────────────────────────
  uploadBond: (formData: FormData) => uploadSubmissionPdf('/bonds/submissions', formData),

  listBondSubmissions: () => request<{ items: Submission[] }>('/bonds/submissions'),

  getBondSubmission: (id: string) => request<Submission>(`/bonds/submissions/${id}`),

  editBondDraft: (id: string, expectedRevision: number, fields: Record<string, unknown>) =>
    request<Submission>(`/bonds/submissions/${id}/draft`, {
      method: 'PATCH',
      body: JSON.stringify({ expectedRevision, fields }),
    }),

  verifyBondSubmission: (id: string, expectedRevision: number) =>
    request<{ operationId: string; submissionId: string; status: string }>(`/bonds/submissions/${id}/verify`, {
      method: 'POST',
      body: JSON.stringify({ expectedRevision }),
    }),

  challengeBondSubmission: (id: string, expectedRevision: number, keyId?: string) =>
    request<{ challengeId: string; keyId: string; domain: string; payloadBase64: string }>(`/bonds/submissions/${id}/challenges`, {
      method: 'POST',
      body: JSON.stringify({ ...(keyId ? { keyId } : {}), expectedRevision }),
    }),

  attestBondSubmission: (id: string, challengeId: string, keyId: string, demo = true) =>
    request<{ submissionId: string; operationId: string; status: string }>(`/bonds/submissions/${id}/attest`, {
      method: 'POST',
      body: JSON.stringify({ challengeId, keyId, demo }),
    }),

  // ── Transactions ──────────────────────────────────────────────────────────
  transactions: () => request<BusinessTransaction[]>('/transactions'),

  transaction: (id: string) => request<BusinessTransaction>(`/transactions/${id}`),

  // ── Citi Operations desk ──────────────────────────────────────────────────
  verificationQueue: () =>
    request<{ items: Array<{ assetId: string; assetTypeCode: string; ledgerState: string; ledgerVersion: string; faceValueMinor: string; currency: string; originatorParticipantId: string; documents?: SubmissionDocumentRef[] }> }>('/operations/verification'),

  citiCollections: (status?: string, cursor?: string) => {
    const params = new URLSearchParams({ limit: '25' });
    if (status) params.set('status', status);
    if (cursor) params.set('cursor', cursor);
    return request<{ items: unknown[]; nextCursor: string | null }>(`/operations/collections?${params}`);
  },

  confirmReceipt: (assetId: string, paymentId: string, receiptReference: string) =>
    request<unknown>(`/operations/collections/${assetId}/${paymentId}/receipts`, {
      method: 'POST',
      body: JSON.stringify({ receiptReference }),
    }),

  citiPayoutBatches: (status?: string) => {
    const params = new URLSearchParams({ limit: '25' });
    if (status) params.set('status', status);
    return request<{ items: unknown[]; nextCursor: string | null }>(`/operations/payout-batches?${params}`);
  },

  approvePayoutBatch: (assetId: string, paymentId: string, digest: string) =>
    request<unknown>(`/operations/payout-batches/${assetId}/${paymentId}/approval`, {
      method: 'POST',
      body: JSON.stringify({ digest }),
    }),

  // ── Governance ────────────────────────────────────────────────────────────
  governanceNetwork: () => request<{
    channelId: string;
    participants: { total: number; admitted: number; financialInstitutions: number };
    assetsByType: Record<string, number>;
    transactionsByStatus: Record<string, number>;
  }>('/governance/network'),

  governanceOrganizations: () => request<Array<{
    organizationId: string; name: string; mspId: string; userCount: number;
    participants: Array<{ participantId: string; admitted: boolean; financialInstitution: boolean; admittedSince: string }>;
  }>>('/governance/organizations'),

  governanceTransactions: () => request<Array<{
    businessTransactionId: string; assetId: string; transactionFunction: string; submittingOrg: string;
    submissionStatus: string; commitStatus: string | null; validationCode: string | null;
    ledgerTransactionId: string | null; submittedAt: string | null; committedAt: string | null; errorMessage: string | null;
  }>>('/governance/transactions'),

  governanceAudit: () => request<Array<{
    id: string; actor: string; organizationId: string; action: string;
    resourceType: string; resourceId: string; outcome: string; note: string | null; at: string;
  }>>('/governance/audit'),

  governanceCompliance: () => request<{
    rejectedAssets: Array<{ assetId: string; assetTypeCode: string; ledgerState: string; originatorParticipantId: string; updatedAt: string }>;
    failedSettlements: Array<{ id: string; state: string; failureCode: string | null; updatedAt: string }>;
    staleTransactions: Array<{ businessTransactionId: string; assetId: string; transactionFunction: string; submittedAt: string | null }>;
    unverifiedParticipants: Array<{ participantId: string; createdAt: string }>;
    exceptionCount: number;
  }>('/governance/compliance'),
};

// Legacy aliases kept so existing components that import these names don't break
export const { transactions, transaction } = api;
