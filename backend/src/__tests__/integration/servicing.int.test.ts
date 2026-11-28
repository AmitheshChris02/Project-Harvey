// I7 invoice servicing and I8 municipal bond on the same rail (plan section 14.2).
import type { Express } from 'express';
import { createTestContext, type TestContext } from '../helpers/context';
import { acceptedInvoice, as, inDays, ledgerAsset, login, signAction, testApp, type Session } from '../helpers/actors';
import { buildSimplePdf } from '../../lib/pdf/simple-pdf';

let ctx: TestContext;
let app: Express;
let s: Record<'steelco' | 'tata' | 'citiops' | 'citival' | 'citichecker' | 'priya' | 'chennai', Session>;

beforeAll(async () => {
  ctx = await createTestContext();
  app = testApp(ctx);
  s = {
    steelco: await login(app, 'steelco@tasr.demo'),
    tata: await login(app, 'tata@tasr.demo'),
    citiops: await login(app, 'citiops@tasr.demo'),
    citival: await login(app, 'citival@tasr.demo'),
    citichecker: await login(app, 'citichecker@tasr.demo'),
    priya: await login(app, 'priya@tasr.demo'),
    chennai: await login(app, 'chennai@tasr.demo'),
  };
});
afterAll(async () => {
  await ctx.close();
});

async function at(date: string) {
  await ctx.emulator.setClock(new Date(`${date}T06:00:00Z`));
  const tick = await as(app, s.citiops).post('/api/operations/servicing/tick', {});
  expect(tick.status).toBe(200);
  await ctx.drain();
  return tick.body;
}

async function buy(session: Session, offeringId: string, units: string) {
  const started = await as(app, session).post(`/api/offerings/${offeringId}/purchases`, { units });
  await as(app, session).post(`/api/purchases/${started.body.purchaseId}/confirm`, { challengeId: started.body.challenge.challengeId, useDemoWallet: true });
  await ctx.drain();
}

async function payment(assetId: string, paymentId: string) {
  const view = await as(app, s.citiops).get(`/api/assets/${assetId}/servicing`);
  return view.body.payments.find((p: { paymentId: string }) => p.paymentId === paymentId);
}

async function payOut(assetId: string, paymentId: string) {
  expect((await as(app, s.citiops).post(`/api/operations/payouts/${assetId}/${paymentId}/prepare`)).status).toBe(202);
  await ctx.drain();
  const digest = (await payment(assetId, paymentId)).payout.digest;
  const self = await as(app, s.citiops).post(`/api/operations/payouts/${assetId}/${paymentId}/approve`, { digest });
  expect(self.status).toBe(403);
  expect(self.body.error.code).toBe('MAKER_CHECKER');
  const wrong = await as(app, s.citichecker).post(`/api/operations/payouts/${assetId}/${paymentId}/approve`, { digest: 'a'.repeat(64) });
  expect(wrong.status).toBe(422);
  expect((await as(app, s.citichecker).post(`/api/operations/payouts/${assetId}/${paymentId}/approve`, { digest })).status).toBe(202);
  await ctx.drain();
}

