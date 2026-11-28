// I5 PUBLIC purchase and settlement, I6 SINGLE quotes and resale (plan section 14.2).
import type { Express } from 'express';
import { createTestContext, type TestContext } from '../helpers/context';
import { acceptedInvoice, as, inDays, ledgerAsset, login, signAction, testApp, type Session } from '../helpers/actors';

let ctx: TestContext;
let app: Express;
let s: Record<'steelco' | 'tata' | 'citiops' | 'citival' | 'hdfc' | 'priya' | 'citi', Session>;

beforeAll(async () => {
  ctx = await createTestContext();
  app = testApp(ctx);
  s = {
    steelco: await login(app, 'steelco@tasr.demo'),
    tata: await login(app, 'tata@tasr.demo'),
    citiops: await login(app, 'citiops@tasr.demo'),
    citival: await login(app, 'citival@tasr.demo'),
    hdfc: await login(app, 'hdfc@tasr.demo'),
    priya: await login(app, 'priya@tasr.demo'),
    citi: await login(app, 'citi@tasr.demo'),
  };
});
afterAll(async () => {
  await ctx.close();
});

async function holdings(assetId: string): Promise<Record<string, { ownedUnits: string; lockedUnits: string }>> {
  const state = await ctx.emulator.state(`HOLD~${assetId}~`);
  return Object.fromEntries(Object.entries(state).map(([key, value]) => [key.split('~')[2], value as { ownedUnits: string; lockedUnits: string }]));
}

/** Units are conserved: owned units across all holders always equal the frozen supply. */
async function expectConserved(assetId: string) {
  const total = (await ledgerAsset(ctx, assetId)).totalUnits;
  const sum = Object.values(await holdings(assetId)).reduce((acc, h) => acc + BigInt(h.ownedUnits), 0n);
  expect(sum.toString()).toBe(total);
}

async function openPublic(assetId: string, offered = '6000') {
  await signAction(ctx, app, s.steelco, assetId, 'OPEN_OFFERING', { mode: 'PUBLIC', totalUnits: '10000', offeredUnits: offered, closesAt: inDays(7) });
  return (await ledgerAsset(ctx, assetId)).activeOfferingId;
}

async function buy(session: Session, offeringId: string, units: string, drain = true) {
  const api = as(app, session);
  const started = await api.post(`/api/offerings/${offeringId}/purchases`, { units });
  if (started.status !== 201) return { started, confirmed: null, purchaseId: null as string | null };
  const confirmed = await api.post(`/api/purchases/${started.body.purchaseId}/confirm`, { challengeId: started.body.challenge.challengeId, useDemoWallet: true });
  if (drain) await ctx.drain();
  return { started, confirmed, purchaseId: started.body.purchaseId as string };
}

