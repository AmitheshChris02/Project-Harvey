
/**
 * api-client.ts
 *
 * All calls go to the real backend (VITE_USE_MOCK=false).
 * When VITE_USE_MOCK is explicitly "true" the mock layer is used instead.
 */
import type { Asset, User, Listing, BusinessTransaction, BondHolding, PurchaseRequest, PurchaseOffer } from '../types';
import { mock } from './mock';
import { matchesSearch } from '../utils/assets';

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';
/** True when running against the in-memory mock layer instead of the Express API. */
export const IS_MOCK = USE_MOCK;

export interface NewBond {
  title: string;
  projectReference: string;
  totalUnits: number;
  unitValue: number;
  couponRate: number;
  couponFrequency: 'ANNUAL' | 'SEMI_ANNUAL' | 'QUARTERLY';
  maturityDate: string;
  issueDate: string;
}

let tokenProvider: () => string | null = () => null;
export const setTokenProvider = (fn: () => string | null) => { tokenProvider = fn; };

// Called when the backend rejects our token (expired / invalid) so the app can sign out.
let onUnauthorized: () => void = () => {};
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

let _ikey = 0;
function ikey() { return `fe-${Date.now()}-${++_ikey}`; }

const BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001';

/** Error thrown for non-2xx API responses; `status` lets pages distinguish 404 from other failures. */
export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); this.name = 'ApiError'; }
}
export const isNotFound = (e: unknown) => e instanceof ApiError && e.status === 404;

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
    if (res.status === 401 && token) onUnauthorized();
    const text = await res.text();
    let msg: string;
    try { msg = (JSON.parse(text) as any).error ?? text; } catch { msg = text; }
    throw new ApiError(msg || `API error ${res.status}`, res.status);
  }
  return res.json() as Promise<T>;
}

// The backend stores invoice purchaseStatus as NONE | REQUESTED | OFFERED | FINANCED; the UI
// (and mock layer) use the richer vocabulary in types/index.ts. Translate in one place.
const PURCHASE_STATUS_FROM_API: Record<string, string> = { REQUESTED: 'REQUESTED_TO_CITI', FINANCED: 'PURCHASED' };
function normalizeAsset(a: Asset): Asset {
  if (a?.invoice?.purchaseStatus) {
    const mapped = PURCHASE_STATUS_FROM_API[a.invoice.purchaseStatus];
    if (mapped) a.invoice.purchaseStatus = mapped as NonNullable<Asset['invoice']>['purchaseStatus'];
  }
  return a;
}

async function fetchOfferTxId(assetId: string): Promise<string> {
  const txs = await request<Array<{ id: string; type: string; assetId: string }>>('/transactions');
  const offer = txs.find((t) => t.assetId === assetId && t.type === 'INVOICE_PURCHASE_OFFER');
  if (!offer) throw new Error('No pending offer found for this invoice');
  return offer.id;
}