describe('I7 invoice servicing', () => {
  let assetId: string;
  beforeAll(async () => {
    assetId = await acceptedInvoice(ctx, app, s);
    await signAction(ctx, app, s.steelco, assetId, 'OPEN_OFFERING', { mode: 'PUBLIC', totalUnits: '10000', offeredUnits: '6000', closesAt: inDays(5) });
    const offeringId = (await ledgerAsset(ctx, assetId)).activeOfferingId;
    await buy(s.priya, offeringId, '3');
  });
  afterAll(async () => {
    await ctx.emulator.setClock(null);
  });

  it('takes the record-date snapshot and freezes trading', async () => {
    const tick = await at('2027-01-27');
    expect(tick.snapshots).toBe(1);
    const p = await payment(assetId, 'PRINCIPAL-1');
    expect(p.snapshotTaken).toBe(true);
    const snapshot = (await ctx.emulator.state(`SNAPSHOT~${assetId}~PRINCIPAL-1`))[`SNAPSHOT~${assetId}~PRINCIPAL-1`] as { holders: Array<{ holderId: string; units: string }> };
    expect(snapshot.holders).toEqual(expect.arrayContaining([{ holderId: 'ORG-PRIYA', units: '3' }, { holderId: 'ORG-STEELCO', units: '9997' }]));
    const listing = await as(app, s.priya).post(`/api/assets/${assetId}/challenges`, { action: 'CREATE_RESALE', terms: { mode: 'PUBLIC', units: '1', unitPriceMinor: '1', closesAt: inDays(2) } });
    expect(listing.status).toBe(201); // challenge is built from projections; the ledger enforces the freeze
    await as(app, s.priya).post(`/api/assets/${assetId}/resale-listings`, { challengeId: listing.body.challengeId, useDemoWallet: true });
    await ctx.drain();
    const op = await ctx.db.ledgerOperation.findFirstOrThrow({ where: { subjectId: assetId, functionName: 'CreateResaleListing' }, orderBy: { createdAt: 'desc' } });
    expect(op.errorCode).toBe('ERR_FINAL_RECORD_DATE');
    expect((await at('2027-01-27')).snapshots).toBe(0); // idempotent
  });

  it('marks the payment due, then overdue, and refuses payout before funding', async () => {
    await at('2027-01-30');
    expect((await payment(assetId, 'PRINCIPAL-1')).status).toBe('AWAITING_COLLECTION');
    await at('2027-01-31');
    expect((await payment(assetId, 'PRINCIPAL-1')).status).toBe('OVERDUE');
    const early = await as(app, s.citiops).post(`/api/operations/payouts/${assetId}/PRINCIPAL-1/prepare`);
    expect(early.status).toBe(409);
  });

  it('records partial and final collections and rejects excess and reused references', async () => {
    expect((await as(app, s.citiops).post('/api/operations/collections', { assetId, paymentId: 'PRINCIPAL-1', amountMinor: '500000000', reference: 'TATA-NEFT-001' })).status).toBe(202);
    await ctx.drain();
    expect((await payment(assetId, 'PRINCIPAL-1')).status).toBe('PARTIALLY_FUNDED');
    const reused = await as(app, s.citiops).post('/api/operations/collections', { assetId, paymentId: 'PRINCIPAL-1', amountMinor: '1', reference: 'TATA-NEFT-001' });
    expect(reused.status).toBe(409);
    expect(reused.body.error.code).toBe('ERR_RECEIPT_REUSED');
    const excess = await as(app, s.citiops).post('/api/operations/collections', { assetId, paymentId: 'PRINCIPAL-1', amountMinor: '300000000', reference: 'TATA-NEFT-002' });
    expect(excess.status).toBe(409);
    expect(excess.body.error.code).toBe('ERR_EXCESS_COLLECTION');
    expect((await as(app, s.citiops).post('/api/operations/collections', { assetId, paymentId: 'PRINCIPAL-1', amountMinor: '225000000', reference: 'TATA-NEFT-003' })).status).toBe(202);
    await ctx.drain();
    const funded = await payment(assetId, 'PRINCIPAL-1');
    expect(funded.status).toBe('FUNDED');
    expect(funded.outstandingMinor).toBe('0');
  });

  it('pays holders through maker-checker, retries a failed item and redeems', async () => {
    const priyaBefore = (await ctx.container.services.payments.balance('ORG-PRIYA')).balanceMinor;
    ctx.container.services.servicing.failNextPayoutFor.add('ORG-PRIYA');
    await payOut(assetId, 'PRINCIPAL-1');
    let p = await payment(assetId, 'PRINCIPAL-1');
    const items = Object.fromEntries(p.payout.items.map((i: { holderId: string; amountMinor: string; status: string }) => [i.holderId, i]));
    expect(items['ORG-PRIYA'].amountMinor).toBe('217500'); // 725000000 * 3 / 10000
    expect(items['ORG-STEELCO'].amountMinor).toBe('724782500');
    expect(items['ORG-PRIYA'].status).toBe('FAILED');
    expect(p.status).not.toBe('CLOSED');
    expect((await as(app, s.citiops).post(`/api/operations/payouts/${assetId}/PRINCIPAL-1/retry`)).body.retried).toBe(1);
    await ctx.drain();
    p = await payment(assetId, 'PRINCIPAL-1');
    expect(p.status).toBe('CLOSED');
    expect((await ctx.container.services.payments.balance('ORG-PRIYA')).balanceMinor - priyaBefore).toBe(217500n);
    expect((await ledgerAsset(ctx, assetId)).state).toBe('REDEEMED');
    expect((await ctx.db.asset.findUniqueOrThrow({ where: { assetId } })).lifecycleStatus).toBe('REDEEMED');
  });
});

