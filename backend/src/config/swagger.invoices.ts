const tags = ['Invoices'];
const submissions = '/api/invoices/submissions';
const submission = submissions + '/{id}';
const submissionId = {
  name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' },
};
const expectedRevision = { type: 'integer', minimum: 1, example: 1, description: 'Copy the latest revision from the submission details.' };
const keyId = { type: 'string', example: 'steelco-signing' };
const textField = { type: 'string', nullable: true };

function jsonBody(schema: object) {
  return { required: true, content: { 'application/json': { schema } } };
}

function registeredAssetId() {
  return { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'Registered asset ID' };
}

const errors = {
  401: { description: 'Bearer token missing or invalid' },
  403: { description: 'Caller is not authorized for this operation' },
};
const submissionErrors = {
  ...errors,
  404: { description: 'Submission not found' },
};
const decisionErrors = {
  ...submissionErrors,
  409: { description: 'Submission state, revision, or signing challenge conflicts with the request' },
  422: { description: 'Request failed validation' },
};

export const invoicePaths = {
  '/api/invoices/custodian/{id}/verification': {
    parameters: [registeredAssetId()],
    post: {
      tags, summary: 'Submit Citi’s invoice verification checklist',
      description: 'All three checks must pass. If any check fails, provide a reasonCode.',
      requestBody: jsonBody({
        type: 'object', required: ['expectedLedgerVersion', 'answers'],
        properties: {
          expectedLedgerVersion: { type: 'string', example: '2' },
          answers: {
            type: 'object', required: ['invoiceDetailsMatch', 'payerAcknowledgementConfirmed', 'eligibleForCustody'],
            properties: {
              invoiceDetailsMatch: { type: 'boolean', example: true },
              payerAcknowledgementConfirmed: { type: 'boolean', example: true },
              eligibleForCustody: { type: 'boolean', example: true },
            },
          },
          reasonCode: { type: 'string', description: 'Include only when reporting a reason for the decision' },
        },
        example: { expectedLedgerVersion: '2', answers: { invoiceDetailsMatch: true, payerAcknowledgementConfirmed: true, eligibleForCustody: true } },
      }),
      responses: { 200: { description: 'Verification committed on Drunix' }, 202: { description: 'Commit outcome unknown' }, ...decisionErrors },
    },
  },
  '/api/invoices/custodian/{id}/valuation': {
    parameters: [registeredAssetId()],
    post: {
      tags, summary: 'Submit Citi’s valuation and unit terms',
      description: 'Use whole rupees for INR amounts. Copy the latest ledgerVersion after Citi verification.',
      requestBody: jsonBody({
        type: 'object', required: ['expectedLedgerVersion', 'amountMinor', 'minUnits', 'maxUnits', 'unitPriceMinor'],
        properties: {
          expectedLedgerVersion: { type: 'string', example: '3' },
          amountMinor: { type: 'string', example: '90000' },
          minUnits: { type: 'string', example: '1' },
          maxUnits: { type: 'string', example: '100' },
          unitPriceMinor: { type: 'string', example: '900' },
        },
      }),
      responses: { 200: { description: 'Valuation committed on Drunix' }, 202: { description: 'Commit outcome unknown' }, ...decisionErrors },
    },
  },
  '/api/invoices/{id}/details': {
    get: {
      tags,
      summary: 'Read the signed invoice details and current asset state',
      description: 'Available to the supplier, payer, and Citi Operations. Use the registered asset ID.',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { 200: { description: 'Frozen invoice details, attestations, and ledger state' }, ...submissionErrors },
    },
  },
  '/api/invoices/payer': {
    get: {
      tags,
      summary: 'List invoices addressed to the signed-in payer',
      responses: { 200: { description: 'Invoices with their latest ledger state, version, and attestations' }, ...errors },
    },
  },
  '/api/invoices/payer/{id}/decision': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'Registered asset ID' }],
    post: {
      tags,
      summary: 'Acknowledge or dispute an invoice as Tata',
      description: 'Uses the local Tata demo signer. Copy the asset ID and ledgerVersion from the payer list.',
      requestBody: jsonBody({
        type: 'object', required: ['decision', 'expectedLedgerVersion'], additionalProperties: false,
        example: { decision: 'ACKNOWLEDGED', expectedLedgerVersion: '1' },
        properties: {
          decision: { type: 'string', enum: ['ACKNOWLEDGED', 'DISPUTED'] },
          expectedLedgerVersion: { type: 'string', example: '1' },
          reasonCode: { type: 'string', description: 'Required for a dispute, for example AMOUNT_MISMATCH.' },
        },
      }),
      responses: {
        200: { description: 'Decision committed on Drunix and projected into PostgreSQL' },
        202: { description: 'Ledger outcome is unknown. Retain the operation ID for reconciliation.' },
        ...decisionErrors,
        503: { description: 'Tata demo signing is disabled' },
      },
    },
  },
  [submissions]: {
    post: {
      tags,
      summary: '01. Upload an invoice PDF',
      requestBody: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } },
          },
        },
      },
      responses: {
        202: { description: 'PDF accepted. Copy submissionId to check extraction.' },
        400: { description: 'Missing file or malformed multipart upload' },
        ...errors,
        409: { description: 'Duplicate PDF. The response includes the existing submission URL.' },
        413: { description: 'PDF exceeds 10 MiB' },
        415: { description: 'Unsupported file type' },
      },
    },
    get: {
      tags,
      summary: 'List SteelCo’s invoice submissions',
      parameters: [{ name: 'after', in: 'query', description: 'Optional nextCursor from a previous page', schema: { type: 'string', format: 'uuid' } }],
      responses: { 200: { description: 'Submission list and nextCursor' }, 400: { description: 'Invalid cursor' }, ...errors },
    },
  },
  [submission]: {
    parameters: [submissionId],
    get: {
      tags,
      summary: '02. Read the submission status, draft, and revision',
      responses: { 200: { description: 'Current submission details and allowed actions' }, ...submissionErrors },
    },
  },
  [submission + '/draft']: {
    parameters: [submissionId],
    patch: {
      tags,
      summary: '03. Correct extracted invoice fields',
      description: 'Send only the fields you want to change. Use dates in YYYY-MM-DD format and represent the amount as a string in whole rupees.',
      requestBody: jsonBody({
        type: 'object', required: ['expectedRevision', 'fields'], additionalProperties: false,
        properties: {
          expectedRevision,
          fields: {
            type: 'object', minProperties: 1, additionalProperties: false,
            example: { invoiceNumber: 'INV-1001' },
            properties: {
              invoiceNumber: textField, supplierName: textField, payerName: textField,
              invoiceDate: { ...textField, format: 'date' }, dueDate: { ...textField, format: 'date' },
              amountMinor: { ...textField, pattern: '^[1-9][0-9]{0,18}$' },
              currency: { ...textField, enum: ['INR', null] },
            },
          },
        },
      }),
      responses: { 200: { description: 'Draft updated. Use the returned revision for verification.' }, ...decisionErrors },
    },
  },
  [submission + '/verify']: {
    parameters: [submissionId],
    post: {
      tags,
      summary: '04. Confirm the draft and queue verification',
      requestBody: jsonBody({
        type: 'object', required: ['expectedRevision'], additionalProperties: false, properties: { expectedRevision },
      }),
      responses: { 202: { description: 'Verification queued. Check for AWAITING_SIGNATURE or REVIEW_REQUIRED.' }, ...decisionErrors },
    },
  },
  [submission + '/challenges']: {
    parameters: [submissionId],
    post: {
      tags,
      summary: '05. Get the SteelCo signing challenge',
      requestBody: jsonBody({
        type: 'object', required: ['expectedRevision', 'keyId'], additionalProperties: false, properties: { expectedRevision, keyId },
      }),
      responses: { 201: { description: 'Signing challenge with challengeId, keyId, domain, and payloadBase64.' }, ...decisionErrors },
    },
  },
  [submission + '/attest']: {
    parameters: [submissionId],
    post: {
      tags,
      summary: '06. Submit SteelCo’s approval and queue registration',
      description: 'Copy challengeId and keyId from the challenge response. Demo approval requires HARVEY_DEMO_SIGNING=true.',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object', required: ['challengeId', 'keyId'], additionalProperties: false,
              oneOf: [{ required: ['demo'] }, { required: ['signatureBase64'] }],
              properties: {
                challengeId: { type: 'string', format: 'uuid' }, keyId,
                demo: { type: 'boolean', enum: [true] }, signatureBase64: { type: 'string', format: 'byte' },
              },
            },
            example: { challengeId: '123e4567-e89b-42d3-a456-426614174000', keyId: 'steelco-signing', demo: true },
          },
        },
      },
      responses: { 202: { description: 'Registration queued. Read the submission again to check for REGISTERED.' }, ...decisionErrors },
    },
  },
  '/api/workflow-events': {
    get: {
      tags,
      summary: 'Stream invoice workflow updates',
      description: 'This connection stays open. Use the submission detail operation for a one-time status check in Swagger.',
      responses: { 200: { description: 'Server-sent events', content: { 'text/event-stream': { schema: { type: 'string' } } } }, ...errors },
    },
  },
};
