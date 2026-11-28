// I3 gates and valuation, I4 offerings (plan section 14.2).
import type { Express } from 'express';
import { createTestContext, type TestContext } from '../helpers/context';
import { acceptedInvoice, as, inDays, ledgerAsset, login, registerInvoice, signAction, testApp, type Session } from '../helpers/actors';

let ctx: TestContext;
let app: Express;
let s: Record<'steelco' | 'tata' | 'citiops' | 'citival' | 'hdfc' | 'priya', Session>;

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
  };
});
afterAll(async () => {
  await ctx.close();
});

describe('I3 gates and valuation', () => {
  it('moves an invoice through payer, custodian, valuation and acceptance', async () => {
    const assetId = await acceptedInvoice(ctx, app, s);
    const ledger = await ledgerAsset(ctx, assetId);
    expect(ledger.state).toBe('VALUATION_ACCEPTED');
    expect(ledger.ledgerVersion).toBe('5');
    const view = await as(app, s.steelco).get(`/api/assets/${assetId}/ledger`);
    expect(view.status).toBe(200);
    expect(view.body.status).toBe('VALUATION_ACCEPTED');
    expect(view.body.valuation.amountMinor).toBe('700000000');
    expect(view.body.allowedActions.map((a: { code: string }) => a.code)).toContain('OPEN_OFFERING');
    const projection = await ctx.db.asset.findUniqueOrThrow({ where: { assetId }, include: { invoiceDetails: true } });
    expect(projection.verificationStatus).toBe('VERIFIED');
    expect(projection.invoiceDetails?.acknowledgementStatus).toBe('ACKNOWLEDGED');
    expect(await ctx.db.assetAttestation.count({ where: { assetId, status: 'COMMITTED' } })).toBe(2);
  });

  it('requires a reason for a dispute and blocks progression after it', async () => {
    const { assetId } = await registerInvoice(ctx, app, s.steelco);
    const noReason = await as(app, s.tata).post(`/api/assets/${assetId}/challenges`, { action: 'PAYER_DECISION', terms: { decision: 'DISPUTED' } });
    expect(noReason.status).toBe(422);
    expect(noReason.body.error.code).toBe('REASON_REQUIRED');
    await signAction(ctx, app, s.tata, assetId, 'PAYER_DECISION', { decision: 'DISPUTED', reasonCode: 'GOODS_DEFECTIVE' });
    expect((await ledgerAsset(ctx, assetId)).state).toBe('PAYER_DISPUTED');
    const blocked = await as(app, s.citiops).post(`/api/assets/${assetId}/challenges`, { action: 'CUSTODIAN_DECISION', terms: { decision: 'PASSED' } });
    expect(blocked.status).toBe(409);
  });

  it('blocks valuation after a failed custodian check', async () => {
    const { assetId } = await registerInvoice(ctx, app, s.steelco);
    await signAction(ctx, app, s.tata, assetId, 'PAYER_DECISION', { decision: 'ACKNOWLEDGED' });
    await signAction(ctx, app, s.citiops, assetId, 'CUSTODIAN_DECISION', { decision: 'FAILED', reasonCode: 'KYC_MISMATCH' });
    expect((await ledgerAsset(ctx, assetId)).state).toBe('CUSTODIAN_VERIFICATION_FAILED');
    const valuation = await as(app, s.citival).post(`/api/assets/${assetId}/challenges`, { action: 'RECORD_VALUATION', terms: { amountMinor: '1' } });
    expect(valuation.status).toBe(409);
  });

  it('only lets the right party act', async () => {
    const { assetId } = await registerInvoice(ctx, app, s.steelco);
    const supplierAck = await as(app, s.steelco).post(`/api/assets/${assetId}/challenges`, { action: 'PAYER_DECISION', terms: { decision: 'ACKNOWLEDGED' } });
    expect(supplierAck.status).toBe(403);
    const hdfcAck = await as(app, s.hdfc).post(`/api/assets/${assetId}/challenges`, { action: 'PAYER_DECISION', terms: { decision: 'ACKNOWLEDGED' } });
    expect(hdfcAck.status).toBe(403);
    const hidden = await as(app, s.priya).get(`/api/assets/${assetId}/ledger`);
    expect(hidden.status).toBe(404);
  });

  it('lets only one of two concurrent acknowledgements commit', async () => {
    const { assetId } = await registerInvoice(ctx, app, s.steelco);
    const api = as(app, s.tata);
    const c1 = await api.post(`/api/assets/${assetId}/challenges`, { action: 'PAYER_DECISION', terms: { decision: 'ACKNOWLEDGED' } });
    const c2 = await api.post(`/api/assets/${assetId}/challenges`, { action: 'PAYER_DECISION', terms: { decision: 'ACKNOWLEDGED' } });
    const a1 = await api.post(`/api/assets/${assetId}/attestations`, { challengeId: c1.body.challengeId, useDemoWallet: true });
    const a2 = await api.post(`/api/assets/${assetId}/attestations`, { challengeId: c2.body.challengeId, useDemoWallet: true });
    expect([a1.status, a2.status]).toEqual([202, 202]);
    await ctx.drain();
    const ops = await ctx.db.ledgerOperation.findMany({ where: { id: { in: [a1.body.operationId, a2.body.operationId] } } });
    expect(ops.map((o) => o.status).sort()).toEqual(['COMMITTED', 'INVALID']);
    expect(ops.find((o) => o.status === 'INVALID')?.errorCode).toBe('ERR_STALE_ASSET');
    // After the first commit, a new approval on an old challenge is refused before reaching the ledger.
    const c3 = await api.post(`/api/assets/${assetId}/challenges`, { action: 'PAYER_DECISION', terms: { decision: 'ACKNOWLEDGED' } });
    expect(c3.status).toBe(409);
  });

  it('validates valuation terms and lets the supplier reject', async () => {
    const { assetId } = await registerInvoice(ctx, app, s.steelco);
    await signAction(ctx, app, s.tata, assetId, 'PAYER_DECISION', { decision: 'ACKNOWLEDGED' });
    await signAction(ctx, app, s.citiops, assetId, 'CUSTODIAN_DECISION', { decision: 'PASSED' });
    expect((await as(app, s.citival).post(`/api/assets/${assetId}/challenges`, { action: 'RECORD_VALUATION', terms: { amountMinor: '0' } })).status).toBe(422);
    expect((await as(app, s.citival).post(`/api/assets/${assetId}/challenges`, { action: 'RECORD_VALUATION', terms: { amountMinor: '100', currency: 'USD' } })).status).toBe(422);
    // The custody desk cannot value: valuation needs operations:valuation and the valuation key.
    expect((await as(app, s.citiops).post(`/api/assets/${assetId}/challenges`, { action: 'RECORD_VALUATION', terms: { amountMinor: '100' } })).status).toBe(403);
    await signAction(ctx, app, s.citival, assetId, 'RECORD_VALUATION', { amountMinor: '690000000' });
    await signAction(ctx, app, s.steelco, assetId, 'VALUATION_DECISION', { decision: 'REJECTED', reasonCode: 'PRICE_TOO_LOW' });
    expect((await ledgerAsset(ctx, assetId)).state).toBe('VALUATION_REJECTED');
    const offer = await as(app, s.steelco).post(`/api/assets/${assetId}/challenges`, { action: 'OPEN_OFFERING', terms: { mode: 'PUBLIC', totalUnits: '10000', offeredUnits: '6000', closesAt: inDays(7) } });
    expect(offer.status).toBe(409);
  });
});

