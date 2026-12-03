/**
 * offers.mock.ts
 * In-memory mock service for DirectOffer negotiation rounds.
 * Follows the same conventions as index.ts: `wait()` for latency simulation,
 * mutable in-memory arrays, and promise-returning async functions.
 */

import type { DirectOffer, QuoteRound } from '../../types/offer';

// ---------------------------------------------------------------------------
// Latency helper — matches the 420 ms default used across the mock layer
// ---------------------------------------------------------------------------
const MOCK_LATENCY_MS = 420;
const wait = (ms = MOCK_LATENCY_MS) => new Promise<void>((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// ID helpers
// ---------------------------------------------------------------------------
let offerSeq = 100;
const nextOfferId = () => `OFFER-${String(++offerSeq).padStart(4, '0')}`;

// ---------------------------------------------------------------------------
// Seed data
// Two completed-negotiation offers and one still-open offer so the UI has
// useful variety.  Org IDs match the identities defined in seed.ts.
// ---------------------------------------------------------------------------
const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;

/** Build a seeded ISO timestamp relative to a fixed base so data is stable. */
const baseTime = new Date('2026-11-16T10:00:00.000Z').getTime();
const isoOffset = (offsetMs: number) => new Date(baseTime + offsetMs).toISOString();

const seedOffers: DirectOffer[] = [
  // -------------------------------------------------------------------------
  // Offer 1: SteelCo → Citi Buyer, invoice INV-2026-0142
  // Three rounds, finalized as AGREED
  // -------------------------------------------------------------------------
  {
    offerId: 'OFFER-0001',
    invoiceAssetId: 'INV-2026-0142',
    originatorOrgId: 'steelco',
    receiverOrgId: 'citi-buyer',
    status: 'AGREED',
    rounds: [
      {
        roundNumber: 1,
        proposingParty: 'ORIGINATOR',
        units: 100,
        unitPrice: 95000,
        totalDealValue: 9500000,
        note: 'Opening offer for INV-2026-0142 at 95% of face value.',
        timestamp: isoOffset(0),
        status: 'COUNTER_PROPOSED',
      },
      {
        roundNumber: 2,
        proposingParty: 'RECEIVER',
        units: 100,
        unitPrice: 93000,
        totalDealValue: 9300000,
        note: 'Counter at 93% — credit risk premium applied.',
        timestamp: isoOffset(2 * 60 * 60 * 1000), // +2 h
        status: 'COUNTER_PROPOSED',
      },
      {
        roundNumber: 3,
        proposingParty: 'ORIGINATOR',
        units: 100,
        unitPrice: 93000,
        totalDealValue: 9300000,
        note: 'Accepted counter-offer.',
        timestamp: isoOffset(5 * 60 * 60 * 1000), // +5 h
        status: 'ACCEPTED',
      },
    ],
    createdAt: isoOffset(0),
    expiresAt: isoOffset(FORTY_EIGHT_HOURS_MS),
  },

  // -------------------------------------------------------------------------
  // Offer 2: SteelCo → HDFC Bank, invoice INV-2026-0146
  // Two rounds, receiver rejected
  // -------------------------------------------------------------------------
  {
    offerId: 'OFFER-0002',
    invoiceAssetId: 'INV-2026-0146',
    originatorOrgId: 'steelco',
    receiverOrgId: 'hdfc',
    status: 'REJECTED',
    rounds: [
      {
        roundNumber: 1,
        proposingParty: 'ORIGINATOR',
        units: 80,
        unitPrice: 108000,
        totalDealValue: 8640000,
        note: 'Requesting 97% of face value for short-tenor instrument.',
        timestamp: isoOffset(0),
        status: 'COUNTER_PROPOSED',
      },
      {
        roundNumber: 2,
        proposingParty: 'RECEIVER',
        units: 80,
        unitPrice: 108000,
        totalDealValue: 8640000,
        note: 'Rejected — HDFC risk limits exceeded for this obligor.',
        timestamp: isoOffset(3 * 60 * 60 * 1000),
        status: 'REJECTED',
      },
    ],
    createdAt: isoOffset(0),
    expiresAt: isoOffset(FORTY_EIGHT_HOURS_MS),
  },

  // -------------------------------------------------------------------------
  // Offer 3: SteelCo → Citi Buyer, invoice INV-2026-0147
  // One round open — awaiting receiver response
  // -------------------------------------------------------------------------
  {
    offerId: 'OFFER-0003',
    invoiceAssetId: 'INV-2026-0147',
    originatorOrgId: 'steelco',
    receiverOrgId: 'citi-buyer',
    status: 'PENDING',
    rounds: [
      {
        roundNumber: 1,
        proposingParty: 'ORIGINATOR',
        units: 60,
        unitPrice: 102000,
        totalDealValue: 6120000,
        note: 'Initial offer at 97% face for Ashok Leyland invoice.',
        timestamp: isoOffset(0),
        status: 'PENDING_RESPONSE',
      },
    ],
    createdAt: isoOffset(0),
    expiresAt: isoOffset(FORTY_EIGHT_HOURS_MS),
  },
];

// Mutable in-memory store — mirrors the pattern in seed.ts / index.ts
const directOffers: DirectOffer[] = [...seedOffers];

// ---------------------------------------------------------------------------
// Helper: mutate offer's updatedAt (DirectOffer has no updatedAt in the type,
// so we use expiresAt/createdAt only; we keep the round's timestamp as the
// record of activity — no extra field mutation needed).
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Returns all offers where the given org is either the originator or receiver.
 */
export async function getOffersForOrg(orgId: string): Promise<DirectOffer[]> {
  await wait();
  return directOffers.filter(
    (o) => o.originatorOrgId === orgId || o.receiverOrgId === orgId,
  );
}

/**
 * Returns a single offer by ID, or `undefined` if not found.
 */
export async function getOffer(offerId: string): Promise<DirectOffer | undefined> {
  await wait();
  return directOffers.find((o) => o.offerId === offerId);
}

/**
 * Creates a new DirectOffer with round 1 populated from `initialRound`.
 * Automatically sets `expiresAt` = now + 48 h and `status` = 'PENDING'.
 */
export async function createOffer(
  invoiceAssetId: string,
  originatorOrgId: string,
  receiverOrgId: string,
  initialRound: Omit<QuoteRound, 'roundNumber' | 'timestamp' | 'status'>,
): Promise<DirectOffer> {
  await wait();
  const now = new Date();
  const round1: QuoteRound = {
    ...initialRound,
    roundNumber: 1,
    totalDealValue: initialRound.units * initialRound.unitPrice,
    timestamp: now.toISOString(),
    status: 'PENDING_RESPONSE',
  };
  const offer: DirectOffer = {
    offerId: nextOfferId(),
    invoiceAssetId,
    originatorOrgId,
    receiverOrgId,
    status: 'PENDING',
    rounds: [round1],
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + FORTY_EIGHT_HOURS_MS).toISOString(),
  };
  directOffers.unshift(offer);
  return { ...offer, rounds: [...offer.rounds] };
}

/**
 * Proposes the next negotiation round.
 *
 * Rules:
 * - Max 10 rounds enforced (throws "Max 10 rounds reached" if exceeded).
 * - `totalDealValue` = units × unitPrice.
 * - New round status is always 'PENDING_RESPONSE'.
 * - If the proposing party is responding to the last round from the other party
 *   and both units and unitPrice match (implicit accept), the round and offer
 *   are both set to 'ACCEPTED' and offer status is 'AGREED'.
 */
export async function proposeRound(
  offerId: string,
  proposingParty: 'ORIGINATOR' | 'RECEIVER',
  round: { units: number; unitPrice: number; note?: string },
): Promise<DirectOffer> {
  await wait();
  const offer = directOffers.find((o) => o.offerId === offerId);
  if (!offer) throw new Error(`Offer ${offerId} not found`);

  if (offer.rounds.length >= 10) {
    throw new Error('Max 10 rounds reached');
  }

  const totalDealValue = round.units * round.unitPrice;
  const newRoundNumber = offer.rounds.length + 1;

  // Check implicit acceptance: proposing party is responding to the other
  // party's last pending round with identical terms.
  const lastRound = offer.rounds[offer.rounds.length - 1];
  const isResponseToOtherParty =
    lastRound &&
    lastRound.proposingParty !== proposingParty &&
    lastRound.status === 'PENDING_RESPONSE';
  const termsMatch =
    isResponseToOtherParty &&
    lastRound.units === round.units &&
    lastRound.unitPrice === round.unitPrice;

  const newRoundStatus: QuoteRound['status'] = termsMatch ? 'ACCEPTED' : 'PENDING_RESPONSE';

  // Mark the previous round as COUNTER_PROPOSED if not accepting
  if (!termsMatch && lastRound && lastRound.status === 'PENDING_RESPONSE') {
    lastRound.status = 'COUNTER_PROPOSED';
  }

  const newRound: QuoteRound = {
    roundNumber: newRoundNumber,
    proposingParty,
    units: round.units,
    unitPrice: round.unitPrice,
    totalDealValue,
    note: round.note,
    timestamp: new Date().toISOString(),
    status: newRoundStatus,
  };

  offer.rounds.push(newRound);

  if (termsMatch) {
    offer.status = 'AGREED';
  } else {
    offer.status = 'COUNTER_PROPOSED';
  }

  return { ...offer, rounds: [...offer.rounds] };
}

/**
 * Marks a specific round as ACCEPTED and sets the offer status to 'AGREED'.
 * Also records a notional settlement deadline (expiresAt refreshed to now + 48 h).
 */
export async function acceptRound(
  offerId: string,
  roundNumber: number,
): Promise<DirectOffer> {
  await wait();
  const offer = directOffers.find((o) => o.offerId === offerId);
  if (!offer) throw new Error(`Offer ${offerId} not found`);

  const round = offer.rounds.find((r) => r.roundNumber === roundNumber);
  if (!round) throw new Error(`Round ${roundNumber} not found in offer ${offerId}`);

  round.status = 'ACCEPTED';
  offer.status = 'AGREED';
  // Refresh expiry to give settlement time
  offer.expiresAt = new Date(Date.now() + FORTY_EIGHT_HOURS_MS).toISOString();

  return { ...offer, rounds: [...offer.rounds] };
}

/**
 * Marks a specific round as REJECTED and sets the offer status to 'REJECTED'.
 * Optional `reason` is appended to the round's note.
 */
export async function rejectRound(
  offerId: string,
  roundNumber: number,
  reason?: string,
): Promise<DirectOffer> {
  await wait();
  const offer = directOffers.find((o) => o.offerId === offerId);
  if (!offer) throw new Error(`Offer ${offerId} not found`);

  const round = offer.rounds.find((r) => r.roundNumber === roundNumber);
  if (!round) throw new Error(`Round ${roundNumber} not found in offer ${offerId}`);

  if (reason) {
    round.note = round.note ? `${round.note} — ${reason}` : reason;
  }
  round.status = 'REJECTED';
  offer.status = 'REJECTED';

  return { ...offer, rounds: [...offer.rounds] };
}

/**
 * Checks whether the offer has passed its `expiresAt` deadline.
 * If so, transitions the offer status to 'EXPIRED'.
 */
export async function checkExpiry(offerId: string): Promise<DirectOffer> {
  await wait();
  const offer = directOffers.find((o) => o.offerId === offerId);
  if (!offer) throw new Error(`Offer ${offerId} not found`);

  if (
    offer.expiresAt &&
    new Date(offer.expiresAt).getTime() < Date.now() &&
    offer.status !== 'AGREED' &&
    offer.status !== 'REJECTED'
  ) {
    offer.status = 'EXPIRED';
  }

  return { ...offer, rounds: [...offer.rounds] };
}

/** Stable API-shaped facade; feature code accesses it only through api-client. */
export const offersM = {
  createOffer,
  getOffersByReceiver: async (orgId: string) => (await getOffersForOrg(orgId)).filter((offer) => offer.receiverOrgId === orgId),
  getOffersByOriginator: async (orgId: string) => (await getOffersForOrg(orgId)).filter((offer) => offer.originatorOrgId === orgId),
  getOffersForOrg,
  getOffer: getOffer,
  acceptOffer: acceptRound,
  rejectOffer: rejectRound,
  proposeCounter: proposeRound,
  checkExpiry,
};