describe('I5 PUBLIC purchase and settlement', () => {
  let assetId: string;
  let offeringId: string;
  beforeAll(async () => {
    assetId = await acceptedInvoice(ctx, app, s);
    offeringId = await openPublic(assetId);
  });

  it('settles a purchase with delivery versus payment', async () => {
    const before = await ctx.container.services.payments.balance('ORG-PRIYA');
    const { purchaseId } = await buy(s.priya, offeringId, '100');
    const settlement = await as(app, s.priya).get(`/api/settlements/${purchaseId}`);
    expect(settlement.body.status).toBe('COMPLETED');
    expect(settlement.body.ownershipStatus).toBe('TRANSFERRED');
    expect(settlement.body.totalMinor).toBe('7000000');
    const h = await holdings(assetId);
    expect(h['ORG-PRIYA'].ownedUnits).toBe('100');
    expect(h['ORG-STEELCO']).toEqual(expect.objectContaining({ ownedUnits: '9900', lockedUnits: '5900' }));
    const after = await ctx.container.services.payments.balance('ORG-PRIYA');
    expect(before.balanceMinor - after.balanceMinor).toBe(7000000n);
    expect((await ctx.container.services.payments.balance('ORG-STEELCO')).balanceMinor).toBe(7000000n);
    const offering = await ctx.db.offering.findUniqueOrThrow({ where: { id: offeringId } });
    expect(offering.availableUnits).toBe(5900n);
    await expectConserved(assetId);
  });

  it('lets only one of two buyers reserve the last units', async () => {
    const remaining = (await ctx.db.offering.findUniqueOrThrow({ where: { id: offeringId } })).availableUnits;
    // Leave 300 units, then two buyers each try to take 200.
    await buy(s.hdfc, offeringId, (remaining - 300n).toString());
    const a = await buy(s.priya, offeringId, '200', false);
    const b = await buy(s.citi, offeringId, '200', false);
    expect(a.confirmed?.status).toBe(202);
    expect(b.confirmed?.status).toBe(202);
    await ctx.drain();
    const views = await Promise.all([as(app, s.priya).get(`/api/purchases/${a.purchaseId}`), as(app, s.citi).get(`/api/purchases/${b.purchaseId}`)]);
    const statuses = views.map((v) => v.body.status).sort();
    expect(statuses).toEqual(['REJECTED', 'RESERVED']);
    expect(views.find((v) => v.body.status === 'REJECTED')?.body.reasonCode).toBe('ERR_INSUFFICIENT_UNITS');
    expect(await ctx.db.simHold.count({ where: { settlementId: { in: [a.purchaseId!, b.purchaseId!] } } })).toBe(1);
    await expectConserved(assetId);
  });

  it('rejects purchases beyond availability, of own offering and after expiry', async () => {
    const tooMany = await as(app, s.priya).post(`/api/offerings/${offeringId}/purchases`, { units: '999999' });
    expect(tooMany.status).toBe(409);
    const own = await as(app, s.steelco).post(`/api/offerings/${offeringId}/purchases`, { units: '1' });
    // The originator holds no purchase permission; the permission check answers before the buyer-equals-seller rule.
    expect(own.status).toBe(403);
    const started = await as(app, s.priya).post(`/api/offerings/${offeringId}/purchases`, { units: '1' });
    await ctx.db.purchaseConsent.update({ where: { purchaseId: started.body.purchaseId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const late = await as(app, s.priya).post(`/api/purchases/${started.body.purchaseId}/confirm`, { challengeId: started.body.challenge.challengeId, useDemoWallet: true });
    expect(late.status).toBe(422);
    expect(late.body.error.code).toBe('PURCHASE_EXPIRED');
  });

  it('cancels a reservation without a hold when the buyer cannot pay', async () => {
    await ctx.db.simAccount.update({ where: { participantId: 'ORG-PRIYA' }, data: { balanceMinor: 1000n } });
    const available = (await ctx.db.offering.findUniqueOrThrow({ where: { id: offeringId } })).availableUnits;
    const { purchaseId } = await buy(s.priya, offeringId, '5');
    const view = await as(app, s.priya).get(`/api/settlements/${purchaseId}`);
    expect(view.body.status).toBe('CANCELLED');
    expect(view.body.reasonCode).toBe('INSUFFICIENT_FUNDS');
    expect((await ctx.db.offering.findUniqueOrThrow({ where: { id: offeringId } })).availableUnits).toBe(available);
    expect(await ctx.db.simPosting.count({ where: { participantId: 'ORG-PRIYA', operation: { settlementId: purchaseId! } } })).toBe(0);
    await ctx.db.simAccount.update({ where: { participantId: 'ORG-PRIYA' }, data: { balanceMinor: 100_000_000n } });
    await expectConserved(assetId);
  });

  it('releases expired reservations that never got a hold', async () => {
    const { started, purchaseId } = await buy(s.priya, offeringId, '3', false);
    expect(started.status).toBe(201);
    // Commit only the reservation, then let the consent lapse before the hold job runs.
    await ctx.drain({ jobTypes: ['LEDGER_SUBMIT'] });
    await ctx.db.purchaseConsent.update({ where: { purchaseId: purchaseId! }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const result = await ctx.container.services.purchases.expire();
    expect(result.releasedReservations).toBe(1);
    await ctx.drain();
    expect((await as(app, s.priya).get(`/api/settlements/${purchaseId}`)).body.status).toBe('CANCELLED');
    expect(await ctx.db.simHold.count({ where: { settlementId: purchaseId! } })).toBe(0);
  });

  it('recovers a lost transfer response by replay and posts funds once', async () => {
    const { purchaseId } = await buy(s.priya, offeringId, '2', false);
    await ctx.drain({ jobTypes: ['LEDGER_SUBMIT', 'PAYMENT_HOLD'] }); // reserve, then hold → transfer queued
    await ctx.emulator.fault('DROP_RESPONSE_AFTER_COMMIT');
    await ctx.drain();
    const view = await as(app, s.priya).get(`/api/settlements/${purchaseId}`);
    expect(view.body.status).toBe('COMPLETED');
    const releases = await ctx.db.simOperation.count({ where: { settlementId: purchaseId!, kind: 'RELEASE' } });
    expect(releases).toBe(1);
    await expectConserved(assetId);
  });

  it('refuses cancellation while a transfer is in flight and hides settlements from others', async () => {
    const { purchaseId } = await buy(s.priya, offeringId, '1', false);
    await ctx.drain({ jobTypes: ['LEDGER_SUBMIT', 'PAYMENT_HOLD'], maxJobs: 2 });
    const challenge = await as(app, s.priya).post(`/api/settlements/${purchaseId}/cancel-challenges`, { reasonCode: 'BUYER_CHANGED_MIND' });
    expect(challenge.status).toBe(409);
    expect(challenge.body.error.code).toBe('TRANSFER_IN_FLIGHT');
    expect((await as(app, s.hdfc).get(`/api/settlements/${purchaseId}`)).status).toBe(404);
    await ctx.drain();
    expect((await as(app, s.priya).get(`/api/settlements/${purchaseId}`)).body.status).toBe('COMPLETED');
  });

  it('lets the buyer cancel a held settlement after the transfer is rejected', async () => {
    const { purchaseId } = await buy(s.priya, offeringId, '4', false);
    await ctx.drain({ jobTypes: ['LEDGER_SUBMIT'], maxJobs: 1 }); // reservation commits
    await ctx.drain({ jobTypes: ['PAYMENT_HOLD'] }); // funds held, transfer queued
    // Freeze trading by moving the ledger clock past the record date, so the transfer is rejected.
    await ctx.emulator.setClock(new Date('2027-01-28T00:00:00Z'));
    await ctx.drain({ jobTypes: ['LEDGER_SUBMIT'] });
    await ctx.emulator.setClock(null);
    const held = await as(app, s.priya).get(`/api/settlements/${purchaseId}`);
    expect(held.body.status).toBe('CANCEL_REQUIRED');
    expect(held.body.reasonCode).toBe('ERR_FINAL_RECORD_DATE');
    expect((await ctx.container.services.payments.balance('ORG-PRIYA')).heldMinor).toBe(280000n);
    const challenge = await as(app, s.priya).post(`/api/settlements/${purchaseId}/cancel-challenges`, { reasonCode: 'TRANSFER_REJECTED' });
    const cancel = await as(app, s.priya).post(`/api/settlements/${purchaseId}/cancel`, { challengeId: challenge.body.challengeId, useDemoWallet: true });
    expect(cancel.status).toBe(202);
    await ctx.drain();
    expect((await as(app, s.priya).get(`/api/settlements/${purchaseId}`)).body.status).toBe('CANCELLED');
    expect((await ctx.container.services.payments.balance('ORG-PRIYA')).heldMinor).toBe(0n);
    await expectConserved(assetId);
  });
});

describe('I6 SINGLE offerings and resale', () => {
  it('sells a whole invoice to an invited institution with seller approval', async () => {
    const assetId = await acceptedInvoice(ctx, app, s);
    await signAction(ctx, app, s.steelco, assetId, 'OPEN_OFFERING', { mode: 'SINGLE', totalUnits: '1', inviteeId: 'ORG-HDFC', closesAt: inDays(5) });
    const offeringId = (await ledgerAsset(ctx, assetId)).activeOfferingId;
    expect((await as(app, s.citi).post(`/api/offerings/${offeringId}/quotes`, { totalMinor: '695000000' })).status).toBe(403);
    const quote = await as(app, s.hdfc).post(`/api/offerings/${offeringId}/quotes`, { totalMinor: '695000000' });
    expect(quote.status).toBe(201);
    const confirmed = await as(app, s.hdfc).post(`/api/quotes/${quote.body.purchaseId}/confirm`, { challengeId: quote.body.challenge.challengeId, useDemoWallet: true });
    expect(confirmed.body.status).toBe('AWAITING_SELLER_APPROVAL');
    const sale = await as(app, s.steelco).post(`/api/quotes/${quote.body.purchaseId}/challenges`);
    const decision = await as(app, s.steelco).post(`/api/quotes/${quote.body.purchaseId}/decision`, { decision: 'ACCEPT', approval: { challengeId: sale.body.challengeId, useDemoWallet: true } });
    expect(decision.status).toBe(202);
    await ctx.drain();
    const settlement = await as(app, s.hdfc).get(`/api/settlements/${quote.body.purchaseId}`);
    expect(settlement.body.status).toBe('COMPLETED');
    expect((await holdings(assetId))['ORG-HDFC'].ownedUnits).toBe('1');
    const asset = await ctx.db.asset.findUniqueOrThrow({ where: { assetId } });
    const hdfcOrg = await ctx.db.organization.findUniqueOrThrow({ where: { ledgerParticipantId: 'ORG-HDFC' } });
    expect(asset.currentOwnerId).toBe(hdfcOrg.id);
    await expectConserved(assetId);
  });

  it('records a seller rejection without touching the ledger', async () => {
    const assetId = await acceptedInvoice(ctx, app, s);
    await signAction(ctx, app, s.steelco, assetId, 'OPEN_OFFERING', { mode: 'SINGLE', totalUnits: '1', inviteeId: 'ORG-HDFC', closesAt: inDays(5) });
    const offeringId = (await ledgerAsset(ctx, assetId)).activeOfferingId;
    const quote = await as(app, s.hdfc).post(`/api/offerings/${offeringId}/quotes`, { totalMinor: '600000000' });
    await as(app, s.hdfc).post(`/api/quotes/${quote.body.purchaseId}/confirm`, { challengeId: quote.body.challenge.challengeId, useDemoWallet: true });
    const decision = await as(app, s.steelco).post(`/api/quotes/${quote.body.purchaseId}/decision`, { decision: 'REJECT', reasonCode: 'PRICE_TOO_LOW' });
    expect(decision.body.status).toBe('SELLER_REJECTED');
    expect(await ctx.db.ledgerOperation.count({ where: { subjectId: quote.body.purchaseId } })).toBe(0);
  });

  it('runs a public resale through the same settlement path', async () => {
    const assetId = await acceptedInvoice(ctx, app, s);
    const primary = await openPublic(assetId, '1000');
    await buy(s.priya, primary, '100');
    const listing = await signAction(ctx, app, s.priya, assetId, 'CREATE_RESALE', { mode: 'PUBLIC', units: '50', unitPriceMinor: '71000', closesAt: inDays(3) });
    expect(listing.approval?.status).toBe(202);
    const resale = await ctx.db.offering.findFirstOrThrow({ where: { assetId, secondary: true } });
    expect(resale.status).toBe('OPEN');
    const tooMuch = await as(app, s.priya).post(`/api/assets/${assetId}/challenges`, { action: 'CREATE_RESALE', terms: { mode: 'PUBLIC', units: '60', unitPriceMinor: '71000', closesAt: inDays(3) } });
    expect(tooMuch.status).toBe(409);
    expect(tooMuch.body.error.code).toBe('ERR_INSUFFICIENT_FREE_UNITS');
    const { purchaseId } = await buy(s.hdfc, resale.id, '50');
    expect((await as(app, s.hdfc).get(`/api/settlements/${purchaseId}`)).body.status).toBe('COMPLETED');
    const h = await holdings(assetId);
    expect(h['ORG-PRIYA'].ownedUnits).toBe('50');
    expect(h['ORG-HDFC'].ownedUnits).toBe('50');
    expect((await ledgerAsset(ctx, assetId)).activeOfferingId).toBe(primary);
    await expectConserved(assetId);
  });

  it('restricts institutional resale to institutions and the exact deal total', async () => {
    const assetId = await acceptedInvoice(ctx, app, s);
    await signAction(ctx, app, s.steelco, assetId, 'OPEN_OFFERING', { mode: 'SINGLE', totalUnits: '1', inviteeId: 'ORG-HDFC', closesAt: inDays(5) });
    const offeringId = (await ledgerAsset(ctx, assetId)).activeOfferingId;
    const quote = await as(app, s.hdfc).post(`/api/offerings/${offeringId}/quotes`, { totalMinor: '695000000' });
    await as(app, s.hdfc).post(`/api/quotes/${quote.body.purchaseId}/confirm`, { challengeId: quote.body.challenge.challengeId, useDemoWallet: true });
    const sale = await as(app, s.steelco).post(`/api/quotes/${quote.body.purchaseId}/challenges`);
    await as(app, s.steelco).post(`/api/quotes/${quote.body.purchaseId}/decision`, { decision: 'ACCEPT', approval: { challengeId: sale.body.challengeId, useDemoWallet: true } });
    await ctx.drain();
    // HDFC resells the whole invoice to Citi at a fixed deal total.
    await signAction(ctx, app, s.hdfc, assetId, 'CREATE_RESALE', { mode: 'SINGLE', units: '1', dealTotalMinor: '700000000', inviteeId: 'ORG-CITI', closesAt: inDays(3) });
    const resale = await ctx.db.offering.findFirstOrThrow({ where: { assetId, secondary: true } });
    const wrongTotal = await as(app, s.citi).post(`/api/offerings/${resale.id}/quotes`, { totalMinor: '690000000' });
    expect(wrongTotal.status).toBe(422);
    const citiQuote = await as(app, s.citi).post(`/api/offerings/${resale.id}/quotes`, { totalMinor: '700000000' });
    const confirmed = await as(app, s.citi).post(`/api/quotes/${citiQuote.body.purchaseId}/confirm`, { challengeId: citiQuote.body.challenge.challengeId, useDemoWallet: true });
    expect(confirmed.body.status).toBe('RESERVATION_PENDING'); // resale listings carry the seller's signed deal
    await ctx.drain();
    expect((await as(app, s.citi).get(`/api/settlements/${citiQuote.body.purchaseId}`)).body.status).toBe('COMPLETED');
    expect((await holdings(assetId))['ORG-CITI'].ownedUnits).toBe('1');
    await expectConserved(assetId);
  });
});
