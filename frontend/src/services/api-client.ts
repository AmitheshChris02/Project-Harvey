/**
 * api-client.ts
 *
 * All calls go to the real backend (VITE_USE_MOCK=false).
 * When VITE_USE_MOCK is explicitly "true" the mock layer is used instead.
 */
import type { Asset, User, Listing, BusinessTransaction, BondHolding, PurchaseRequest, PurchaseOffer } from '../types';
import { mock } from './mock';
import type { DirectOffer } from '../types/offer';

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
    try { msg = (JSON.parse(text) as any).error ?? text; } catch { msg = text; }
    throw new Error(msg || `API error ${res.status}`);
  }
  return res.json() as Promise<T>;
}

async function fetchOfferTxId(assetId: string): Promise<string> {
  const txs = await request<Array<{ id: string; type: string; assetId: string }>>('/transactions');
  const offer = txs.find((t) => t.assetId === assetId && t.type === 'INVOICE_PURCHASE_OFFER');
  if (!offer) throw new Error('No pending offer found for this invoice');
  return offer.id;
}

export const api = {
  // Demo data: direct-offer, KYC, and directory endpoints are mock-backed until deployed.
  createDirectOffer: (invoiceAssetId: string, originatorOrgId: string, receiverOrgId: string, initialRound: Parameters<typeof mock.offersM.createOffer>[3]) => USE_MOCK ? mock.offersM.createOffer(invoiceAssetId, originatorOrgId, receiverOrgId, initialRound) : request<DirectOffer>('/offers', { method: 'POST', body: JSON.stringify({ invoiceAssetId, originatorOrgId, receiverOrgId, initialRound }) }),
  getIncomingOffers: (orgId: string) => USE_MOCK ? mock.offersM.getOffersForOrg(orgId) : request<DirectOffer[]>(`/offers/incoming?orgId=${orgId}`),
  getOutgoingOffers: (orgId: string) => USE_MOCK ? mock.offersM.getOffersForOrg(orgId) : request<DirectOffer[]>(`/offers/outgoing?orgId=${orgId}`),
  getOfferDetail: (id: string) => USE_MOCK ? mock.offersM.getOffer(id) : request<DirectOffer>(`/offers/${id}`),
  acceptDirectOffer: (id: string, round: number) => USE_MOCK ? mock.offersM.acceptOffer(id, round) : request<DirectOffer>(`/offers/${id}/accept`, { method: 'POST', body: JSON.stringify({ round }) }),
  rejectDirectOffer: (id: string, round: number, reason?: string) => USE_MOCK ? mock.offersM.rejectOffer(id, round, reason) : request<DirectOffer>(`/offers/${id}/reject`, { method: 'POST', body: JSON.stringify({ round, reason }) }),
  proposeCounter: (id: string, party: 'ORIGINATOR' | 'RECEIVER', round: { units: number; unitPrice: number; note?: string }) => USE_MOCK ? mock.offersM.proposeCounter(id, party, round) : request<DirectOffer>(`/offers/${id}/counter`, { method: 'POST', body: JSON.stringify({ party, ...round }) }),
  // KYC is intentionally local until the onboarding service is deployed.
  getKycStatus: (id: string) => mock.kycM.getKycStatus(id),
  submitKyc: (id: string, data: Parameters<typeof mock.kycM.submitKyc>[1]) => mock.kycM.submitKyc(id, data),
  searchOrgs: (query: string) => USE_MOCK ? mock.orgsM.searchOrgs(query) : request(`/orgs/search?q=${encodeURIComponent(query)}`),
  me: (_id: string) =>
    USE_MOCK ? mock.me(_id) : request<User>('/me'),

  assets: (p: Record<string, string | number | undefined> = {}) =>
    USE_MOCK
      ? mock.assets(p)
      : request<Asset[]>(
          '/assets?' +
            new URLSearchParams(
              Object.entries(p)
                .filter(([, v]) => v !== undefined)
                .map(([k, v]) => [k, String(v)]),
            ),
        ),

  asset: (id: string) =>
    USE_MOCK ? mock.asset(id) : request<Asset>(`/assets/${id}`),

  history: (id: string) =>
    USE_MOCK ? mock.history(id) : request<unknown[]>(`/assets/${id}/history`),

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
      ? mock.acknowledge(id) // mock has no separate verify — acknowledge is closest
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
      : request<BusinessTransaction[]>('/transactions').then((txs) =>
          txs
            .filter((t) => t.type === 'INVOICE_PURCHASE_OFFER')
            .map(
              (t) =>
                ({
                  offerId: t.id,
                  requestId: t.id,
                  assetId: t.assetId,
                  offeredAmount: t.amount ?? 0,
                  discountAmount: 0,
                  discountPercent: 0,
                  expiresAt: new Date(Date.now() + 86400000 * 3).toISOString(),
                  status: 'PENDING' as const,
                } as PurchaseOffer),
            ),
        ),

  // ── Bond + marketplace ──────────────────────────────────────────────────

  holdings: () =>
    USE_MOCK ? mock.holdings() : request<BondHolding[]>('/portfolio'),

  listings: () =>
    USE_MOCK
      ? mock.listings()
      : request<{ items?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>('/marketplace/listings').then((res) => {
          // Backend returns a pagination wrapper { items, total, limit, offset }
          const ls = Array.isArray(res) ? res : ((res as any).items ?? []);
          return ls
            .filter((l: any) => l.status === 'ACTIVE')
            .map(
              (l: any) =>
                ({
                  listingId: l.id,
                  assetId: l.assetId,
                  sellerId: l.sellerId,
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

  buyUnits: (assetId: string, units: number, user: User, listingId?: string) =>
    USE_MOCK
      ? mock.buyUnits(assetId, units, user, listingId)
      : request<BusinessTransaction>(
          `/marketplace/listings/${listingId ?? assetId}/orders`,
          { method: 'POST', body: JSON.stringify({ quantity: units }) },
        ),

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