describe('I4 offerings', () => {
  let assetId: string;
  beforeAll(async () => {
    assetId = await acceptedInvoice(ctx, app, s);
  });

  it('previews splits with exact integer arithmetic', async () => {
    const ok = await as(app, s.steelco).get(`/api/assets/${assetId}/offering-preview?mode=PUBLIC&totalUnits=10000&offeredUnits=6000`);
    expect(ok.body).toEqual({ totalUnits: '10000', offeredUnits: '6000', retainedUnits: '4000', unitFaceMinor: '72500', unitPriceMinor: '70000', grossRaiseMinor: '420000000' });
    const inexact = await as(app, s.steelco).get(`/api/assets/${assetId}/offering-preview?mode=PUBLIC&totalUnits=3&offeredUnits=1`);
    expect(inexact.status).toBe(422);
    expect(inexact.body.error.code).toBe('INEXACT_UNIT_AMOUNT');
  });

  it('rejects invalid offering terms before the ledger', async () => {
    const api = as(app, s.steelco);
    const past = await api.post(`/api/assets/${assetId}/challenges`, { action: 'OPEN_OFFERING', terms: { mode: 'PUBLIC', totalUnits: '10000', offeredUnits: '6000', closesAt: '2020-01-01T00:00:00Z' } });
    expect(past.body.error.code).toBe('INVALID_CLOSE_TIME');
    const retail = await api.post(`/api/assets/${assetId}/challenges`, { action: 'OPEN_OFFERING', terms: { mode: 'SINGLE', totalUnits: '1', inviteeId: 'ORG-PRIYA', closesAt: inDays(7) } });
    expect(retail.body.error.code).toBe('INSTITUTION_REQUIRED');
    const partial = await api.post(`/api/assets/${assetId}/challenges`, { action: 'OPEN_OFFERING', terms: { mode: 'SINGLE', totalUnits: '10', offeredUnits: '5', inviteeId: 'ORG-HDFC', closesAt: inDays(7) } });
    expect(partial.body.error.code).toBe('ERR_INVALID_SINGLE_OFFER');
  });

  it('opens a public offering, locks the listed units and blocks a second offering', async () => {
    const { approval } = await signAction(ctx, app, s.steelco, assetId, 'OPEN_OFFERING', { mode: 'PUBLIC', totalUnits: '10000', offeredUnits: '6000', closesAt: inDays(7) });
    expect(approval?.status).toBe(202);
    const ledger = await ledgerAsset(ctx, assetId);
    expect(ledger.totalUnits).toBe('10000');
    expect(ledger.activeOfferingId).toBeTruthy();
    const offering = await ctx.db.offering.findUniqueOrThrow({ where: { id: ledger.activeOfferingId } });
    expect(offering.status).toBe('OPEN');
    expect(offering.availableUnits).toBe(6000n);
    expect(offering.unitPriceMinor).toBe(70000n);
    const holding = await ctx.db.holding.findUniqueOrThrow({ where: { assetId_participantId: { assetId, participantId: 'ORG-STEELCO' } } });
    expect([holding.ownedUnits, holding.lockedUnits]).toEqual([10000n, 6000n]);
    const second = await as(app, s.steelco).post(`/api/assets/${assetId}/challenges`, { action: 'OPEN_OFFERING', terms: { mode: 'PUBLIC', totalUnits: '10000', offeredUnits: '1000', closesAt: inDays(7) } });
    expect(second.status).toBe(409);
    const listed = await as(app, s.priya).get(`/api/assets/${assetId}/ledger`);
    expect(listed.status).toBe(200); // visible to investors while an offering is open
  });

  it('closes an offering with no reservations and keeps the supply fixed', async () => {
    const offeringId = (await ledgerAsset(ctx, assetId)).activeOfferingId;
    const { approval } = await signAction(ctx, app, s.steelco, assetId, 'CLOSE_OFFERING', { offeringId });
    expect(approval?.status).toBe(202);
    const ledger = await ledgerAsset(ctx, assetId);
    expect(ledger.activeOfferingId ?? '').toBe('');
    expect((await ctx.db.offering.findUniqueOrThrow({ where: { id: offeringId } })).status).toBe('CLOSED');
    const holding = await ctx.db.holding.findUniqueOrThrow({ where: { assetId_participantId: { assetId, participantId: 'ORG-STEELCO' } } });
    expect(holding.lockedUnits).toBe(0n);
    const resplit = await as(app, s.steelco).post(`/api/assets/${assetId}/challenges`, { action: 'OPEN_OFFERING', terms: { mode: 'PUBLIC', totalUnits: '5000', offeredUnits: '100', closesAt: inDays(7) } });
    expect(resplit.status).toBe(422);
    expect(resplit.body.error.code).toBe('ERR_INVALID_SUPPLY');
  });
});
