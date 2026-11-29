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
};

export type InvoiceDetails = {
  assetId: string;
  ledgerState: string;
  ledgerVersion: string;
  invoiceDetails: Record<string, unknown> | null;
  valuation: {
    valuationId: string;
    amountMinor: string;
    currency: string;
    minUnits: string | null;
    maxUnits: string | null;
    unitPriceMinor: string | null;
    decision: string | null;
  } | null;
  allowedActions: Array<{ code: string; method: string; href: string }>;
  attestations: Array<{ gateCode: string; decision: string; recordedAt: string }>;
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
};

export type FinancingRequest = {
  requestId: string;
  assetId: string;
  route: string;
  status: string;
  totalUnits: string;
  offeredUnits: string;
  expiresAt: string;
  offeringId: string;
  selectedResponseId: string | null;
  operationId: string | null;
};

export type FinancingResponse = {
  responseId: string;
  institutionId: string;
  decision: string;
  status: string;
  quoteTotalMinor: string | null;
  currency: string | null;
  expiresAt: string | null;
  units: string;
  allowedActions: Array<{ code: string; method: string; href: string }>;
};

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

export type Submission = {
  id: string;
  status: string;
  revision: number;
  statusUrl: string;
  draftFields: Record<string, unknown> | null;
  reviewIssues: string[];
  documents: Array<{ id: string; fileName: string; sizeBytes: string }>;
  assetId: string | null;
  allowedActions: Array<{ code: string; method: string; href: string }>;
};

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

  notifications: () =>
    request<Array<{ id: string; title: string; body: string; time: string; unread: boolean }>>('/notifications'),

  // ── Asset read (single) ───────────────────────────────────────────────────
  asset: (id: string) => request<BackendAsset>(`/assets/${id}`),

  // ── Invoice submission lifecycle ──────────────────────────────────────────
  listSubmissions: () => request<{ items: Submission[] }>('/invoices/submissions'),

  getSubmission: (id: string) => request<Submission>(`/invoices/submissions/${id}`),

  uploadInvoice: (formData: FormData) => {
    const token = tokenProvider();
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    headers.set('Idempotency-Key', ikey());
    return fetch(`${BASE}/api/invoices/submissions`, { method: 'POST', headers, body: formData })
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

  challengeSubmission: (id: string, keyId: string, expectedRevision: number) =>
    request<{ challengeId: string; keyId: string; domain: string; payloadBase64: string }>(`/invoices/submissions/${id}/challenges`, {
      method: 'POST',
      body: JSON.stringify({ keyId, expectedRevision }),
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
  createFinancingRequest: (assetId: string, body: Record<string, unknown>) =>
    request<FinancingRequest>(`/assets/${assetId}/financing-requests`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  listFinancingRequests: (scope: 'direct' | 'all-institutions') =>
    request<{ items: FinancingRequest[] }>(`/financing-requests?scope=${scope}`),

  respondToFinancingRequest: (requestId: string, body: Record<string, unknown>) =>
    request<FinancingResponse>(`/financing-requests/${requestId}/responses`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  listFinancingResponses: (requestId: string) =>
    request<{ requestId: string; status: string; items: FinancingResponse[] }>(`/financing-requests/${requestId}/responses`),

  selectFinancingResponse: (requestId: string, responseId: string) =>
    request<FinancingRequest>(`/financing-requests/${requestId}/selection`, {
      method: 'POST',
      body: JSON.stringify({ responseId, consent: true }),
    }),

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
    request<{ assetId: string; assetState: string; items: unknown[] }>(`/assets/${assetId}/payments`),

  // ── Bond issuance ─────────────────────────────────────────────────────────
  issueBond: (body: Record<string, unknown>) =>
    request<BondSubmission>('/bonds/submissions', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getBondSubmission: (id: string) => request<{ status: string; assetId: string | null }>(`/bonds/submissions/${id}`),

  // ── Transactions ──────────────────────────────────────────────────────────
  transactions: () => request<BusinessTransaction[]>('/transactions'),

  transaction: (id: string) => request<BusinessTransaction>(`/transactions/${id}`),

  // ── Citi Operations desk ──────────────────────────────────────────────────
  verificationQueue: () =>
    request<{ items: Array<{ assetId: string; assetTypeCode: string; ledgerState: string; ledgerVersion: string; faceValueMinor: string; currency: string; originatorParticipantId: string }> }>('/operations/verification'),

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
  governanceStatus: () => request<unknown>('/governance/status'),
};

// Legacy aliases kept so existing components that import these names don't break
export const { transactions, transaction } = api;
