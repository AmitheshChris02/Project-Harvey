// LedgerPort backed by tools/ledger-emulator (development and integration tests).
import { LedgerUnavailable } from '../../lib/ledger/errors';
import type { EvaluateOutcome, IdentityName, LedgerCall, LedgerPort, SubmitOutcome } from '../../ports/ledger.port';

type EmulatorResult = {
  txId?: string;
  outcome: string;
  code?: string;
  message?: string;
  payloadBase64?: string;
};

export class EmulatorLedgerAdapter implements LedgerPort {
  private cachedCallers: Record<IdentityName, string> | null = null;

  constructor(
    private readonly baseUrl: string,
    public readonly channelId: string,
    private readonly timeoutMs = 15000,
  ) {}

  private body(call: LedgerCall) {
    const transient: Record<string, string> = {};
    for (const [name, value] of Object.entries(call.transient ?? {})) transient[name] = value.toString('base64');
    return JSON.stringify({ identity: call.identity, contract: call.contract, function: call.fn, args: call.args, transient });
  }

  private async post(path: string, body: string): Promise<EmulatorResult> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) throw new Error(`emulator ${path} returned ${response.status}: ${await response.text()}`);
    return (await response.json()) as EmulatorResult;
  }

  async evaluate(call: LedgerCall): Promise<EvaluateOutcome> {
    let result: EmulatorResult;
    try {
      result = await this.post('/evaluate', this.body(call));
    } catch (error) {
      throw new LedgerUnavailable(`Ledger evaluate failed: ${(error as Error).message}`);
    }
    if (result.outcome === 'EVALUATED') return { ok: true, payload: Buffer.from(result.payloadBase64 ?? '', 'base64') };
    return { ok: false, code: result.code ?? 'ERR_CHAINCODE_INPUT', message: result.message ?? '' };
  }

  async submit(call: LedgerCall): Promise<SubmitOutcome> {
    let result: EmulatorResult;
    try {
      result = await this.post('/submit', this.body(call));
    } catch (error) {
      // Transport failure: the transaction may or may not have reached the ledger.
      return { outcome: 'UNKNOWN', message: (error as Error).message };
    }
    switch (result.outcome) {
      case 'VALID':
        return { outcome: 'VALID', txId: result.txId!, payload: Buffer.from(result.payloadBase64 ?? '', 'base64') };
      case 'ENDORSEMENT_REJECTED':
        return { outcome: 'ENDORSEMENT_REJECTED', txId: result.txId, code: result.code ?? 'ERR_CHAINCODE_INPUT', message: result.message ?? '' };
      case 'INVALID':
        return { outcome: 'INVALID', txId: result.txId!, code: result.code ?? 'INVALID', message: result.message ?? '' };
      default:
        return { outcome: 'UNKNOWN', txId: result.txId, message: result.message ?? 'unknown outcome' };
    }
  }

  async callerIds(): Promise<Record<IdentityName, string>> {
    if (this.cachedCallers) return this.cachedCallers;
    try {
      const response = await fetch(`${this.baseUrl}/identities`, { signal: AbortSignal.timeout(this.timeoutMs) });
      const body = (await response.json()) as { callers: Record<IdentityName, string> };
      this.cachedCallers = body.callers;
      return body.callers;
    } catch (error) {
      throw new LedgerUnavailable(`Ledger identities unavailable: ${(error as Error).message}`);
    }
  }

  async close(): Promise<void> {}

  // ---- emulator-only controls used by tests and the dev clock endpoint ----
  async setClock(now: Date | null): Promise<void> {
    await fetch(`${this.baseUrl}/admin/clock`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(now ? { now: now.toISOString().replace(/\.\d{3}Z$/, 'Z') } : { reset: true }),
    });
  }

  async reset(): Promise<void> {
    await fetch(`${this.baseUrl}/admin/reset`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  }

  async fault(mode: 'DROP_RESPONSE_AFTER_COMMIT' | 'REJECT_BEFORE_COMMIT_TRANSPORT' | 'MVCC_ONCE', count = 1): Promise<void> {
    await fetch(`${this.baseUrl}/admin/fault`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode, count }),
    });
  }

  async state(prefix = ''): Promise<Record<string, unknown>> {
    const response = await fetch(`${this.baseUrl}/admin/state?prefix=${encodeURIComponent(prefix)}`);
    return (await response.json()) as Record<string, unknown>;
  }

  async putState(objectType: string, attributes: string[], value: unknown): Promise<void> {
    await fetch(`${this.baseUrl}/admin/state`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ objectType, attributes, value }),
    });
  }
}
