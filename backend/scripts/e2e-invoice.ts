// End-to-end invoice journey over HTTP: upload → register → gates → valuation → public offering →
// purchase (DvP) → resale → record date → collection → payout → redemption.
// Needs the API, the worker and the ledger emulator running (start.bat or the README commands).
import { buildInvoicePdf } from '../src/lib/pdf/simple-pdf';
import { act, buy, call, login, moveClock, ok, service, step, until } from './e2e-lib';

async function main() {
  const [steelco, tata, citiops, citival, citichecker, priya, hdfc] = await Promise.all(
    ['steelco', 'tata', 'citiops', 'citival', 'citichecker', 'priya', 'hdfc'].map((name) => login(`${name}@tasr.demo`)),
  );
  await call(citiops, 'POST', '/api/operations/dev/clock', { reset: true });

  step('SteelCo uploads the invoice PDF');
  const number = `SC/2026/${Date.now().toString().slice(-6)}`;
  const pdf = buildInvoicePdf({ documentNumber: number, supplierName: 'SteelCo Pvt Ltd', buyerName: 'Tata Motors', issueDate: '2026-11-01', dueDate: '2027-01-30', amountRupees: '72,50,000.00' });
  const form = new FormData();
  form.append('file', new Blob([pdf], { type: 'application/pdf' }), 'invoice.pdf');
  const uploaded = await call(steelco, 'POST', '/api/invoices/submissions', undefined, form);
  const sub = `/api/submissions/${uploaded.submissionId}`;
  const review = await until('extraction', () => call(steelco, 'GET', sub), (v) => v.status === 'REVIEW_REQUIRED');
  ok(`extracted ${Object.keys(review.draftFields).length} fields, ${review.reviewIssues.length} issues`);

  step('SteelCo submits; the simulated GST portal verifies; SteelCo signs');
  await call(steelco, 'POST', `${sub}/submit`, { expectedRevision: Number(review.revision) });
  const matched = await until('source check', () => call(steelco, 'GET', sub), (v) => v.status === 'MATCHED');
  ok(`verified reference ${matched.verifiedReference.slice(0, 16)}…`);
  const challenge = await call(steelco, 'POST', `${sub}/challenges`);
  await call(steelco, 'POST', `${sub}/attest`, { challengeId: challenge.challengeId, useDemoWallet: true });
  const registered = await until('registration', () => call(steelco, 'GET', sub), (v) => v.status === 'REGISTERED');
  const assetId = registered.assetId as string;
  ok(`registered ${assetId}`);

  step('Tata acknowledges, Citi verifies and values, SteelCo accepts');
  await act(tata, assetId, 'PAYER_DECISION', { decision: 'ACKNOWLEDGED' }, `/api/assets/${assetId}/attestations`);
  await act(citiops, assetId, 'CUSTODIAN_DECISION', { decision: 'PASSED' }, `/api/assets/${assetId}/attestations`);
  await act(citival, assetId, 'RECORD_VALUATION', { amountMinor: '700000000' }, `/api/assets/${assetId}/valuations`);
  await act(steelco, assetId, 'VALUATION_DECISION', { decision: 'ACCEPTED' }, `/api/assets/${assetId}/valuation-decisions`);
  ok((await call(steelco, 'GET', `/api/assets/${assetId}/ledger?fresh=true`)).status);

  step('SteelCo offers 6,000 of 10,000 units; Priya buys 100; Priya resells 40 to HDFC');
  const closesAt = new Date(Date.now() + 5 * 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  await act(steelco, assetId, 'OPEN_OFFERING', { mode: 'PUBLIC', totalUnits: '10000', offeredUnits: '6000', closesAt }, `/api/assets/${assetId}/offerings`);
  const asset = await call(steelco, 'GET', `/api/assets/${assetId}/ledger?fresh=true`);
  const primary = await buy(priya, asset.activeOfferingId, '100');
  ok(`primary purchase ${primary.status}, paid ${primary.totalMinor} paise`);
  await act(priya, assetId, 'CREATE_RESALE', { mode: 'PUBLIC', units: '40', unitPriceMinor: '71000', closesAt }, `/api/assets/${assetId}/resale-listings`);
  const listings = await call(hdfc, 'GET', `/api/offerings?assetId=${assetId}`);
  const resale = listings.items.find((o: { secondary: boolean }) => o.secondary);
  const secondary = await buy(hdfc, resale.id, '40');
  ok(`resale ${secondary.status}`);

  step('Record date, maturity, collection from Tata, payout, redemption');
  await moveClock(citiops, '2027-01-27');
  await until('snapshot', async () => (await call(citiops, 'GET', `/api/assets/${assetId}/servicing`)).payments[0], (p) => p.snapshotTaken);
  ok('record-date snapshot taken; trading frozen');
  await moveClock(citiops, '2027-01-30');
  await until('payment due', async () => (await call(citiops, 'GET', `/api/assets/${assetId}/servicing`)).payments[0], (p) => p.due);
  await service(citiops, citichecker, assetId, 'PRINCIPAL-1', '725000000', `TATA-NEFT-${Date.now()}`);
  const final = await until('redemption', () => call(steelco, 'GET', `/api/assets/${assetId}/ledger?fresh=true`), (v) => v.status === 'REDEEMED');
  ok(`asset ${final.assetId} ${final.status}`);
  await call(citiops, 'POST', '/api/operations/dev/clock', { reset: true });
  console.log('\nInvoice journey completed.');
}

main().catch((error) => {
  console.error(`\n✗ ${error.message}`);
  process.exit(1);
});
