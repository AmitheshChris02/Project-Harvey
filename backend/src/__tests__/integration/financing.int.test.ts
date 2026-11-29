// Invoice valuation acceptance and schedule assignment, public partial sale with a race for the
// final units, direct decline and private direct acceptance, and competing institutional quotes
// with simultaneous winner selection.
import prisma from '../../config/prisma';
import { BOND_TYPE_CODE } from '../../config/rail';
import {
  addMonths, bootstrap, citiValues, inDays, issueDate, login, registerAsset, runJobs, version, type Session,
} from './rail-fixture';

let steelco: Session, tata: Session, citiops: Session, chennai: Session, hdfc: Session, axis: Session, investor: Session;
const issue = issueDate();

beforeAll(async () => {
  await bootstrap();
  [steelco, tata, citiops, chennai, hdfc, axis, investor] = await Promise.all(
    ['steelco', 'tata', 'citiops', 'chennai', 'hdfc', 'axis', 'investor'].map(login));
});
afterAll(async () => { await prisma.$disconnect(); });

async function acceptedBond(minUnits = '1') {
  const assetId = await registerAsset({ typeCode: BOND_TYPE_CODE, originator: 'chennai', faceValueMinor: '10000000', issueDate: issue, maturityDate: addMonths(issue, 12) });
  const valuationId = await citiValues(citiops, assetId, { amountMinor: '9000000', minUnits, maxUnits: '100', unitPriceMinor: '90000',
    couponTerms: { projectValueMinor: '50000000', annualCouponBps: 0, paymentsPerYear: 1, collectionAccount: 'citi-collections' } });
  const accepted = await chennai.post(`/api/assets/${assetId}/valuation-decisions`, { valuationId, expectedLedgerVersion: await version(assetId), decision: 'ACCEPTED' });
  expect(accepted.status).toBe(200);
  return assetId;
}

describe('invoice', () => {
  let invoiceId: string;

  it('accepts the valuation, assigns the existing invoice schedule and sells a fraction publicly', async () => {
    invoiceId = await registerAsset({ typeCode: 'INVOICE', originator: 'steelco', counterparty: 'tata', faceValueMinor: '725000000', issueDate: issue, maturityDate: addMonths(issue, 3) });
    const ack = await tata.post(`/api/invoices/payer/${invoiceId}/decision`, { decision: 'ACKNOWLEDGED', expectedLedgerVersion: await version(invoiceId) });
    expect(ack.status).toBe(200);
    const valuationId = await citiValues(citiops, invoiceId, { amountMinor: '690000000', minUnits: '1', maxUnits: '100', unitPriceMinor: '6900000' });
    const decided = await steelco.post(`/api/assets/${invoiceId}/valuation-decisions`, { valuationId, expectedLedgerVersion: await version(invoiceId), decision: 'ACCEPTED' });
    expect(decided.body.allowedActions.map((a: { code: string }) => a.code)).toEqual(['CREATE_FINANCING_REQUEST', 'ASSIGN_PAYMENT_SCHEDULE']);
    expect((await prisma.valuationDecision.findUniqueOrThrow({ where: { assetId_valuationId: { assetId: invoiceId, valuationId } } })).decision).toBe('ACCEPTED');

    const schedule = await steelco.post(`/api/assets/${invoiceId}/payment-schedule`, {});
    expect(schedule.status).toBe(200);
    expect(schedule.body.schedule.payments).toEqual([expect.objectContaining({ id: 'principal', kind: 'PRINCIPAL', amountMinor: '725000000' })]);

    const opened = await steelco.post(`/api/assets/${invoiceId}/financing-requests`, {
      route: 'PUBLIC', totalUnits: '100', offeredUnits: '30', expiresAt: inDays(2), expectedLedgerVersion: await version(invoiceId) });
    expect(opened.status).toBe(200);
    const second = await steelco.post(`/api/assets/${invoiceId}/financing-requests`, {
      route: 'ALL_INSTITUTIONS', expiresAt: inDays(2), expectedLedgerVersion: await version(invoiceId) });
    expect(second.status).toBe(409);

    const invoices = await investor.get('/api/marketplace/listings?assetType=INVOICE');
    const listing = invoices.body.items.find((l: { assetId: string }) => l.assetId === invoiceId);
    expect(listing).toMatchObject({ assetType: 'INVOICE', availableUnits: '30' });
    expect((await investor.get('/api/marketplace/listings?assetType=BOND')).body.items.some((l: { assetId: string }) => l.assetId === invoiceId)).toBe(false);

    const first = await investor.post(`/api/offerings/${listing.offeringId}/purchases`, { units: '10' });
    await runJobs({ prefix: 'settlement:' });
    expect((await investor.get(`/api/purchases/${first.body.purchaseId}`)).body.status).toBe('COMPLETED');

    // Race the final 20 units: only one reservation can succeed; the other hold is cancelled.
    const [a, b] = await Promise.all([1, 2].map(() => investor.post(`/api/offerings/${listing.offeringId}/purchases`, { units: '20' })));
    await runJobs({ prefix: 'settlement:' });
    const states = await Promise.all([a, b].map(async (r) => (await investor.get(`/api/purchases/${r.body.purchaseId}`)).body.status));
    expect(states.sort()).toEqual(['CANCELLED', 'COMPLETED']);
    const holdings = await investor.get('/api/me/holdings');
    expect(holdings.body.items.find((h: { assetId: string }) => h.assetId === invoiceId).ownedUnits).toBe('30');
    expect((await prisma.holding.findUniqueOrThrow({ where: { assetId_holderParticipantId: { assetId: invoiceId, holderParticipantId: 'steelco' } } })).ownedUnits).toBe(70n);
  });
});

