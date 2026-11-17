import { useAuth } from '../app/providers';
import { useOrgMatch } from './useOrgMatch';
import type { Asset, BusinessTransaction } from '../types';

// Roles whose job is to see activity across the network.
const NETWORK_WIDE = new Set(['VERIFIER', 'CITI_OPERATIONS', 'NETWORK_ADMIN', 'REGULATOR_OBSERVER']);

/**
 * Predicate: is this transaction relevant to the signed-in organisation?
 * The backend currently returns every transaction to every user, so the UI narrows it to
 * transactions where we are a counterparty or that concern an asset we issued, owe or own.
 * (UX only — data scoping must still be enforced by the backend.)
 */
export function useInvolvement(assets: Asset[]) {
  const { user } = useAuth();
  const isMine = useOrgMatch();
  return (t: BusinessTransaction) => {
    if (!user) return false;
    if (NETWORK_WIDE.has(user.role)) return true;
    const cps = t.counterparties || [];
    if (cps.includes(user.organizationId || '') || cps.includes(user.organization) || cps.includes(user.id)) return true;
    const a = assets.find((x) => x.assetId === t.assetId);
    return !!a && (isMine(a.issuerOrOriginator) || isMine(a.obligor) || isMine(a.currentOwner));
  };
}

// Financiers review evidence for due diligence while an invoice is in their financing queue.
const FINANCIER = new Set(['CITI_BUYER', 'BANK_FINANCIER']);
const OPEN_FOR_FINANCING = new Set(['NONE', 'REQUESTED_TO_CITI', 'OFFERED']);

/**
 * Predicate: may the signed-in user see this asset's evidence documents?
 *  - parties to the asset (issuer/originator, obligor, current owner)
 *  - network-wide roles (verifier, Citi operations, admin, regulator)
 *  - financiers, for invoices still open for financing (due diligence)
 *  - anyone, for municipal bond documents (public offering material)
 * UX only — the backend must still scope document access.
 */
export function useDocumentAccess() {
  const { user } = useAuth();
  const isMine = useOrgMatch();
  return (a: Asset) => {
    if (!user) return false;
    if (a.assetType === 'MUNICIPAL_BOND') return true;
    if (NETWORK_WIDE.has(user.role)) return true;
    if (isMine(a.issuerOrOriginator) || isMine(a.obligor) || isMine(a.currentOwner)) return true;
    return FINANCIER.has(user.role) && OPEN_FOR_FINANCING.has(a.invoice?.purchaseStatus || 'NONE') && a.pledgeStatus === 'FREE';
  };
}
