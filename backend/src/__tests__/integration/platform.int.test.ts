// I9 platform (SSE, operations, discrepancies, governance) and I10 legacy compatibility (plan section 14.2).
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import request from 'supertest';
import type { Express } from 'express';
import { createTestContext, type TestContext } from '../helpers/context';
import { as, login, registerInvoice, invoicePdf, testApp, type Session } from '../helpers/actors';

let ctx: TestContext;
let app: Express;
let server: Server;
let base: string;
let s: Record<'steelco' | 'tata' | 'hdfc' | 'citiops' | 'admin', Session>;

beforeAll(async () => {
  ctx = await createTestContext({ SSE_POLL_MS: '50', ALLOW_OPEN_ROLE_SIGNUP: 'false' });
  app = testApp(ctx);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  // The legacy seed is not loaded in tests; create the admin account it would provide.
  const role = await ctx.db.role.upsert({ where: { name: 'NETWORK_ADMIN' }, update: {}, create: { name: 'NETWORK_ADMIN' } });
  const org = await ctx.db.organization.upsert({ where: { name: 'NPCI' }, update: {}, create: { name: 'NPCI', mspId: 'MarketParticipantMSP' } });
  const citiops = await ctx.db.user.findUniqueOrThrow({ where: { email: 'citiops@tasr.demo' } });
  await ctx.db.user.create({ data: { email: 'admin@tasr.demo', name: 'NPCI Admin', passwordHash: citiops.passwordHash, organizationId: org.id, roleAssignments: { create: { roleId: role.id } } } });
  s = {
    steelco: await login(app, 'steelco@tasr.demo'),
    tata: await login(app, 'tata@tasr.demo'),
    hdfc: await login(app, 'hdfc@tasr.demo'),
    citiops: await login(app, 'citiops@tasr.demo'),
    admin: await login(app, 'admin@tasr.demo'),
  };
});
afterAll(async () => {
  server.close();
  await ctx.close();
});

/** Collects SSE events until `count` arrive or the timeout passes. */
async function sse(session: Session, count: number, lastEventId?: string, timeoutMs = 4000) {
  const controller = new AbortController();
  const headers: Record<string, string> = { Authorization: `Bearer ${session.token}` };
  if (lastEventId) headers['Last-Event-ID'] = lastEventId;
  const response = await fetch(`${base}/api/workflow-events`, { headers, signal: controller.signal });
  const reader = response.body!.getReader();
  const events: Array<{ id: string; data: { subjectId: string; status: string } }> = [];
  let buffer = '';
  const deadline = setTimeout(() => controller.abort(), timeoutMs);
  try {
    while (events.length < count) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += Buffer.from(value).toString('utf8');
      let index;
      while ((index = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        const id = /^id: (.+)$/m.exec(block)?.[1];
        const data = /^data: (.+)$/m.exec(block)?.[1];
        if (id && data) events.push({ id, data: JSON.parse(data) });
      }
    }
  } catch {
    // aborted at the deadline
  } finally {
    clearTimeout(deadline);
    controller.abort();
  }
  return events;
}

