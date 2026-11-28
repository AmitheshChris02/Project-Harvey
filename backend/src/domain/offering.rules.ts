// Offering arithmetic mirroring contract/offering.go (OpenOffering, offeringPrice) and
// contract/resale.go, so invalid splits are explained before a ledger call.
import { INT64_MAX, QuantityError, divExact, parseQuantity } from '../lib/money';

export type OfferingPreview = {
  totalUnits: string;
  offeredUnits: string;
  retainedUnits: string;
  unitFaceMinor: string;
  unitPriceMinor: string | null;
  grossRaiseMinor: string | null;
};

export type PreviewInput = {
  mode: 'PUBLIC' | 'SINGLE';
  totalUnits: string;
  offeredUnits: string;
  faceValueMinor: string;
  minUnits: string;
  maxUnits: string;
  /** Supply already fixed on the ledger (first offering, or AT_REGISTRATION bonds). */
  fixedTotalUnits?: string | null;
  /** Bonds: price fixed at registration. */
  issueUnitPriceMinor?: string | null;
  /** Invoices: accepted valuation amount. */
  valuationAmountMinor?: string | null;
};

export function previewOffering(input: PreviewInput): OfferingPreview {
  const total = parseQuantity(input.totalUnits);
  const offered = parseQuantity(input.offeredUnits);
  const min = parseQuantity(input.minUnits);
  const max = parseQuantity(input.maxUnits);
  if (total < min || total > max || offered > total) throw new QuantityError('ERR_INVALID_SUPPLY');
  if (input.fixedTotalUnits && input.totalUnits !== input.fixedTotalUnits) throw new QuantityError('ERR_INVALID_SUPPLY');
  if (input.mode === 'SINGLE' && offered !== total) throw new QuantityError('ERR_INVALID_SINGLE_OFFER');
  const unitFace = divExact(parseQuantity(input.faceValueMinor), total);
  let unitPrice: bigint | null = null;
  if (input.mode === 'PUBLIC') {
    if (input.issueUnitPriceMinor) unitPrice = parseQuantity(input.issueUnitPriceMinor);
    else if (input.valuationAmountMinor) unitPrice = divExact(parseQuantity(input.valuationAmountMinor), total);
    else throw new QuantityError('ERR_INVALID_VALUATION');
    if (unitPrice > INT64_MAX / offered) throw new QuantityError('ERR_INVALID_OFFER_PRICE');
  }
  return {
    totalUnits: total.toString(),
    offeredUnits: offered.toString(),
    retainedUnits: (total - offered).toString(),
    unitFaceMinor: unitFace.toString(),
    unitPriceMinor: unitPrice?.toString() ?? null,
    grossRaiseMinor: unitPrice !== null ? (unitPrice * offered).toString() : null,
  };
}

/** Units the holder can still list or pledge. */
export function freeUnits(holding: { ownedUnits: bigint; lockedUnits: bigint } | null): bigint {
  if (!holding) return 0n;
  return holding.ownedUnits - holding.lockedUnits;
}