export const api = {
  me: (_id: string) =>
    USE_MOCK ? mock.me(_id) : request<User>('/me'),

  // Callers use { type, search, verificationStatus, pledgeStatus }. The backend filters on
  // `assetType`, has no text search and caps results at 50, so `search` is applied client-side.
  assets: (p: Record<string, string | number | undefined> = {}) => {
    if (USE_MOCK) return mock.assets(p);
    const { type, search, ...rest } = p;
    const qs = new URLSearchParams(
      Object.entries({ ...rest, assetType: type && type !== 'ALL' ? type : undefined })
        .filter(([, v]) => v !== undefined && v !== '')
        .map(([k, v]) => [k, String(v)]),
    );
    const term = String(search ?? '');
    return request<Asset[]>(`/assets${qs.toString() ? '?' + qs : ''}`).then((raw) =>
      raw.map(normalizeAsset).filter((a) => matchesSearch(a, term)),
    );
  },

  asset: (id: string) =>
    USE_MOCK ? mock.asset(id) : request<Asset>(`/assets/${id}`).then(normalizeAsset),

  history: (id: string) =>
    USE_MOCK
      ? (mock.history(id) as Promise<unknown[]>)
      : request<Array<{ id: string; type: string; action: string; actor: string; note?: string; at: string }>>(
          `/assets/${id}/history`,
        ),

  // Registers evidence metadata (name + SHA-256 + storage reference) against an asset.
  // The browser hashes the file; object storage is not connected in this environment.
  uploadDocument: (assetId: string, d: { name: string; hash: string; storageKey: string }) =>
    USE_MOCK
      ? mock.uploadDocument(assetId, d)
      : request<unknown>(`/assets/${assetId}/documents`, { method: 'POST', body: JSON.stringify(d) }),

  // ── Invoice lifecycle ───────────────────────────────────────────────────

  createInvoice: (d: Partial<Asset>) =>
    USE_MOCK
      ? mock.createInvoice(d)
      : request<Asset>('/invoices', { method: 'POST', body: JSON.stringify(d) }),

  acknowledge: (id: string) =>
    USE_MOCK
      ? mock.acknowledge(id)
      : request<Asset>(`/invoices/${id}/acknowledge`, { method: 'POST' }),

  dispute: (id: string, reason: string) =>
    USE_MOCK
      ? mock.dispute(id, reason)
      : request<Asset>(`/invoices/${id}/dispute`, {
          method: 'POST',
          body: JSON.stringify({ disputeReason: reason }),
        }),

  verifyInvoice: (id: string, outcome: 'VERIFIED' | 'REJECTED', reason?: string) =>
    USE_MOCK
      ? mock.acknowledge(id)
      : request<Asset>(`/invoices/${id}/verify`, {
          method: 'POST',
          body: JSON.stringify({ outcome, reason }),
        }),

  requestPurchase: (id: string) =>
    USE_MOCK
      ? mock.requestPurchase(id)
      : request<Asset>(`/invoices/${id}/request-purchase`, {
          method: 'POST',
          body: JSON.stringify({}),
        }),

  makeOffer: (assetId: string, amount: number) =>
    USE_MOCK
      ? mock.makeOffer(assetId, amount)
      : request<{ businessTransactionId: string }>(`/invoices/${assetId}/offer`, {
          method: 'POST',
          body: JSON.stringify({ amount }),
        }),

  acceptOffer: async (assetId: string) => {
    if (USE_MOCK) return mock.acceptOffer(assetId);
    const businessTransactionId = await fetchOfferTxId(assetId);
    return request<Asset>(`/invoices/${assetId}/accept-offer`, {
      method: 'POST',
      body: JSON.stringify({ businessTransactionId }),
    });
  },

  // Pledge is not yet backed by a backend route — show friendly error in live mode
  pledge: (id: string, data: { lender: string; reference: string; amount: number }) =>
    USE_MOCK
      ? mock.pledge(id, data)
      : Promise.reject(new Error('Pledge via API is not yet enabled in this environment.')),

  releasePledge: (id: string) =>
    USE_MOCK
      ? mock.releasePledge(id)
      : Promise.reject(new Error('Release pledge via API is not yet enabled in this environment.')),

  // ── Purchase requests & offers ──────────────────────────────────────────

  purchaseRequests: () =>
    USE_MOCK
      ? mock.purchaseRequests()
      : request<BusinessTransaction[]>('/transactions').then((txs) =>
          txs
            .filter(
              (t) =>
                t.type === 'INVOICE_PURCHASE_REQUEST' ||
                t.type === 'INVOICE_PURCHASE_OFFER',
            )
            .map(
              (t) =>
                ({
                  id: t.id,
                  assetId: t.assetId,
                  requestedAt: (t as any).createdAt ?? new Date().toISOString(),
                  status:
                    t.workflowState === 'COMPLETED' && t.type === 'INVOICE_PURCHASE_OFFER'
                      ? 'Offered'
                      : 'Under review',
                  originator: t.counterparties[0] ?? '',
                  acknowledgementStatus: 'PENDING',
                } as PurchaseRequest),
            ),
        ),

  offers: () =>
    USE_MOCK
      ? mock.offers()
      : request<BusinessTransaction[]>('/transactions').then(offersFromTransactions),
  // ── Bond + marketplace ──────────────────────────────────────────────────

  holdings: () =>
    USE_MOCK ? mock.holdings() : request<BondHolding[]>('/portfolio'),

  listings: (): Promise<Listing[]> =>
    USE_MOCK
      ? mock.listings()
      : request<{ items?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>('/marketplace/listings').then((res) => {
          const ls = Array.isArray(res) ? res : ((res as any).items ?? []);
          return ls
            .filter((l: any) => l.status === 'ACTIVE')
            .map(
              (l: any) =>
                ({
                  listingId: l.id,
                  assetId: l.assetId,
                  sellerId: l.sellerId,
                  sellerOrgId: l.sellerOrgId,
                  sellerName: l.sellerId,
                  units: l.remainingQuantity,
                  unitPrice: Number(l.price),
                  status: 'OPEN' as const,
                  createdAt: l.createdAt,
                } as Listing),
            );
        }),

  createListing: (d: Omit<Listing, 'listingId' | 'status' | 'createdAt'>) =>
    USE_MOCK
      ? mock.createListing(d)
      : request<Listing>('/marketplace/listings', {
          method: 'POST',
          body: JSON.stringify({
            assetId: d.assetId,
            quantity: d.units,
            price: d.unitPrice,
            currency: 'INR',
          }),
        }),

  cancelListing: (id: string) =>
    USE_MOCK
      ? mock.cancelListing(id)
      : request(`/marketplace/listings/${id}/cancel`, { method: 'POST' }),

  // With a listingId → secondary-market order; without → primary issuance from the bond itself.
  buyUnits: (assetId: string, units: number, user: User, listingId?: string) =>
    USE_MOCK
      ? mock.buyUnits(assetId, units, user, listingId)
      : listingId
        ? request<BusinessTransaction>(`/marketplace/listings/${listingId}/orders`, {
            method: 'POST',
            body: JSON.stringify({ quantity: units }),
          })
        : request<unknown>(`/bonds/${assetId}/buy`, {
            method: 'POST',
            body: JSON.stringify({ units }),
          }),

  createBond: (d: NewBond, issuerOrgId: string) =>
    USE_MOCK
      ? mock.createBond(d)
      : request<{ assetId: string; ledgerState: string; ledgerTxId: string | null }>('/bonds', {
          method: 'POST',
          body: JSON.stringify({
            projectReference: d.projectReference,
            totalUnits: d.totalUnits,
            unitValue: d.unitValue,
            couponRate: d.couponRate,
            couponFrequency: d.couponFrequency,
            maturityDate: d.maturityDate,
            issueDate: d.issueDate,
            faceValue: d.totalUnits * d.unitValue,
            currency: 'INR',
            // A municipal bond's obligor is the issuing municipality itself.
            obligorId: issuerOrgId,
          }),
        }),

  // Returns the ledger fields exactly as the backend reports them after issuance.
  issueBond: (assetId: string): Promise<{ assetId: string; ledgerState: string; ledgerTxId: string | null }> =>
    USE_MOCK
      ? mock.issueBond(assetId).then((a) => ({ assetId: a.assetId, ledgerState: a.ledger.state, ledgerTxId: a.ledger.transactionId ?? null }))
      : request<{ assetId: string; ledgerState: string; ledgerTxId: string | null }>(`/bonds/${assetId}/issue`, {
          method: 'POST',
          body: JSON.stringify({}),
        }),

  // ── Transactions ─────────────────────────────────────────────────────────

  transactions: () =>
    USE_MOCK ? mock.transactions() : request<BusinessTransaction[]>('/transactions'),

  transaction: (id: string) =>
    USE_MOCK ? mock.transaction(id) : request<BusinessTransaction>(`/transactions/${id}`),

  portfolio: (_u: User) =>
    USE_MOCK ? mock.portfolio(_u) : request<BondHolding[]>('/portfolio'),

  notifications: () =>
    USE_MOCK
      ? mock.notifications()
      : request<Array<{ id: string; title: string; body: string; time: string; unread: boolean }>>(
          '/notifications',
        ),
};

/** Offers derived from the transaction list (the backend has no dedicated offers endpoint). */
export function offersFromTransactions(txs: BusinessTransaction[]): PurchaseOffer[] {
  return txs
            .filter((t) => t.type === 'INVOICE_PURCHASE_OFFER')
            .map(
              (t) =>
                ({
                  offerId: t.id,
                  requestId: t.id,
                  assetId: t.assetId,
                  // The backend records the offering financier's organisation as counterparties[0].
                  financierOrgId: t.counterparties?.[0],
                  offeredAmount: t.amount ?? 0,
                  discountAmount: 0,
                  discountPercent: 0,
                  // The backend does not expose an offer expiry yet; leave empty rather than invent one.
                  expiresAt: (t as any).expiresAt ?? '',
                  status: 'PENDING' as const,
                } as PurchaseOffer),
            );
}

