// OpenAPI entries for the rail endpoints (plan section 8), generated from one table so the docs
// stay in step with the routes. Mutating routes document the required Idempotency-Key header.
type Route = [method: 'get' | 'post' | 'patch', path: string, tag: string, summary: string, body?: Record<string, unknown>];

const approval = { challengeId: 'uuid', useDemoWallet: true };

const ROUTES: Route[] = [
  ['post', '/api/invoices/submissions', 'Rail: intake', 'Upload an invoice PDF (multipart field "file")'],
  ['post', '/api/bonds/submissions', 'Rail: intake', 'Upload a bond offer document with issuer fields (multipart "file" + "fields" JSON)'],
  ['get', '/api/submissions/{id}', 'Rail: intake', 'Submission status, draft fields, review issues and allowed actions'],
  ['patch', '/api/submissions/{id}/draft', 'Rail: intake', 'Correct extracted fields', { expectedRevision: 1, fields: { buyerParticipantId: 'ORG-TATA' } }],
  ['post', '/api/submissions/{id}/submit', 'Rail: intake', 'Freeze the reviewed version and queue the source check', { expectedRevision: 1 }],
  ['post', '/api/submissions/{id}/challenges', 'Rail: intake', 'Get the RegistrationStatement bytes to sign'],
  ['post', '/api/submissions/{id}/attest', 'Rail: intake', 'Approve registration (signature or demo wallet)', approval],
  ['post', '/api/submissions/{id}/withdraw', 'Rail: intake', 'Withdraw before signing', { reasonCode: 'NO_LONGER_NEEDED' }],
  ['get', '/api/assets/{assetId}/ledger', 'Rail: assets', 'Ledger-backed asset view (?fresh=true reads the ledger)'],
  ['get', '/api/assets/{assetId}/offering-preview', 'Rail: assets', 'Preview a split (?mode=&totalUnits=&offeredUnits=)'],
  ['post', '/api/assets/{assetId}/challenges', 'Rail: assets', 'Challenge for PAYER_DECISION, CUSTODIAN_DECISION, RECORD_VALUATION, VALUATION_DECISION, OPEN_OFFERING, CLOSE_OFFERING or CREATE_RESALE', { action: 'PAYER_DECISION', terms: { decision: 'ACKNOWLEDGED' } }],
  ['post', '/api/assets/{assetId}/attestations', 'Rail: assets', 'Approve a payer or custodian decision', approval],
  ['post', '/api/assets/{assetId}/valuations', 'Rail: assets', 'Approve Citi valuation', approval],
  ['post', '/api/assets/{assetId}/valuation-decisions', 'Rail: assets', 'Approve the supplier decision on the valuation', approval],
  ['post', '/api/assets/{assetId}/offerings', 'Rail: offerings', 'Approve opening an offering', approval],
  ['post', '/api/assets/{assetId}/resale-listings', 'Rail: offerings', 'Approve a resale listing', approval],
  ['post', '/api/offerings/{offeringId}/close', 'Rail: offerings', 'Approve closing an offering', approval],
  ['get', '/api/offerings', 'Rail: offerings', 'List visible offerings (?status=&assetId=&mode=)'],
  ['get', '/api/offerings/{offeringId}', 'Rail: offerings', 'Offering detail'],
  ['post', '/api/offerings/{offeringId}/purchases', 'Rail: settlement', 'Start a PUBLIC purchase; returns the terms to sign', { units: '100' }],
  ['post', '/api/purchases/{purchaseId}/confirm', 'Rail: settlement', 'Approve the purchase terms', approval],
  ['get', '/api/purchases/{purchaseId}', 'Rail: settlement', 'Purchase status'],
  ['post', '/api/offerings/{offeringId}/quotes', 'Rail: settlement', 'Invited institution quotes for the whole position', { totalMinor: '695000000' }],
  ['post', '/api/quotes/{purchaseId}/confirm', 'Rail: settlement', 'Invitee approves its quote', approval],
  ['post', '/api/quotes/{purchaseId}/challenges', 'Rail: settlement', 'Seller gets the sale-approval bytes'],
  ['post', '/api/quotes/{purchaseId}/decision', 'Rail: settlement', 'Seller accepts (with approval) or rejects', { decision: 'ACCEPT', approval }],
  ['get', '/api/settlements/{settlementId}', 'Rail: settlement', 'Settlement status (reservation, payment, ownership)'],
  ['post', '/api/settlements/{settlementId}/cancel-challenges', 'Rail: settlement', 'Buyer gets cancellation bytes', { reasonCode: 'BUYER_CANCELLED' }],
  ['post', '/api/settlements/{settlementId}/cancel', 'Rail: settlement', 'Buyer approves cancellation', approval],
  ['get', '/api/holdings', 'Rail: settlement', 'Holdings (?assetId=)'],
  ['get', '/api/assets/{assetId}/servicing', 'Rail: servicing', 'Schedule, collections and payouts'],
  ['post', '/api/operations/collections', 'Rail: servicing', 'Record simulated payer funds', { assetId: 'INV-...', paymentId: 'PRINCIPAL-1', amountMinor: '725000000', reference: 'TATA-NEFT-001' }],
  ['post', '/api/operations/payouts/{assetId}/{paymentId}/prepare', 'Rail: servicing', 'Maker prepares the payout batch'],
  ['post', '/api/operations/payouts/{assetId}/{paymentId}/approve', 'Rail: servicing', 'Checker (different user) approves the batch digest', { digest: '64 hex' }],
  ['post', '/api/operations/payouts/{assetId}/{paymentId}/retry', 'Rail: servicing', 'Retry failed payout items'],
  ['post', '/api/operations/servicing/tick', 'Rail: servicing', 'Run the servicing scheduler and expiry now', {}],
  ['post', '/api/operations/dev/clock', 'Rail: servicing', 'Dev only: move the emulator ledger clock', { now: '2027-01-27T06:00:00Z' }],
  ['get', '/api/operations/{operationId}', 'Rail: operations', 'Status of one ledger operation'],
  ['get', '/api/operations/ledger-operations', 'Rail: operations', 'List ledger operations (?status=UNKNOWN)'],
  ['post', '/api/operations/ledger-operations/{operationId}/reconcile', 'Rail: operations', 'Requeue an UNKNOWN operation'],
  ['get', '/api/operations/discrepancies', 'Rail: operations', 'Open discrepancies'],
  ['post', '/api/operations/discrepancies/{id}/resolve', 'Rail: operations', 'Resolve a discrepancy', { resolution: 'Verified with bank statement' }],
  ['get', '/api/workflow-events', 'Rail: operations', 'Server-sent events (Last-Event-ID resumes)'],
  ['get', '/api/governance/ledger/status', 'Rail: governance', 'Ledger trust setup status'],
  ['post', '/api/governance/ledger/bootstrap', 'Rail: governance', 'Dev: bootstrap governance, participants, keys, definitions'],
  ['post', '/api/governance/ledger/claim-aliases', 'Rail: governance', 'Link an alias claim reference', { alias: { namespace: 'GST_IRN', reference: 'x' }, canonical: { namespace: 'GST_IRN', reference: 'y' } }],
  ['post', '/api/governance/ledger/keys/{keyId}/revoke', 'Rail: governance', 'Revoke a signing, issuer or payment key'],
  ['post', '/api/wallet/sign', 'Rail: governance', 'Dev demo wallet: sign one of your challenges', { challengeId: 'uuid' }],
];

export function railPaths(): Record<string, Record<string, unknown>> {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [method, path, tag, summary, body] of ROUTES) {
    const params = [...path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
    if (method !== 'get') params.push({ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string' } } as never);
    paths[path] = paths[path] ?? {};
    paths[path][method] = {
      tags: [tag],
      summary,
      security: [{ bearerAuth: [] }],
      parameters: params,
      ...(body ? { requestBody: { required: true, content: { 'application/json': { example: body } } } } : {}),
      responses: { 200: { description: 'OK' }, 201: { description: 'Created' }, 202: { description: 'Accepted (see statusUrl)' }, 400: { description: 'Malformed' }, 403: { description: 'Forbidden' }, 404: { description: 'Not found' }, 409: { description: 'Conflict' }, 422: { description: 'Invalid terms or signature' } },
    };
  }
  return paths;
}