describe('institutional routes', () => {
  it('ends a direct request on decline, then completes a private direct acceptance', async () => {
    const assetId = await acceptedBond();
    const direct = await chennai.post(`/api/assets/${assetId}/financing-requests`, {
      route: 'DIRECT', institutionId: 'hdfc', expiresAt: inDays(2), expectedLedgerVersion: await version(assetId) });
    expect(direct.status).toBe(201);
    expect((await hdfc.get('/api/financing-requests?scope=direct')).body.items.map((i: { requestId: string }) => i.requestId)).toContain(direct.body.requestId);
    expect((await axis.get('/api/financing-requests?scope=direct')).body.items).toHaveLength(0);
    expect((await axis.post(`/api/financing-requests/${direct.body.requestId}/responses`, { decision: 'DECLINED' })).status).toBe(404);
    expect((await hdfc.post(`/api/financing-requests/${direct.body.requestId}/responses`, { decision: 'DECLINED', reasonCode: 'NO_APPETITE' })).status).toBe(201);
    expect((await prisma.financingRequest.findUniqueOrThrow({ where: { id: direct.body.requestId } })).status).toBe('DECLINED');

    const retry = await chennai.post(`/api/assets/${assetId}/financing-requests`, {
      route: 'DIRECT', institutionId: 'hdfc', expiresAt: inDays(2), expectedLedgerVersion: await version(assetId) });
    expect(retry.status).toBe(201);
    const quote = await hdfc.post(`/api/financing-requests/${retry.body.requestId}/responses`, {
      decision: 'ACCEPTED', quoteTotalMinor: '9400000', currency: 'INR', expiresAt: inDays(1) });
    expect(quote.status).toBe(201);
    const selected = await chennai.post(`/api/financing-requests/${retry.body.requestId}/selection`, { responseId: quote.body.responseId, consent: true });
    expect(selected.status).toBe(200);
    await runJobs({ prefix: 'settlement:' });
    expect((await hdfc.get(`/api/purchases/${quote.body.responseId}`)).body).toMatchObject({ status: 'COMPLETED', units: '1', totalMinor: '9400000' });
    expect((await investor.get('/api/marketplace/listings?assetType=BOND')).body.items.some((l: { assetId: string }) => l.assetId === assetId)).toBe(false);
    expect((await prisma.financingRequest.findUniqueOrThrow({ where: { id: retry.body.requestId } })).status).toBe('CLOSED');
  });

  it('selects exactly one of several competing quotes', async () => {
    const assetId = await acceptedBond();
    const board = await chennai.post(`/api/assets/${assetId}/financing-requests`, {
      route: 'ALL_INSTITUTIONS', expiresAt: inDays(2), expectedLedgerVersion: await version(assetId) });
    const requestId = board.body.requestId as string;
    const quotes = await Promise.all([[hdfc, '9500000'], [axis, '9600000']].map(([bank, total]) =>
      (bank as Session).post(`/api/financing-requests/${requestId}/responses`, { decision: 'ACCEPTED', quoteTotalMinor: total, currency: 'INR', expiresAt: inDays(1) })));
    expect(quotes.map((q) => q.status)).toEqual([201, 201]);
    // Losing quotes stay private: a bank sees only its own response.
    const hdfcBoard = (await hdfc.get('/api/financing-requests?scope=all-institutions')).body.items.find((i: { requestId: string }) => i.requestId === requestId);
    expect(hdfcBoard.responseState.quoteTotalMinor).toBe('9500000');
    expect((await chennai.get(`/api/financing-requests/${requestId}/responses`)).body.items).toHaveLength(2);

    const picks = await Promise.all(quotes.map((q) => chennai.post(`/api/financing-requests/${requestId}/selection`, { responseId: q.body.responseId, consent: true })));
    expect(picks.map((p) => p.status).sort()).toEqual([200, 409]);
    await runJobs({ prefix: 'settlement:' });
    const winner = await prisma.financingRequest.findUniqueOrThrow({ where: { id: requestId } });
    expect(await prisma.marketplaceListing.count({ where: { assetId } })).toBe(1);
    expect(await prisma.paymentOperation.count({ where: { kind: 'HOLD', settlement: { purchase: { assetId } } } })).toBe(1);
    const holders = await prisma.holding.findMany({ where: { assetId, ownedUnits: { gt: 0n } } });
    expect(holders).toHaveLength(1);
    expect((await prisma.financingResponse.findUniqueOrThrow({ where: { id: winner.selectedResponseId! } })).institutionParticipantId).toBe(holders[0].holderParticipantId);
  });
});
