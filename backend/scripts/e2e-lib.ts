// HTTP-only client for the end-to-end scripts. Talks to a running API + worker + ledger emulator.
import { randomUUID } from 'crypto';

export const API = process.env.API_URL ?? 'http://localhost:3001';

export type Session = { token: string; email: string };

export function step(message: string) {
  console.log(`\n▶ ${message}`);
}

export function ok(message: string) {
  console.log(`  ✓ ${message}`);
}

export async function call(session: Session | null, method: string, path: string, body?: unknown, form?: FormData) {
  const headers: Record<string, string> = {};
  if (session) headers.Authorization = `Bearer ${session.token}`;
  if (method !== 'GET') headers['Idempotency-Key'] = randomUUID();
  if (body !== undefined && !form) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${API}${path}`, { method, headers, body: form ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  const text = await response.text();
  const parsed = text ? JSON.parse(text) : null;
  if (!response.ok) throw new Error(`${method} ${path} → ${response.status} ${text}`);
  return parsed;
}

export async function login(email: string): Promise<Session> {
  const result = await call(null, 'POST', '/api/auth/login', { email, password: 'Password123' });
  return { token: result.token, email };
}

/** Polls until predicate(value) holds; the worker completes steps asynchronously. */
export async function until<T>(label: string, read: () => Promise<T>, predicate: (value: T) => boolean, timeoutMs = 60_000): Promise<T> {
  const started = Date.now();
  let last: T | undefined;
  while (Date.now() - started < timeoutMs) {
    last = await read();
    if (predicate(last)) return last;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for ${label}; last value: ${JSON.stringify(last)}`);
}

/** Challenge + demo-wallet approval for an asset action, then wait for the operation to settle. */
export async function act(session: Session, assetId: string, action: string, terms: object, approvalPath: string) {
  const challenge = await call(session, 'POST', `/api/assets/${assetId}/challenges`, { action, terms });
  const accepted = await call(session, 'POST', approvalPath, { challengeId: challenge.challengeId, useDemoWallet: true });
  const op = await until(`${action} commit`, () => call(session, 'GET', `/api/operations/${accepted.operationId}`), (o) => o.status !== 'PENDING');
  if (op.status !== 'COMMITTED') throw new Error(`${action} was rejected: ${op.reasonCode}`);
  return op;
}

export async function buy(session: Session, offeringId: string, units: string) {
  const started = await call(session, 'POST', `/api/offerings/${offeringId}/purchases`, { units });
  await call(session, 'POST', `/api/purchases/${started.purchaseId}/confirm`, { challengeId: started.challenge.challengeId, useDemoWallet: true });
  return until('settlement', () => call(session, 'GET', `/api/settlements/${started.purchaseId}`).catch(() => ({ status: 'PENDING' })), (v) => ['COMPLETED', 'CANCELLED', 'NEEDS_INVESTIGATION'].includes(v.status));
}

export async function moveClock(ops: Session, date: string) {
  await call(ops, 'POST', '/api/operations/dev/clock', { now: `${date}T06:00:00Z` });
  await call(ops, 'POST', '/api/operations/servicing/tick', {});
}

export async function payment(ops: Session, assetId: string, paymentId: string) {
  const view = await call(ops, 'GET', `/api/assets/${assetId}/servicing`);
  return view.payments.find((p: { paymentId: string }) => p.paymentId === paymentId);
}

/** Collect, prepare (maker), approve (checker), and wait for the payment to close. */
export async function service(ops: Session, checker: Session, assetId: string, paymentId: string, amountMinor: string, reference: string) {
  await call(ops, 'POST', '/api/operations/collections', { assetId, paymentId, amountMinor, reference });
  await until(`${paymentId} funded`, () => payment(ops, assetId, paymentId), (p) => p.status === 'FUNDED');
  ok(`${paymentId} funded`);
  await call(ops, 'POST', `/api/operations/payouts/${assetId}/${paymentId}/prepare`);
  const prepared = await until('batch prepared', () => payment(ops, assetId, paymentId), (p) => Boolean(p.payout));
  await call(checker, 'POST', `/api/operations/payouts/${assetId}/${paymentId}/approve`, { digest: prepared.payout.digest });
  const closed = await until(`${paymentId} closed`, () => payment(ops, assetId, paymentId), (p) => p.status === 'CLOSED');
  ok(`${paymentId} paid to ${closed.payout.items.length} holders and closed`);
}