describe('I9 platform', () => {
  it('streams committed workflow events to the right organizations and resumes from Last-Event-ID', async () => {
    const before = await ctx.db.workflowEvent.aggregate({ _max: { id: true } });
    const cursor = String(before._max.id ?? 0);
    const registered = await registerInvoice(ctx, app, s.steelco);
    const tataEvents = await sse(s.tata, 2, cursor);
    expect(tataEvents.some((e) => e.data.subjectId === registered.assetId && e.data.status === 'AWAITING_PAYER_ACKNOWLEDGEMENT')).toBe(true);
    const hdfcEvents = await sse(s.hdfc, 1, cursor, 800);
    expect(hdfcEvents.filter((e) => e.data.subjectId === registered.assetId)).toHaveLength(0);
    const resumed = await sse(s.tata, 1, tataEvents[tataEvents.length - 1].id, 800);
    expect(resumed.every((e) => BigInt(e.id) > BigInt(tataEvents[tataEvents.length - 1].id))).toBe(true);
  });

  it('reports operation status and lets operators reconcile and resolve discrepancies', async () => {
    const api = as(app, s.steelco);
    const uploaded = await api.upload('/api/invoices/submissions', invoicePdf());
    await ctx.drain();
    const view = await api.get(`/api/submissions/${uploaded.body.submissionId}`);
    await api.post(`/api/submissions/${uploaded.body.submissionId}/submit`, { expectedRevision: Number(view.body.revision) });
    await ctx.drain();
    const challenge = await api.post(`/api/submissions/${uploaded.body.submissionId}/challenges`);
    await ctx.emulator.fault('REJECT_BEFORE_COMMIT_TRANSPORT', 3);
    const attested = await api.post(`/api/submissions/${uploaded.body.submissionId}/attest`, { challengeId: challenge.body.challengeId, useDemoWallet: true });
    await ctx.drain();
    const pending = await api.get(`/api/operations/${attested.body.operationId}`);
    expect(pending.body.status).toBe('PENDING');
    expect(pending.body.ledgerStatus).toBe('UNKNOWN');
    expect((await as(app, s.hdfc).get(`/api/operations/${attested.body.operationId}`)).status).toBe(404);
    const unknown = await as(app, s.citiops).get('/api/operations/ledger-operations?status=UNKNOWN');
    expect(unknown.body.items.map((i: { id: string }) => i.id)).toContain(attested.body.operationId);
    const discrepancies = await as(app, s.citiops).get('/api/operations/discrepancies');
    const open = discrepancies.body.items.find((d: { kind: string }) => d.kind === 'LEDGER_OUTCOME_UNKNOWN');
    expect(open).toBeDefined();
    expect((await as(app, s.citiops).post(`/api/operations/ledger-operations/${attested.body.operationId}/reconcile`)).status).toBe(202);
    await ctx.drain();
    expect((await api.get(`/api/operations/${attested.body.operationId}`)).body.status).toBe('COMMITTED');
    const resolved = await as(app, s.citiops).post(`/api/operations/discrepancies/${open.id}/resolve`, { resolution: 'Ledger reachable again; replay committed' });
    expect(resolved.body.status).toBe('RESOLVED');
    // The legacy operations workspace routes still answer under /api/operations/*.
    expect((await as(app, s.citiops).get('/api/operations/verification')).status).not.toBe(404);
  });

  it('exposes ledger trust status, links claim aliases and revokes keys through governance', async () => {
    const status = await as(app, s.admin).get('/api/governance/ledger/status');
    expect(status.status).toBe(200);
    expect(status.body.keys.every((k: { enrolledOnLedger: boolean }) => k.enrolledOnLedger)).toBe(true);
    expect((await as(app, s.steelco).get('/api/governance/ledger/status')).status).toBe(403);
    const alias = await as(app, s.admin).post('/api/governance/ledger/claim-aliases', { alias: { namespace: 'GST_IRN', reference: 'ALIAS-1' }, canonical: { namespace: 'GST_IRN', reference: 'CANON-1' } });
    expect(alias.status).toBe(202);
    await ctx.drain();
    expect((await as(app, s.admin).get(`/api/operations/${alias.body.operationId}`)).body.status).toBe('COMMITTED');
    expect((await as(app, s.steelco).get(`/api/operations/${alias.body.operationId}`)).status).toBe(404);
    expect((await ctx.db.ledgerOperation.findUniqueOrThrow({ where: { id: alias.body.operationId } })).status).toBe('COMMITTED');
    const revoke = await as(app, s.admin).post('/api/governance/ledger/keys/KEY-HDFC-1/revoke');
    expect(revoke.status).toBe(202);
    await ctx.drain();
    expect((await ctx.db.signingIdentity.findUniqueOrThrow({ where: { keyId: 'KEY-HDFC-1' } })).status).toBe('REVOKED');
    expect(((await ctx.emulator.state('SIGNERKEY~KEY-HDFC-1'))['SIGNERKEY~KEY-HDFC-1'] as { revoked: boolean }).revoked).toBe(true);
  });

  it('signs only the caller\'s own challenges with the demo wallet', async () => {
    const uploaded = await as(app, s.steelco).upload('/api/invoices/submissions', invoicePdf());
    await ctx.drain();
    const view = await as(app, s.steelco).get(`/api/submissions/${uploaded.body.submissionId}`);
    await as(app, s.steelco).post(`/api/submissions/${uploaded.body.submissionId}/submit`, { expectedRevision: Number(view.body.revision) });
    await ctx.drain();
    const challenge = await as(app, s.steelco).post(`/api/submissions/${uploaded.body.submissionId}/challenges`);
    const signed = await request(app).post('/api/wallet/sign').set('Authorization', `Bearer ${s.steelco.token}`).send({ challengeId: challenge.body.challengeId });
    expect(signed.body.keyId).toBe('KEY-STEELCO-1');
    const stolen = await request(app).post('/api/wallet/sign').set('Authorization', `Bearer ${s.tata.token}`).send({ challengeId: challenge.body.challengeId });
    expect(stolen.status).toBe(404);
    const attested = await as(app, s.steelco).post(`/api/submissions/${uploaded.body.submissionId}/attest`, { challengeId: challenge.body.challengeId, signatureBase64: signed.body.signatureBase64 });
    expect(attested.status).toBe(202);
  });

  it('serves the rail endpoints in Swagger', async () => {
    const docs = await request(app).get('/api-docs/swagger-ui-init.js');
    expect(docs.text).toContain('/api/invoices/submissions');
  });
});

describe('I10 legacy compatibility', () => {
  it('blocks legacy writes on ledger-registered assets', async () => {
    const registered = await registerInvoice(ctx, app, s.steelco);
    const legacy = await request(app).post(`/api/invoices/${registered.assetId}/acknowledge`).set('Authorization', `Bearer ${s.tata.token}`).set('Idempotency-Key', 'legacy-ack-0001').send({});
    expect(legacy.status).toBe(409);
    expect(legacy.body.error.code).toBe('LEGACY_ROUTE_DISABLED_FOR_LEDGER_ASSET');
  });

  it('only lets self-signup create investor accounts', async () => {
    const privileged = await request(app).post('/api/auth/register').send({ name: 'X', email: 'x@example.test', password: 'Password123', role: 'CITI_OPERATIONS', organizationName: 'X Org' });
    expect(privileged.status).toBe(403);
    const investor = await request(app).post('/api/auth/register').send({ name: 'Y', email: 'y@example.test', password: 'Password123', role: 'PUBLIC_INVESTOR', organizationName: 'Y Org' });
    expect(investor.status).toBe(201);
  });
});
