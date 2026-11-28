import request from 'supertest';
import { randomUUID } from 'crypto';
import type { Express } from 'express';
import { createApp } from '../../app';
import { clearActorCache } from '../../lib/http/actor';
import type { TestContext } from './context';
import { buildInvoicePdf, type DemoInvoice } from '../../lib/pdf/simple-pdf';

export type Session = { token: string; email: string };

export function testApp(ctx: TestContext): Express {
  clearActorCache();
  return createApp(ctx.container) as unknown as Express;
}

export async function login(app: Express, email: string): Promise<Session> {
  const response = await request(app).post('/api/auth/login').send({ email, password: 'Password123' });
  if (response.status !== 200) throw new Error(`login ${email} failed: ${response.status} ${JSON.stringify(response.body)}`);
  return { token: response.body.token, email };
}

/** Request builder with auth and a fresh Idempotency-Key (override with key). */
export function as(app: Express, session: Session) {
  const auth = (r: request.Test, key?: string) => r.set('Authorization', `Bearer ${session.token}`).set('Idempotency-Key', key ?? randomUUID());
  return {
    get: (url: string) => request(app).get(url).set('Authorization', `Bearer ${session.token}`),
    post: (url: string, body?: object, key?: string) => auth(request(app).post(url), key).send(body ?? {}),
    patch: (url: string, body?: object, key?: string) => auth(request(app).patch(url), key).send(body ?? {}),
    upload: (url: string, file: Buffer, name = 'invoice.pdf', key?: string, fields?: object) => {
      const r = auth(request(app).post(url), key).attach('file', file, { filename: name, contentType: 'application/pdf' });
      return fields ? r.field('fields', JSON.stringify(fields)) : r;
    },
  };
}

let counter = 0;
/** A unique, valid demo invoice (unique number so claim fingerprints never collide across tests). */
export function demoInvoice(overrides: Partial<DemoInvoice> = {}): DemoInvoice {
  counter += 1;
  return {
    documentNumber: `SC/2026/${String(1000 + counter)}-${randomUUID().slice(0, 6).toUpperCase()}`,
    supplierName: 'SteelCo Pvt Ltd',
    buyerName: 'Tata Motors',
    issueDate: '2026-11-01',
    dueDate: '2027-01-30',
    amountRupees: '72,50,000.00',
    ...overrides,
  };
}

export const invoicePdf = (overrides: Partial<DemoInvoice> = {}) => buildInvoicePdf(demoInvoice(overrides));

const APPROVAL_PATH: Record<string, string> = {
  PAYER_DECISION: 'attestations',
  CUSTODIAN_DECISION: 'attestations',
  RECORD_VALUATION: 'valuations',
  VALUATION_DECISION: 'valuation-decisions',
  OPEN_OFFERING: 'offerings',
  CREATE_RESALE: 'resale-listings',
};

/** Challenge + demo-wallet approval for an asset action; drains the outbox. Returns both responses. */
export async function signAction(ctx: TestContext, app: Express, session: Session, assetId: string, action: string, terms: object = {}) {
  const api = as(app, session);
  const challenge = await api.post(`/api/assets/${assetId}/challenges`, { action, terms });
  if (challenge.status !== 201) return { challenge, approval: null };
  const path = action === 'CLOSE_OFFERING' ? `/api/offerings/${(terms as { offeringId: string }).offeringId}/close` : `/api/assets/${assetId}/${APPROVAL_PATH[action]}`;
  const approval = await api.post(path, { challengeId: challenge.body.challengeId, useDemoWallet: true });
  await ctx.drain();
  return { challenge, approval };
}

export async function ledgerAsset(ctx: TestContext, assetId: string) {
  return (await ctx.emulator.state(`ASSET~${assetId}`))[`ASSET~${assetId}`] as Record<string, string>;
}

export const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z');

/** Registers an invoice and drives it through payer, custodian, valuation and acceptance. */
export async function acceptedInvoice(ctx: TestContext, app: Express, s: Record<'steelco' | 'tata' | 'citiops' | 'citival', Session>, valuationMinor = '700000000') {
  const registered = await registerInvoice(ctx, app, s.steelco);
  const id = registered.assetId;
  await signAction(ctx, app, s.tata, id, 'PAYER_DECISION', { decision: 'ACKNOWLEDGED' });
  await signAction(ctx, app, s.citiops, id, 'CUSTODIAN_DECISION', { decision: 'PASSED' });
  await signAction(ctx, app, s.citival, id, 'RECORD_VALUATION', { amountMinor: valuationMinor });
  await signAction(ctx, app, s.steelco, id, 'VALUATION_DECISION', { decision: 'ACCEPTED' });
  return id;
}

/** Upload → extract → submit → verify → sign → register. Returns the submission view. */
export async function registerInvoice(ctx: TestContext, app: Express, steelco: Session, overrides: Partial<DemoInvoice> = {}) {
  const api = as(app, steelco);
  const uploaded = await api.upload('/api/invoices/submissions', invoicePdf(overrides));
  if (uploaded.status !== 202) throw new Error(`upload failed ${uploaded.status} ${JSON.stringify(uploaded.body)}`);
  const id = uploaded.body.submissionId as string;
  await ctx.drain();
  const review = await api.get(`/api/submissions/${id}`);
  const submitted = await api.post(`/api/submissions/${id}/submit`, { expectedRevision: Number(review.body.revision) });
  if (submitted.status !== 202) throw new Error(`submit failed ${submitted.status} ${JSON.stringify(submitted.body)}`);
  await ctx.drain();
  const challenge = await api.post(`/api/submissions/${id}/challenges`);
  if (challenge.status !== 201) throw new Error(`challenge failed ${challenge.status} ${JSON.stringify(challenge.body)}`);
  const attested = await api.post(`/api/submissions/${id}/attest`, { challengeId: challenge.body.challengeId, useDemoWallet: true });
  if (attested.status !== 202) throw new Error(`attest failed ${attested.status} ${JSON.stringify(attested.body)}`);
  await ctx.drain();
  return (await api.get(`/api/submissions/${id}`)).body as { submissionId: string; assetId: string; status: string; operationId: string };
}