describe('I8 municipal bond on the same rail', () => {
  it('registers, distributes, pays a coupon and redeems a bond', async () => {
    await ctx.emulator.setClock(null);
    const api = as(app, s.chennai);
    const fields = { isin: 'INE0CHN20414', faceValueMinor: '10000000000', fixedUnits: '1000000', issueUnitPriceMinor: '10000', currency: 'INR', issueDate: '2026-12-01', maturityDate: '2028-12-01', couponBps: 750 };
    const bad = await api.upload('/api/bonds/submissions', buildSimplePdf(['Offer document']), 'offer.pdf', undefined, { ...fields, fixedUnits: '3' });
    const badView = await api.get(`/api/submissions/${bad.body.submissionId}`);
    expect(badView.body.reviewIssues).toEqual(expect.arrayContaining([{ field: 'fixedUnits', code: 'INEXACT_UNIT_FACE_VALUE' }]));
    const uploaded = await api.upload('/api/bonds/submissions', buildSimplePdf(['Chennai water bond offer document', 'Series 2028']), 'offer.pdf', undefined, fields);
    expect(uploaded.status).toBe(202);
    const id = uploaded.body.submissionId;
    expect(uploaded.body.reviewIssues).toEqual([]);
    await api.post(`/api/submissions/${id}/submit`, { expectedRevision: 1 });
    await ctx.drain();
    const challenge = await api.post(`/api/submissions/${id}/challenges`);
    expect(challenge.body.display.schedule.payments.map((p: { id: string }) => p.id)).toEqual(['COUPON-2027', 'PRINCIPAL-1']);
    await api.post(`/api/submissions/${id}/attest`, { challengeId: challenge.body.challengeId, useDemoWallet: true });
    await ctx.drain();
    const assetId = (await api.get(`/api/submissions/${id}`)).body.assetId;
    expect((await ledgerAsset(ctx, assetId)).state).toBe('AWAITING_CUSTODIAN_VERIFICATION'); // no payer gate for bonds
    await signAction(ctx, app, s.citiops, assetId, 'CUSTODIAN_DECISION', { decision: 'PASSED' });
    expect((await ledgerAsset(ctx, assetId)).state).toBe('ELIGIBLE_FOR_OFFERING'); // no valuation step
    const wrongSupply = await as(app, s.chennai).post(`/api/assets/${assetId}/challenges`, { action: 'OPEN_OFFERING', terms: { mode: 'PUBLIC', totalUnits: '500000', offeredUnits: '1000', closesAt: inDays(5) } });
    expect(wrongSupply.body.error.code).toBe('ERR_INVALID_SUPPLY');
    await signAction(ctx, app, s.chennai, assetId, 'OPEN_OFFERING', { mode: 'PUBLIC', offeredUnits: '1000000', closesAt: inDays(5) });
    const offeringId = (await ledgerAsset(ctx, assetId)).activeOfferingId;
    expect((await ctx.db.offering.findUniqueOrThrow({ where: { id: offeringId } })).unitPriceMinor).toBe(10000n);
    await buy(s.priya, offeringId, '50');

    // Coupon: snapshot, collect from Chennai, pay holders, close.
    await at('2027-11-16');
    await at('2027-12-01');
    await as(app, s.citiops).post('/api/operations/collections', { assetId, paymentId: 'COUPON-2027', amountMinor: '750000000', reference: 'CHN-COUPON-2027' });
    await ctx.drain();
    await payOut(assetId, 'COUPON-2027');
    const coupon = await payment(assetId, 'COUPON-2027');
    expect(coupon.status).toBe('CLOSED');
    expect(coupon.payout.items.find((i: { holderId: string }) => i.holderId === 'ORG-PRIYA').amountMinor).toBe('37500');
    expect((await ledgerAsset(ctx, assetId)).state).toBe('ELIGIBLE_FOR_OFFERING'); // still live until principal

    // Principal at maturity, then redemption.
    await at('2028-11-16');
    await at('2028-12-01');
    await as(app, s.citiops).post('/api/operations/collections', { assetId, paymentId: 'PRINCIPAL-1', amountMinor: '10000000000', reference: 'CHN-PRINCIPAL' });
    await ctx.drain();
    await payOut(assetId, 'PRINCIPAL-1');
    expect((await payment(assetId, 'PRINCIPAL-1')).status).toBe('CLOSED');
    expect((await ledgerAsset(ctx, assetId)).state).toBe('REDEEMED');
    await ctx.emulator.setClock(null);
  });
});
