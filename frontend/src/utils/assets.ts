import type { Asset } from '../types';

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** Short, human-friendly id: first 8 chars of a UUID, otherwise the id itself. */
export const shortId = (id: string) => (UUID_RE.test(id) ? id.slice(0, 8) : id);

/**
 * Display name for an asset. The backend builds titles like
 * "SteelCo — Tata Motors | Invoice <uuid>", so we derive a readable one instead.
 */
export function assetTitle(a?: Asset | null): string {
  if (!a) return '';
  if (a.assetType === 'INVOICE') return `Invoice ${a.invoice?.invoiceNumber || shortId(a.assetId)}`;
  if (a.title && !UUID_RE.test(a.title)) return a.title;
  const ref = a.bond?.projectReference || shortId(a.assetId);
  return `${a.issuerOrOriginator?.name || 'Municipal'} Bond · ${ref}`;
}

/** Secondary line: who owes whom (invoice) or issuer + project (bond). */
export function assetParties(a?: Asset | null): string {
  if (!a) return '';
  if (a.assetType === 'INVOICE') return `${a.issuerOrOriginator?.name} → ${a.obligor?.name}`;
  const b = a.bond;
  const parts = [a.issuerOrOriginator?.name, b ? `${b.couponRate}% coupon` : '', a.dueDateOrMaturity ? `matures ${new Date(a.dueDateOrMaturity).getFullYear()}` : ''];
  return parts.filter(Boolean).join(' · ');
}

export const assetTypeLabel = (t: string) => (t === 'INVOICE' ? 'Invoice' : t === 'MUNICIPAL_BOND' ? 'Municipal bond' : t);

/** "INVOICE_PURCHASE_OFFER" → "Invoice purchase offer" */
export const humanize = (s?: string | null) => {
  if (!s) return '';
  const t = s.replaceAll('_', ' ').toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Case-insensitive match on the fields people search by (title, ids, parties, invoice no., project ref). */
export function matchesSearch(a: Asset, term: string): boolean {
  const t = term.trim().toLowerCase();
  if (!t) return true;
  return [a.title, a.assetId, a.obligor?.name, a.issuerOrOriginator?.name, a.invoice?.invoiceNumber, a.bond?.projectReference, assetTitle(a)]
    .filter(Boolean)
    .some((v) => String(v).toLowerCase().includes(t));
}
