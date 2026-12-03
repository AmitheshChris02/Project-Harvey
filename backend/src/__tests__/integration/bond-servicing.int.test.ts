// Rejected valuation, accepted semiannual bond, an intermediate coupon closing while principal is
// outstanding, and final redemption, through the HTTP API, the workers, the payment simulator
// and the emulator running the unmodified chaincode.
import { existsSync } from 'node:fs';
import path from 'node:path';
import prisma from '../../config/prisma';
import { BOND_TYPE_CODE } from '../../config/rail';
import { computeSha256 } from '../../integrations/documents/postgres-store';
import { getPaymentAdapter } from '../../integrations/payments/simulator.adapter';
import { buildSampleBondPdf } from '../../lib/pdf/minimal-pdf';
import {
  addMonths, bootstrap, citiValues, inDays, issueDate, login, registerAsset, runJobs, setClock, version, type Session,
} from './rail-fixture';

const FACE = '10000000';
const coupon = { projectValueMinor: '50000000', annualCouponBps: 800, paymentsPerYear: 2, collectionAccount: 'citi-collections' };
const valuation = { amountMinor: '9000000', minUnits: '1', maxUnits: '100', unitPriceMinor: '90000', couponTerms: coupon };
let chennai: Session, steelco: Session, citiops: Session, citichecker: Session, investor: Session, hdfc: Session;
const issue = issueDate();
const maturity = addMonths(issue, 12);
const noon = (date: string) => new Date(`${date}T12:00:00Z`);

beforeAll(async () => {
  await bootstrap();
  [chennai, steelco, citiops, citichecker, investor, hdfc] = await Promise.all(
    ['chennai', 'steelco', 'citiops', 'citichecker', 'investor', 'hdfc'].map(login));
});
afterAll(async () => { await setClock(null); await prisma.$disconnect(); });

let issuance = 0;
async function bond() {
  const ref = `DEMO-BOND-${++issuance}`;
  const pdf = buildSampleBondPdf({
    issuanceReference: ref,
    issuerName: 'Chennai Municipal Corporation',
    faceValueMinor: FACE,
    issueDate: issue,
    maturityDate: maturity,
    description: `Chennai municipal water infrastructure series ${issuance}`,
  });
  const expectedSha = computeSha256(pdf);

  expect((await steelco.upload('/api/bonds/submissions', pdf, `${ref}.pdf`)).status).toBe(403);
  const uploaded = await chennai.upload('/api/bonds/submissions', pdf, `${ref}.pdf`);
  expect(uploaded.status).toBe(202);
  expect((await chennai.upload('/api/bonds/submissions', pdf, `${ref}.pdf`)).status).toBe(409);

  await runJobs({ jobTypes: ['EXTRACT_BOND'] });
  const extracted = await chennai.get(uploaded.body.statusUrl);
  expect(extracted.body).toMatchObject({
    status: 'READY_FOR_REVIEW',
    draftFields: expect.objectContaining({ issuanceReference: ref, faceValueMinor: FACE, issueDate: issue, maturityDate: maturity }),
  });
  const docId = extracted.body.documents[0].id as string;
  expect(extracted.body.documents[0].sha256).toBe(expectedSha);

  // Scoped PDF read authorization (D-25): originator and Citi verification desk succeed; others get 403.
  const originatorPdf = await chennai.get(`/api/documents/${docId}/content`).buffer(true).parse((res, cb) => {
    const chunks: Buffer[] = [];
    res.on('data', (c: Buffer) => chunks.push(c));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  });
  expect(originatorPdf.status).toBe(200);
  expect(originatorPdf.headers['content-type']).toContain('application/pdf');
  expect(Buffer.isBuffer(originatorPdf.body) && originatorPdf.body.equals(pdf)).toBe(true);
  expect((await steelco.get(`/api/documents/${docId}/content`)).status).toBe(403);
  expect((await investor.get(`/api/documents/${docId}/content`)).status).toBe(403);

  const verified = await chennai.post(`/api/bonds/submissions/${uploaded.body.submissionId}/verify`, {
    expectedRevision: extracted.body.revision,
  });
  expect(verified.status).toBe(202);
  await runJobs({ jobTypes: ['VERIFY_BOND'] });

  const awaitingSig = await chennai.get(uploaded.body.statusUrl);
  expect(awaitingSig.body.status).toBe('AWAITING_SIGNATURE');

  const ch = await chennai.post(`/api/bonds/submissions/${uploaded.body.submissionId}/challenges`, {
    expectedRevision: awaitingSig.body.revision,
  });
  expect(ch.status).toBe(201);
  expect(ch.body.keyId).toBe('chennai-signing');

  const attested = await chennai.post(`/api/bonds/submissions/${uploaded.body.submissionId}/attest`, {
    challengeId: ch.body.challengeId,
    keyId: ch.body.keyId,
    demo: true,
  });
  expect(attested.status).toBe(202);
  await runJobs({ jobTypes: ['REGISTER_BOND'] });

  const status = await chennai.get(uploaded.body.statusUrl);
  expect(status.body).toMatchObject({ status: 'REGISTERED', assetId: attested.body.assetId });

  const storedAsset = await prisma.asset.findUniqueOrThrow({ where: { assetId: status.body.assetId } });
  expect(storedAsset.documentHash).toBe(expectedSha);
  expect(existsSync(path.resolve(__dirname, '../../../.private-documents'))).toBe(false);

  const citiPdf = await citiops.get(`/api/documents/${docId}/content`);
  expect(citiPdf.status).toBe(200);

  return status.body.assetId as string;
}

