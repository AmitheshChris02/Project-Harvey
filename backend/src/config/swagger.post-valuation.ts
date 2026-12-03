// OpenAPI paths for valuation decisions, financing routes, marketplace, purchases, servicing reads
// and the Citi Operations desk. Amounts, unit counts and ledger versions are strings.
const amount = { type: 'string', pattern: '^[1-9][0-9]*$', example: '50000000' };
const version = { type: 'string', example: '5', description: 'Current ledger version of the asset' };
const instant = { type: 'string', format: 'date-time', example: '2026-12-15T12:00:00Z' };
const path = (name: string, description: string) => ({ name, in: 'path', required: true, schema: { type: 'string' }, description });
const assetId = path('assetId', 'Registered asset ID');
const paymentId = path('paymentId', 'Scheduled payment ID, for example coupon-1 or principal');
const body = (schema: object) => ({ required: true, content: { 'application/json': { schema } } });
const action = { type: 'object', properties: { code: { type: 'string' }, method: { type: 'string' }, href: { type: 'string' } } };
const committed = {
  type: 'object', properties: {
    operationId: { type: 'string' }, ledgerTxId: { type: 'string' }, state: { type: 'string' }, ledgerVersion: { type: 'string' },
  },
};
const errors = {
  401: { description: 'Bearer token missing or invalid' },
  403: { description: 'Caller is not authorized' },
  404: { description: 'Not found or not visible to the caller' },
  409: { description: 'State, version or one-winner conflict' },
  422: { description: 'Validation failed' },
};
const uncertain = { 202: { description: 'Ledger outcome unknown. Poll statusUrl; the original operation is reconciled before another write.' } };
const ok = (description: string, schema: object = { type: 'object' }) => ({ 200: { description, content: { 'application/json': { schema } } } });
const valuationTags = ['Valuation decisions'];
const financingTags = ['Financing'];
const marketTags = ['Marketplace and purchases'];
const servicingTags = ['Servicing'];
const opsTags = ['Citi Operations'];
const page = [
  { name: 'cursor', in: 'query', schema: { type: 'string' } },
  { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 25 } },
];

