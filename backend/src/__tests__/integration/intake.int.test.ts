// I2 intake and registration (plan section 14.2).
import type { Express } from 'express';
import { createTestContext, type TestContext } from '../helpers/context';
import { as, demoInvoice, invoicePdf, login, registerInvoice, testApp, type Session } from '../helpers/actors';
import { buildInvoicePdf } from '../../lib/pdf/simple-pdf';
import { governance } from '../../integrations/drunix/calls';

let ctx: TestContext;
let app: Express;
let steelco: Session;
let tata: Session;

beforeAll(async () => {
  ctx = await createTestContext({ UPLOAD_MAX_BYTES: '20000' });
  app = testApp(ctx);
  steelco = await login(app, 'steelco@tasr.demo');
  tata = await login(app, 'tata@tasr.demo');
});
afterAll(async () => {
  await ctx.close();
});

describe('I2 intake and registration', () => {
  it('registers an invoice end to end and anchors it on the ledger', async () => {
    const result = await registerInvoice(ctx, app, steelco);
    expect(result.status).toBe('REGISTERED');
    const ledger = (await ctx.emulator.state(`ASSET~${result.assetId}`))[`ASSET~${result.assetId}`] as Record<string, unknown>;
    expect(ledger.state).toBe('AWAITING_PAYER_ACKNOWLEDGEMENT');
    expect(ledger.ledgerVersion).toBe('1');
    expect(ledger.originatorOrgId).toBe('ORG-STEELCO');
    expect(ledger.counterpartyOrgId).toBe('ORG-TATA');
    expect((ledger.schedule as { payments: unknown[] }).payments).toHaveLength(1);
    const asset = await ctx.db.asset.findUniqueOrThrow({ where: { assetId: result.assetId }, include: { invoiceDetails: true } });
    expect(asset.chainState).toBe('AWAITING_PAYER_ACKNOWLEDGEMENT');
    expect(asset.faceValueMinor).toBe(725000000n);
    expect(asset.invoiceDetails?.paymentTerms).toBe(90);
    expect(await ctx.db.scheduledPaymentProjection.count({ where: { assetId: result.assetId } })).toBe(1);
    const events = await ctx.db.workflowEvent.findMany({ where: { subjectId: result.assetId } });
    expect(events.map((e) => e.status)).toContain('AWAITING_PAYER_ACKNOWLEDGEMENT');
    const operation = await as(app, steelco).get(`/api/operations/${result.operationId}`);
    expect(operation.body.status).toBe('COMMITTED');
  });

  it('blocks a re-upload of the same PDF and audits the attempt', async () => {
    const pdf = invoicePdf();
    const first = await as(app, steelco).upload('/api/invoices/submissions', pdf);
    expect(first.status).toBe(202);
    const second = await as(app, steelco).upload('/api/invoices/submissions', pdf);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('DUPLICATE_DOCUMENT');
    expect(second.body.error.existingUrl).toBe(`/api/submissions/${first.body.submissionId}`);
    expect(await ctx.db.auditEvent.count({ where: { action: 'DUPLICATE_UPLOAD', resourceId: first.body.submissionId } })).toBe(1);
  });

  it('accepts exactly one of two concurrent uploads of the same PDF', async () => {
    const pdf = invoicePdf();
    const results = await Promise.all([
      as(app, steelco).upload('/api/invoices/submissions', pdf),
      as(app, steelco).upload('/api/invoices/submissions', pdf),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([202, 409]);
  });

  it('rejects oversized, non-PDF and empty files and requires an idempotency key', async () => {
    const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(30000, 32)]);
    expect((await as(app, steelco).upload('/api/invoices/submissions', big)).status).toBe(413);
    const text = await as(app, steelco).upload('/api/invoices/submissions', Buffer.from('hello world'), 'fake.pdf');
    expect(text.status).toBe(415);
    expect((await as(app, steelco).upload('/api/invoices/submissions', Buffer.alloc(0))).status).toBe(400);
    const noKey = await as(app, steelco).post('/api/submissions/x/submit', { expectedRevision: 1 }).set('Idempotency-Key', '');
    expect(noKey.status).toBe(400);
  });

  it('replays an identical request and rejects a reused key with a different body', async () => {
    const pdf = invoicePdf();
    const key = 'replay-key-0001';
    const first = await as(app, steelco).upload('/api/invoices/submissions', pdf, 'a.pdf', key);
    const replay = await as(app, steelco).upload('/api/invoices/submissions', pdf, 'a.pdf', key);
    expect(replay.status).toBe(202);
    expect(replay.headers['idempotent-replay']).toBe('true');
    expect(replay.body.submissionId).toBe(first.body.submissionId);
    const changed = await as(app, steelco).upload('/api/invoices/submissions', invoicePdf(), 'a.pdf', key);
    expect(changed.status).toBe(409);
    expect(changed.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('requires review for unreadable fields, guards revisions and editable fields', async () => {
    const pdf = buildInvoicePdf({ ...demoInvoice(), buyerName: 'Unknown Buyer Ltd' });
    const uploaded = await as(app, steelco).upload('/api/invoices/submissions', pdf);
    await ctx.drain();
    const id = uploaded.body.submissionId;
    const view = await as(app, steelco).get(`/api/submissions/${id}`);
    expect(view.body.status).toBe('REVIEW_REQUIRED');
    expect(view.body.reviewIssues).toEqual(expect.arrayContaining([{ field: 'buyerParticipantId', code: 'UNKNOWN_BUYER' }]));
    const blocked = await as(app, steelco).post(`/api/submissions/${id}/submit`, { expectedRevision: Number(view.body.revision) });
    expect(blocked.status).toBe(422);
    expect((await as(app, steelco).patch(`/api/submissions/${id}/draft`, { expectedRevision: 99, fields: { buyerParticipantId: 'ORG-TATA' } })).status).toBe(409);
    const notEditable = await as(app, steelco).patch(`/api/submissions/${id}/draft`, { expectedRevision: Number(view.body.revision), fields: { supplierOrgId: 'x' } });
    expect(notEditable.status).toBe(422);
    expect(notEditable.body.error.code).toBe('FIELD_NOT_EDITABLE');
    const fixed = await as(app, steelco).patch(`/api/submissions/${id}/draft`, { expectedRevision: Number(view.body.revision), fields: { buyerParticipantId: 'ORG-TATA' } });
    expect(fixed.status).toBe(200);
    expect(fixed.body.reviewIssues).toEqual([]);
    expect(Number(fixed.body.revision)).toBe(Number(view.body.revision) + 1);
  });

  it('sends a mismatched invoice back to review without touching the ledger', async () => {
    const uploaded = await as(app, steelco).upload('/api/invoices/submissions', invoicePdf({ documentNumber: `MISMATCH-${Date.now()}` }));
    await ctx.drain();
    const id = uploaded.body.submissionId;
    const view = await as(app, steelco).get(`/api/submissions/${id}`);
    await as(app, steelco).post(`/api/submissions/${id}/submit`, { expectedRevision: Number(view.body.revision) });
    await ctx.drain();
    const after = await as(app, steelco).get(`/api/submissions/${id}`);
    expect(after.body.status).toBe('REVIEW_REQUIRED');
    expect(after.body.reasonCode).toBe('AMOUNT_MISMATCH');
    expect(after.body.verification).toEqual([{ attemptNo: 1, status: 'MISMATCH', reasonCode: 'AMOUNT_MISMATCH' }]);
    expect(await ctx.db.ledgerOperation.count({ where: { subjectId: id } })).toBe(0);
  });

  it('retries a temporarily unavailable source and then matches', async () => {
    const uploaded = await as(app, steelco).upload('/api/invoices/submissions', invoicePdf({ documentNumber: `TIMEOUT-${Date.now()}` }));
    await ctx.drain();
    const id = uploaded.body.submissionId;
    const view = await as(app, steelco).get(`/api/submissions/${id}`);
    await as(app, steelco).post(`/api/submissions/${id}/submit`, { expectedRevision: Number(view.body.revision) });
    await ctx.drain();
    const after = await as(app, steelco).get(`/api/submissions/${id}`);
    expect(after.body.status).toBe('MATCHED');
    expect(after.body.verification.map((v: { status: string }) => v.status)).toEqual(['UNAVAILABLE', 'UNAVAILABLE', 'MATCH']);
  });

  it('enforces single-use, owned, verified challenges', async () => {
    const api = as(app, steelco);
    const uploaded = await api.upload('/api/invoices/submissions', invoicePdf());
    await ctx.drain();
    const id = uploaded.body.submissionId;
    const view = await api.get(`/api/submissions/${id}`);
    await api.post(`/api/submissions/${id}/submit`, { expectedRevision: Number(view.body.revision) });
    await ctx.drain();
    const challenge = await api.post(`/api/submissions/${id}/challenges`);
    const forged = await api.post(`/api/submissions/${id}/attest`, { challengeId: challenge.body.challengeId, signatureBase64: Buffer.alloc(64, 1).toString('base64') });
    expect(forged.status).toBe(422);
    expect(forged.body.error.code).toBe('INVALID_SIGNATURE');
    const both = await api.post(`/api/submissions/${id}/attest`, { challengeId: challenge.body.challengeId, useDemoWallet: true, signatureBase64: 'AAAA' });
    expect(both.status).toBe(422);
    const ok = await api.post(`/api/submissions/${id}/attest`, { challengeId: challenge.body.challengeId, useDemoWallet: true });
    expect(ok.status).toBe(202);
    const again = await api.post(`/api/submissions/${id}/attest`, { challengeId: challenge.body.challengeId, useDemoWallet: true });
    expect(again.status).toBe(409);
    await ctx.drain();
    expect((await api.get(`/api/submissions/${id}`)).body.status).toBe('REGISTERED');
  });

  it('hides submissions from other organizations', async () => {
    const uploaded = await as(app, steelco).upload('/api/invoices/submissions', invoicePdf());
    const other = await as(app, tata).get(`/api/submissions/${uploaded.body.submissionId}`);
    expect(other.status).toBe(404);
  });

  it('rejects a second PDF of an already submitted invoice by claim fingerprint', async () => {
    const invoice = demoInvoice();
    await registerInvoice(ctx, app, steelco, invoice);
    // Same invoice number and year, different bytes (different amount formatting).
    const second = await as(app, steelco).upload('/api/invoices/submissions', buildInvoicePdf({ ...invoice, amountRupees: '7250000' }));
    await ctx.drain();
    const view = await as(app, steelco).get(`/api/submissions/${second.body.submissionId}`);
    const submitted = await as(app, steelco).post(`/api/submissions/${second.body.submissionId}/submit`, { expectedRevision: Number(view.body.revision) });
    expect(submitted.status).toBe(409);
    expect(submitted.body.error.code).toBe('CLAIM_ALREADY_SUBMITTED');
  });

  it('records a ledger rejection when the supplier key was revoked', async () => {
    const api = as(app, steelco);
    const uploaded = await api.upload('/api/invoices/submissions', invoicePdf());
    await ctx.drain();
    const id = uploaded.body.submissionId;
    const view = await api.get(`/api/submissions/${id}`);
    await api.post(`/api/submissions/${id}/submit`, { expectedRevision: Number(view.body.revision) });
    await ctx.drain();
    const challenge = await api.post(`/api/submissions/${id}/challenges`);
    await ctx.emulator.submit({ identity: 'governance', ...governance.revokeSignerKey('KEY-STEELCO-1') });
    try {
      await api.post(`/api/submissions/${id}/attest`, { challengeId: challenge.body.challengeId, useDemoWallet: true });
      await ctx.drain();
      const after = await api.get(`/api/submissions/${id}`);
      expect(after.body.status).toBe('REGISTRATION_REJECTED');
      expect(after.body.reasonCode).toBe('ERR_UNTRUSTED_KEY');
    } finally {
      // Restore a clean ledger for later tests in this file.
      await ctx.emulator.reset();
      await ctx.container.governance.bootstrap(ctx.devKeys);
    }
  });

  it('recovers a registration whose ledger response was lost', async () => {
    const api = as(app, steelco);
    const uploaded = await api.upload('/api/invoices/submissions', invoicePdf());
    await ctx.drain();
    const id = uploaded.body.submissionId;
    const view = await api.get(`/api/submissions/${id}`);
    await api.post(`/api/submissions/${id}/submit`, { expectedRevision: Number(view.body.revision) });
    await ctx.drain();
    const challenge = await api.post(`/api/submissions/${id}/challenges`);
    await ctx.emulator.fault('DROP_RESPONSE_AFTER_COMMIT');
    await api.post(`/api/submissions/${id}/attest`, { challengeId: challenge.body.challengeId, useDemoWallet: true });
    await ctx.drain();
    const after = await api.get(`/api/submissions/${id}`);
    expect(after.body.status).toBe('REGISTERED');
    const attempts = await ctx.db.ledgerAttempt.findMany({ where: { operationId: after.body.operationId }, orderBy: { attemptNo: 'asc' } });
    expect(attempts.map((a) => a.outcome)).toEqual(['UNKNOWN']);
    expect(await ctx.db.asset.count({ where: { assetId: after.body.assetId } })).toBe(1);
  });
});
