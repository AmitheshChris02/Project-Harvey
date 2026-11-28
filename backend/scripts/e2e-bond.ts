// End-to-end municipal bond journey over HTTP on the same rail: register with fixed units and a
// coupon schedule → custodian check → public issue → coupon → principal → redemption.
import { buildSimplePdf } from '../src/lib/pdf/simple-pdf';
import { act, buy, call, login, moveClock, ok, service, step, until } from './e2e-lib';

async function main() {
  const [chennai, citiops, citichecker, priya] = await Promise.all(['chennai', 'citiops', 'citichecker', 'priya'].map((name) => login(`${name}@tasr.demo`)));
  await call(citiops, 'POST', '/api/operations/dev/clock', { reset: true });

  step('Chennai submits the bond offer document and particulars');
  const suffix = String(Date.now() % 10_000).padStart(4, '0');
  const fields = { isin: `INE0CHN2${suffix}`, faceValueMinor: '10000000000', fixedUnits: '1000000', issueUnitPriceMinor: '10000', currency: 'INR', issueDate: '2026-12-01', maturityDate: '2028-12-01', couponBps: 750 };
  const form = new FormData();
  form.append('file', new Blob([buildSimplePdf(['Chennai water bond', `ISIN ${fields.isin}`, String(Date.now())])], { type: 'application/pdf' }), 'offer.pdf');
  form.append('fields', JSON.stringify(fields));
  const uploaded = await call(chennai, 'POST', '/api/bonds/submissions', undefined, form);
  const sub = `/api/submissions/${uploaded.submissionId}`;
  await call(chennai, 'POST', `${sub}/submit`, { expectedRevision: 1 });
  await until('source check', () => call(chennai, 'GET', sub), (v) => v.status === 'MATCHED');
  const challenge = await call(chennai, 'POST', `${sub}/challenges`);
  ok(`schedule: ${challenge.display.schedule.payments.map((p: { id: string }) => p.id).join(', ')}`);
  await call(chennai, 'POST', `${sub}/attest`, { challengeId: challenge.challengeId, useDemoWallet: true });
  const assetId = (await until('registration', () => call(chennai, 'GET', sub), (v) => v.status === 'REGISTERED')).assetId as string;
  ok(`registered ${assetId}`);

  step('Citi verifies; Chennai issues 1,000,000 units; Priya buys 50');
  await act(citiops, assetId, 'CUSTODIAN_DECISION', { decision: 'PASSED' }, `/api/assets/${assetId}/attestations`);
  const closesAt = new Date(Date.now() + 5 * 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  await act(chennai, assetId, 'OPEN_OFFERING', { mode: 'PUBLIC', offeredUnits: '1000000', closesAt }, `/api/assets/${assetId}/offerings`);
  const asset = await call(chennai, 'GET', `/api/assets/${assetId}/ledger?fresh=true`);
  ok(`purchase ${(await buy(priya, asset.activeOfferingId, '50')).status}`);

  step('Coupon 2027');
  await moveClock(citiops, '2027-11-16');
  await moveClock(citiops, '2027-12-01');
  await service(citiops, citichecker, assetId, 'COUPON-2027', '750000000', `CHN-COUPON-${Date.now()}`);

  step('Principal at maturity and redemption');
  await moveClock(citiops, '2028-11-16');
  await moveClock(citiops, '2028-12-01');
  await service(citiops, citichecker, assetId, 'PRINCIPAL-1', '10000000000', `CHN-PRINCIPAL-${Date.now()}`);
  ok((await until('redemption', () => call(chennai, 'GET', `/api/assets/${assetId}/ledger?fresh=true`), (v) => v.status === 'REDEEMED')).status);
  await call(citiops, 'POST', '/api/operations/dev/clock', { reset: true });
  console.log('\nBond journey completed.');
}

main().catch((error) => {
  console.error(`\n✗ ${error.message}`);
  process.exit(1);
});