async function fund(assetId: string, paymentId: string, reference: string, amountMinor: string) {
  await getPaymentAdapter().receivePayerFunds({ agentId: 'citi', reference, account: 'citi-collections', payerId: 'chennai',
    assetId, paymentId, amountMinor, currency: 'INR' });
  return citiops.post(`/api/operations/collections/${assetId}/${paymentId}/receipts`, { receiptReference: reference });
}

async function approve(assetId: string, paymentId: string) {
  const detail = await citichecker.get(`/api/operations/payout-batches/${assetId}/${paymentId}`);
  expect(detail.status).toBe(200);
  return citichecker.post(`/api/operations/payout-batches/${assetId}/${paymentId}/approval`, { digest: detail.body.digest });
}

describe('valuation decisions', () => {
  it('rejects a wrong signer, changed terms and a stale version, and a rejection creates no schedule', async () => {
    const assetId = await bond();
    const valuationId = await citiValues(citiops, assetId, valuation);
    const v = await version(assetId);
    expect((await steelco.post(`/api/assets/${assetId}/valuation-decisions`, { valuationId, expectedLedgerVersion: v, decision: 'ACCEPTED' })).status).toBe(403);
    expect((await chennai.post(`/api/assets/${assetId}/valuation-decisions`, { valuationId: 'other', expectedLedgerVersion: v, decision: 'ACCEPTED' })).body.error.code).toBe('VALUATION_CHANGED');
    expect((await chennai.post(`/api/assets/${assetId}/valuation-decisions`, { valuationId, expectedLedgerVersion: '1', decision: 'ACCEPTED' })).status).toBe(409);

    const rejected = await chennai.post(`/api/assets/${assetId}/valuation-decisions`, { valuationId, expectedLedgerVersion: v, decision: 'REJECTED', reasonCode: 'PRICE_TOO_LOW' });
    expect(rejected.status).toBe(200);
    expect(rejected.body).toMatchObject({ state: 'VALUATION_REJECTED', decision: 'REJECTED', allowedActions: [] });
    expect(await prisma.scheduledPayment.count({ where: { assetId } })).toBe(0);
    expect((await prisma.valuationDecision.findFirstOrThrow({ where: { assetId } })).decision).toBe('REJECTED');
    const financing = await chennai.post(`/api/assets/${assetId}/financing-requests`, { route: 'ALL_INSTITUTIONS', expiresAt: inDays(2), expectedLedgerVersion: await version(assetId) });
    expect(financing.status).toBe(409);
  });
});