export const postValuationPaths = {
  '/api/bonds/submissions': {
    post: {
      tags: ['Municipal bonds'],
      summary: 'Upload a municipal bond offering PDF and queue field extraction',
      requestBody: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } },
          },
        },
      },
      responses: { 202: { description: 'Returns submissionId, statusUrl and eventsUrl' }, ...errors, 409: { description: 'Duplicate PDF' } },
    },
    get: {
      tags: ['Municipal bonds'],
      summary: 'List municipal bond submissions for the authenticated issuer',
      responses: { ...ok('Bond submissions with documents, draftFields, reviewIssues and allowedActions'), ...errors },
    },
  },
  '/api/bonds/submissions/{id}': { get: { tags: ['Municipal bonds'], summary: 'Check municipal bond submission status and draft',
    parameters: [path('id','Submission ID')], responses: { ...ok('Status, documents, draftFields, reviewIssues and confirmed asset ID'), ...errors } } },
  '/api/bonds/submissions/{id}/draft': { patch: { tags: ['Municipal bonds'], summary: 'Edit extracted municipal bond draft fields',
    parameters: [path('id', 'Submission ID')],
    requestBody: body({ type: 'object', required: ['expectedRevision', 'fields'], properties: {
      expectedRevision: { type: 'integer', minimum: 1 },
      fields: { type: 'object', properties: {
        issuanceReference: { type: 'string', example: 'CHENNAI-2026-01' },
        issuerName: { type: 'string', example: 'Chennai Municipal Corporation' },
        faceValueMinor: amount,
        currency: { type: 'string', enum: ['INR'] },
        issueDate: { type: 'string', format: 'date' },
        maturityDate: { type: 'string', format: 'date' },
        description: { type: 'string' },
      } },
    } }),
    responses: { ...ok('Updated bond submission view'), ...errors } } },
  '/api/bonds/submissions/{id}/verify': { post: { tags: ['Municipal bonds'], summary: 'Queue municipal bond verification',
    parameters: [path('id', 'Submission ID')],
    requestBody: body({ type: 'object', required: ['expectedRevision'], properties: { expectedRevision: { type: 'integer', minimum: 1 } } }),
    responses: { 202: { description: 'Verification queued' }, ...errors } } },
  '/api/bonds/submissions/{id}/challenges': { post: { tags: ['Municipal bonds'], summary: 'Create signing challenge for verified bond statement',
    parameters: [path('id', 'Submission ID')],
    requestBody: body({ type: 'object', required: ['expectedRevision'], properties: { expectedRevision: { type: 'integer', minimum: 1 }, keyId: { type: 'string' } } }),
    responses: { 201: { description: 'Signing challenge' }, ...errors } } },
  '/api/bonds/submissions/{id}/attest': { post: { tags: ['Municipal bonds'], summary: 'Attest and queue Drunix bond registration',
    parameters: [path('id', 'Submission ID')],
    requestBody: body({ type: 'object', required: ['challengeId'], properties: { challengeId: { type: 'string', format: 'uuid' }, keyId: { type: 'string' }, signatureBase64: { type: 'string' }, demo: { type: 'boolean' } } }),
    responses: { 202: { description: 'Bond registration queued' }, ...errors } } },
  '/api/documents/{id}/content': { get: { tags: ['Invoices', 'Municipal bonds', 'Citi Operations'], summary: 'Stream stored PDF binary (originator or Citi verification desk only)',
    parameters: [path('id', 'SubmissionDocument ID')],
    responses: { 200: { description: 'application/pdf binary stream' }, 403: { description: 'Caller is neither originator nor Citi verification desk' }, 404: { description: 'Document not found' } } } },
  '/api/me/orders': { get: { tags: marketTags, summary: 'View my sell orders and purchase or sale history',
    responses: { ...ok('Sell orders and trades scoped to the authenticated participant'), ...errors } } },
  '/api/me/holdings/{assetId}/sell-orders': { post: { tags: marketTags, parameters: [assetId],
    summary: 'List free holding units for public resale',
    requestBody: body({ type: 'object', required: ['units', 'unitPriceMinor', 'expiresAt', 'expectedLedgerVersion'],
      properties: { units: amount, unitPriceMinor: amount, expiresAt: instant, expectedLedgerVersion: version } }),
    responses: { ...ok('Committed listing and offering ID'), ...uncertain, ...errors } } },
  '/api/assets/custodian/{id}/valuation': {
    parameters: [path('id', 'Invoice or bond asset ID')],
    post: {
      tags: valuationTags, summary: 'Citi anchors an invoice or bond valuation',
      description: 'Invoices omit couponTerms and must value below face. Bonds require couponTerms; the project estimate stays separate from the position valuation and face principal.',
      requestBody: body({ type: 'object', required: ['expectedLedgerVersion', 'amountMinor', 'minUnits', 'maxUnits', 'unitPriceMinor'], properties: {
        expectedLedgerVersion: version, amountMinor: amount, minUnits: amount, maxUnits: amount, unitPriceMinor: amount,
        couponTerms: { type: 'object', required: ['projectValueMinor', 'annualCouponBps', 'paymentsPerYear', 'collectionAccount'], properties: {
          projectValueMinor: amount, annualCouponBps: { type: 'integer', example: 800 }, paymentsPerYear: { type: 'integer', example: 2 },
          collectionAccount: { type: 'string', example: 'citi-collections' } } },
      } }),
      responses: { ...ok('Valuation committed', committed), ...uncertain, ...errors },
    },
  },
  '/api/assets/{assetId}/valuation-decisions': {
    parameters: [assetId],
    post: {
      tags: valuationTags, summary: 'Originator accepts or rejects Citi’s valuation',
      description: 'Signed by the originator against the specific valuation and the current ledger version. Acceptance of a bond valuation creates the immutable payment schedule in the same ledger transaction.',
      requestBody: body({ type: 'object', required: ['valuationId', 'expectedLedgerVersion', 'decision'], properties: {
        valuationId: { type: 'string' }, expectedLedgerVersion: version, decision: { type: 'string', enum: ['ACCEPTED', 'REJECTED'] },
        reasonCode: { type: 'string', example: 'PRICE_TOO_LOW' } } }),
      responses: { ...ok('VALUATION_ACCEPTED or VALUATION_REJECTED', { ...committed, properties: { ...committed.properties,
        valuationId: { type: 'string' }, decision: { type: 'string' }, payments: { type: 'array', items: { type: 'object' } },
        allowedActions: { type: 'array', items: action } } }), ...uncertain, ...errors },
    },
  },
  '/api/assets/{assetId}/payment-schedule': {
    parameters: [assetId],
    post: {
      tags: servicingTags, summary: 'Assign an originator-signed schedule to an existing invoice',
      description: 'One principal payment collected by Citi; record date is the preceding UTC day. Not used for coupon-enabled assets.',
      requestBody: { required: false, content: { 'application/json': { schema: { type: 'object', properties: { collectionAccount: { type: 'string' } } } } } },
      responses: { ...ok('Schedule committed and projected'), ...uncertain, ...errors },
    },
  },
  '/api/assets/{assetId}/financing-requests': {
    parameters: [assetId, { name: 'Idempotency-Key', in: 'header', schema: { type: 'string' } }],
    post: {
      tags: financingTags, summary: 'Seller chooses one financing route',
      description: 'PUBLIC opens a public offering of offeredUnits out of totalUnits. DIRECT names one admitted institution. ALL_INSTITUTIONS is visible to every eligible institution. Whole-position routes sell the full supply (one unit for a fresh asset) and require Citi’s valuation bounds to allow it. One active mandate per asset.',
      requestBody: body({ oneOf: [
        { type: 'object', required: ['route', 'expiresAt', 'expectedLedgerVersion', 'totalUnits', 'offeredUnits'], properties: {
          route: { type: 'string', enum: ['PUBLIC'] }, expiresAt: instant, expectedLedgerVersion: version, totalUnits: amount, offeredUnits: amount } },
        { type: 'object', required: ['route', 'expiresAt', 'expectedLedgerVersion', 'institutionId'], properties: {
          route: { type: 'string', enum: ['DIRECT'] }, expiresAt: instant, expectedLedgerVersion: version, institutionId: { type: 'string', example: 'hdfc' } } },
        { type: 'object', required: ['route', 'expiresAt', 'expectedLedgerVersion'], properties: {
          route: { type: 'string', enum: ['ALL_INSTITUTIONS'] }, expiresAt: instant, expectedLedgerVersion: version } },
      ] }),
      responses: { 201: { description: 'Institutional request open' }, ...ok('Public offering committed'), ...uncertain, ...errors },
    },
  },
  '/api/marketplace/listings': {
    get: {
      tags: marketTags, summary: 'Open public listings',
      parameters: [{ name: 'assetType', in: 'query', schema: { type: 'string', enum: ['INVOICE', 'BOND'] } }, ...page],
      responses: { ...ok('Paginated listings without institutional requests or private evidence'), ...errors },
    },
  },
  '/api/financing-requests': {
    get: {
      tags: financingTags, summary: 'Bank inbox (direct) or shared board (all-institutions)',
      parameters: [{ name: 'scope', in: 'query', required: true, schema: { type: 'string', enum: ['direct', 'all-institutions'] } }],
      responses: { ...ok('Requests with asset summary, expiry, own response state and allowed actions'), ...errors },
    },
  },
  '/api/financing-requests/{id}/responses': {
    parameters: [path('id', 'Financing request ID')],
    post: {
      tags: financingTags, summary: 'Bank accepts with a whole-position quote, or declines',
      description: 'A positive response is the bank’s signed institutional purchase instruction. A decline ends that bank’s participation; on the shared board other banks may still respond.',
      requestBody: body({ oneOf: [
        { type: 'object', required: ['decision', 'quoteTotalMinor', 'currency', 'expiresAt'], properties: {
          decision: { type: 'string', enum: ['ACCEPTED'] }, quoteTotalMinor: amount, currency: { type: 'string', example: 'INR' }, expiresAt: instant } },
        { type: 'object', required: ['decision'], properties: { decision: { type: 'string', enum: ['DECLINED'] }, reasonCode: { type: 'string' } } },
      ] }),
      responses: { 201: { description: 'Response recorded' }, ...errors },
    },
    get: { tags: financingTags, summary: 'Seller reviews responses (losing quotes stay private to the seller)', responses: { ...ok('Responses'), ...errors } },
  },
  '/api/financing-requests/{id}/selection': {
    parameters: [path('id', 'Financing request ID')],
    post: {
      tags: financingTags, summary: 'Seller selects one response and consents to its terms',
      description: 'Persists the single winner, countersigns the sale approval and opens a SINGLE ledger offering to the selected financier. Settlement starts automatically. Re-posting the same responseId resumes after a crash.',
      requestBody: body({ type: 'object', required: ['responseId', 'consent'], properties: { responseId: { type: 'string', format: 'uuid' }, consent: { type: 'boolean', enum: [true] } } }),
      responses: { ...ok('Offering committed', committed), ...uncertain, ...errors },
    },
  },
  '/api/offerings/{id}/purchases': {
    parameters: [path('id', 'Ledger offering ID')],
    post: {
      tags: marketTags, summary: 'Buy units from a public offering',
      description: 'Buyer approval binds units, amount, currency, seller, offering and expiry. Settlement: hold, reserve, transfer, release, confirm.',
      requestBody: body({ type: 'object', required: ['units'], properties: { units: amount } }),
      responses: { 202: { description: 'Purchase accepted; poll statusUrl' }, ...errors },
    },
  },
  '/api/purchases/{id}': {
    parameters: [path('id', 'Purchase ID')],
    get: { tags: marketTags, summary: 'Payment, reservation, transfer and completion status (buyer and seller only)', responses: { ...ok('Purchase status'), ...errors } },
  },
  '/api/me/holdings': { get: { tags: marketTags, summary: 'Caller’s holdings', responses: { ...ok('Holdings'), ...errors } } },
  '/api/assets/{assetId}/payments': {
    parameters: [assetId],
    get: { tags: servicingTags, summary: 'Scheduled payments and caller entitlement', responses: { ...ok('Payments'), ...errors } },
  },
  '/api/assets/{assetId}/payments/{paymentId}': {
    parameters: [assetId, paymentId],
    get: { tags: servicingTags, summary: 'One payment with snapshot and holder entitlements', responses: { ...ok('Payment'), ...errors } },
  },
  '/api/operations/collections': {
    get: {
      tags: opsTags, summary: 'Citi collection queue',
      parameters: [{ name: 'status', in: 'query', schema: { type: 'string', enum: ['due', 'overdue', 'partially-funded'] } }, ...page],
      responses: { ...ok('Collections'), ...errors },
    },
  },
  '/api/operations/collections/exceptions': {
    get: { tags: opsTags, summary: 'Rejected or unconfirmed receipts and failed servicing jobs', responses: { ...ok('Exceptions'), ...errors } },
  },
  '/api/operations/collections/{assetId}/{paymentId}/receipts': {
    parameters: [assetId, paymentId],
    post: {
      tags: opsTags, summary: 'Confirm an incoming payment by adapter receipt reference',
      requestBody: body({ type: 'object', required: ['receiptReference'], properties: { receiptReference: { type: 'string', example: 'COLL-001' } } }),
      responses: { ...ok('Funding recorded', { type: 'object', properties: {
        receiptReference: { type: 'string' }, collectedMinor: { type: 'string' }, outstandingMinor: { type: 'string' },
        fundingStatus: { type: 'string' }, ledgerTxId: { type: 'string' } } }), ...uncertain, ...errors },
    },
  },
  '/api/operations/payout-batches': {
    get: {
      tags: opsTags, summary: 'Payout batches, for example awaiting checker approval',
      parameters: [{ name: 'status', in: 'query', schema: { type: 'string', example: 'PREPARED' } }, ...page],
      responses: { ...ok('Batches'), ...errors },
    },
  },
  '/api/operations/payout-batches/{assetId}/{paymentId}': {
    parameters: [assetId, paymentId],
    get: { tags: opsTags, summary: 'Batch detail with snapshot reference, holder amounts and statuses', responses: { ...ok('Batch'), ...errors } },
  },
  '/api/operations/payout-batches/{assetId}/{paymentId}/approval': {
    parameters: [assetId, paymentId],
    post: {
      tags: opsTags, summary: 'Checker approves the batch digest',
      description: 'The maker cannot approve their own batch and a stale digest fails. Disbursement is enqueued once, after a valid commit.',
      requestBody: body({ type: 'object', required: ['digest'], properties: { digest: { type: 'string', pattern: '^[0-9a-f]{64}$' } } }),
      responses: { ...ok('Approved', committed), ...uncertain, ...errors },
    },
  },
  '/api/operations/payout-batches/{assetId}/{paymentId}/retry': {
    parameters: [assetId, paymentId],
    post: { tags: opsTags, summary: 'Retry failed payout items without repeating paid ones', responses: { ...ok('Retried count'), ...errors } },
  },
};