describe('fixed-rate semiannual bond', () => {
  let assetId: string;

  it('persists the bond valuation terms and builds the schedule on acceptance', async () => {
    assetId = await bond();
    const valuationId = await citiValues(citiops, assetId, valuation);
    const terms = await prisma.bondValuationTerms.findUniqueOrThrow({ where: { assetId_valuationId: { assetId, valuationId } } });
    expect(terms).toMatchObject({ projectValueMinor: 50000000n, annualCouponBps: 800, paymentsPerYear: 2, collectionAccount: 'citi-collections' });

    const accepted = await chennai.post(`/api/assets/${assetId}/valuation-decisions`, { valuationId, expectedLedgerVersion: await version(assetId), decision: 'ACCEPTED' });
    expect(accepted.status).toBe(200);
    expect(accepted.body.state).toBe('VALUATION_ACCEPTED');
    expect(accepted.body.allowedActions.map((a: { code: string }) => a.code)).toEqual(['CREATE_FINANCING_REQUEST']);
    const payments = await prisma.scheduledPayment.findMany({ where: { assetId }, orderBy: [{ dueDate: 'asc' }, { paymentId: 'asc' }] });
    expect(payments.map((p) => [p.paymentId, p.kind, p.amountMinor])).toEqual([
      ['coupon-1', 'INTEREST', 400000n], ['coupon-2', 'INTEREST', 400000n], ['principal', 'PRINCIPAL', 10000000n]]);
    expect(await prisma.outboxMessage.count({ where: { dedupeKey: { startsWith: `snapshot:${assetId}:` } } })).toBe(3);
  });

  it('sells a fraction publicly and keeps the remaining units with the issuer', async () => {
    const opened = await chennai.post(`/api/assets/${assetId}/financing-requests`, {
      route: 'PUBLIC', totalUnits: '100', offeredUnits: '30', expiresAt: inDays(2), expectedLedgerVersion: await version(assetId) });
    expect(opened.status).toBe(200);
    const listings = await investor.get('/api/marketplace/listings?assetType=BOND');
    const listing = listings.body.items.find((l: { assetId: string }) => l.assetId === assetId);
    expect(listing).toMatchObject({ assetType: 'BOND', availableUnits: '30', unitPriceMinor: '90000' });
    const purchase = await investor.post(`/api/offerings/${listing.offeringId}/purchases`, { units: '10' });
    expect(purchase.status).toBe(202);
    await runJobs({ prefix: 'settlement:' });
    expect((await investor.get(`/api/purchases/${purchase.body.purchaseId}`)).body).toMatchObject({ status: 'COMPLETED', completed: true });
    const holdings = await prisma.holding.findMany({ where: { assetId }, orderBy: { holderParticipantId: 'asc' } });
    expect(holdings.map((h) => [h.holderParticipantId, h.ownedUnits])).toEqual([['chennai', 90n], ['investor', 10n]]);
  });

  it('closes the first coupon while principal remains outstanding', async () => {
    const due = addMonths(issue, 6);
    const record = new Date(new Date(`${due}T00:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);
    await setClock(noon(record));
    await runJobs({ prefix: `snapshot:${assetId}:coupon-1` });
    const snapshot = await prisma.snapshotEntry.findMany({ where: { assetId, paymentId: 'coupon-1' }, orderBy: { holderParticipantId: 'asc' } });
    expect(snapshot.map((e) => [e.holderParticipantId, e.units])).toEqual([['chennai', 90n], ['investor', 10n]]);

    await setClock(noon(due));
    await runJobs({ prefix: `due:${assetId}:coupon-1` });
    expect((await prisma.scheduledPayment.findUniqueOrThrow({ where: { assetId_paymentId: { assetId, paymentId: 'coupon-1' } } })).status).toBe('AWAITING_COLLECTION');

    // Another organization cannot read Citi's queues.
    expect((await hdfc.get('/api/operations/collections')).status).toBe(403);
    const queue = await citiops.get('/api/operations/collections?status=due');
    expect(queue.body.items.some((i: { paymentId: string; assetId: string }) => i.assetId === assetId && i.paymentId === 'coupon-1')).toBe(true);

    const partial = await fund(assetId, 'coupon-1', 'COLL-001', '200000');
    expect(partial.body).toMatchObject({ outstandingMinor: '200000', fundingStatus: 'PARTIALLY_FUNDED' });
    const replay = await citiops.post(`/api/operations/collections/${assetId}/coupon-1/receipts`, { receiptReference: 'COLL-001' });
    expect(replay.body).toMatchObject({ outstandingMinor: '200000', fundingStatus: 'PARTIALLY_FUNDED' });
    const full = await fund(assetId, 'coupon-1', 'COLL-002', '200000');
    expect(full.body).toMatchObject({ outstandingMinor: '0', fundingStatus: 'FUNDED' });

    await runJobs({ prefix: `prepare:${assetId}:coupon-1` });
    const batch = await citichecker.get(`/api/operations/payout-batches/${assetId}/coupon-1`);
    expect(batch.body.items.map((i: { holderId: string; amountMinor: string }) => [i.holderId, i.amountMinor])).toEqual([['chennai', '360000'], ['investor', '40000']]);
    expect((await citiops.post(`/api/operations/payout-batches/${assetId}/coupon-1/approval`, { digest: batch.body.digest })).body.error.code).toBe('MAKER_CHECKER');
    expect((await citichecker.post(`/api/operations/payout-batches/${assetId}/coupon-1/approval`, { digest: '0'.repeat(64) })).body.error.code).toBe('STALE_DIGEST');
    expect((await approve(assetId, 'coupon-1')).body.status).toBe('APPROVED');
    expect((await approve(assetId, 'coupon-1')).body.status).toBe('APPROVED');
    expect(await prisma.outboxMessage.count({ where: { jobType: 'SERVICING_PAYOUT', dedupeKey: { startsWith: 'payout:' }, subjectId: assetId } })).toBe(2);

    await runJobs({ jobTypes: ['SERVICING_PAYOUT', 'SERVICING_CLOSE'] });
    const first = await investor.get(`/api/assets/${assetId}/payments/coupon-1`);
    expect(first.body).toMatchObject({ status: 'CLOSED', myEntitlement: { units: '10', amountMinor: '40000', status: 'PAID' } });
    expect(first.body.entitlements).toHaveLength(1);
    expect((await prisma.asset.findUniqueOrThrow({ where: { assetId } })).ledgerState).not.toBe('REDEEMED');
    expect(await prisma.outboxMessage.count({ where: { dedupeKey: `redeem:${assetId}` } })).toBe(0);
    expect((await prisma.scheduledPayment.findUniqueOrThrow({ where: { assetId_paymentId: { assetId, paymentId: 'principal' } } })).outstandingMinor).toBe(10000000n);
  });

  it('pays the final coupon and principal, retries a failed payout once, and redeems', async () => {
    const record = new Date(new Date(`${maturity}T00:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);
    await setClock(noon(record));
    await runJobs({ prefix: `snapshot:${assetId}:` });
    await setClock(noon(maturity));
    await runJobs({ prefix: `due:${assetId}:` });
    expect((await fund(assetId, 'coupon-2', 'COLL-003', '400000')).body.fundingStatus).toBe('FUNDED');
    expect((await fund(assetId, 'principal', 'COLL-004', FACE)).body.fundingStatus).toBe('FUNDED');
    await runJobs({ jobTypes: ['SERVICING_PAYOUT_PREPARE'] });
    getPaymentAdapter().failNextPayoutFor.add('investor');
    expect((await approve(assetId, 'coupon-2')).status).toBe(200);
    expect((await approve(assetId, 'principal')).status).toBe(200);
    await runJobs({ jobTypes: ['SERVICING_PAYOUT', 'SERVICING_CLOSE', 'SERVICING_REDEEM'] });

    const failed = await prisma.payoutItem.findFirstOrThrow({ where: { assetId, status: 'FAILED' } });
    expect(failed.holderParticipantId).toBe('investor');
    expect((await prisma.asset.findUniqueOrThrow({ where: { assetId } })).ledgerState).not.toBe('REDEEMED');
    const retried = await citiops.post(`/api/operations/payout-batches/${assetId}/${failed.paymentId}/retry`);
    expect(retried.body.retried).toBe(1);
    await runJobs({ jobTypes: ['SERVICING_PAYOUT', 'SERVICING_CLOSE', 'SERVICING_REDEEM'] });

    expect((await prisma.asset.findUniqueOrThrow({ where: { assetId } })).ledgerState).toBe('REDEEMED');
    const payments = await prisma.scheduledPayment.findMany({ where: { assetId } });
    expect(payments.every((p) => p.status === 'CLOSED')).toBe(true);
    // Paid items are never repeated: one successful payout per holder and payment.
    const paid = await prisma.paymentOperation.count({ where: { kind: 'PAYOUT', status: 'SUCCEEDED', payoutItem: { assetId } } });
    expect(paid).toBe(6);
  });
});
