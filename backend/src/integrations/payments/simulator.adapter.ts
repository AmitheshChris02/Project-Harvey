// Payment simulator standing in for the bank. Balances live in SimulatorAccount/SimulatorEntry,
// each operation runs once per PaymentOperation idempotency key, and receipts are signed in the
// formats verified by engine/payment.go (harvey.payment-receipt.v1) and contract/collection.go
// (harvey.servicing-receipt.v1). Provider receipts are private: only their hashes reach the ledger.
import { Prisma } from '@prisma/client';
import prisma from '../../config/prisma';
import { encodeGoBytes } from '../../lib/canonical/go-json';
import { EnvelopeSpec, PaymentReceiptSpec, ServicingReceiptSpec } from '../../lib/canonical/specs';
import { sha256Hex } from '../../lib/crypto/digest';
import type { OperationStatus, PaymentPort, ProviderResult, SettlementTerms, SignedReceipt } from '../../ports/payment.port';
import { loadDemoSigner } from '../signing/demo-pem.adapter';

export const PAYMENT_RECEIPT_DOMAIN = 'harvey.payment-receipt.v1';
export const SERVICING_RECEIPT_DOMAIN = 'harvey.servicing-receipt.v1';
type Tx = Prisma.TransactionClient;
type Kind = 'HOLD' | 'RELEASE' | 'CANCEL';

const rfc3339 = (date: Date) => date.toISOString().replace(/\.\d{3}Z$/, 'Z');

export class PaymentSimulatorAdapter implements PaymentPort {
  /** Test hook: holders whose next payout the simulated bank fails. */
  readonly failNextPayoutFor = new Set<string>();
  /** Clock for receipt timestamps; tests align it with the ledger clock. */
  now: () => Date = () => new Date();

  constructor(
    readonly providerId = process.env.PAYMENT_PROVIDER_ID ?? 'paysim',
    private readonly providerKeyId = process.env.PAYMENT_PROVIDER_KEY_ID ?? 'paysim-provider',
    private readonly agentKeys: Record<string, string> = { citi: process.env.CITI_AGENT_KEY_ID ?? 'citi-agent' },
    private readonly channelId = process.env.DRUNIX_CHANNEL ?? 'harvey',
  ) {}

  private async sign(domain: string, keyId: string, payload: Buffer) {
    const signer = await loadDemoSigner(keyId);
    const signatureBase64 = signer.sign(domain, payload);
    return { signatureBase64, envelope: encodeGoBytes(EnvelopeSpec, { payloadBase64: payload.toString('base64'), signatureBase64 }) };
  }

  private async storeReceipt(tx: Tx, input: { providerId: string; reference: string; purpose: string; operationId?: string;
    keyId: string; payload: Buffer; domain: string; postedAt: Date }): Promise<SignedReceipt> {
    const { signatureBase64, envelope } = await this.sign(input.domain, input.keyId, input.payload);
    await tx.paymentReceipt.create({ data: {
      providerId: input.providerId, reference: input.reference, purpose: input.purpose, operationId: input.operationId,
      keyId: input.keyId, payload: input.payload, payloadHash: sha256Hex(input.payload),
      signature: Buffer.from(signatureBase64, 'base64'), postedAt: input.postedAt,
    } });
    return { reference: input.reference, purpose: input.purpose, envelope, payload: JSON.parse(input.payload.toString('utf8')) };
  }

  static envelopeOf(row: { payload: Uint8Array; signature: Uint8Array; reference: string; purpose: string }): SignedReceipt {
    const payload = Buffer.from(row.payload);
    return {
      reference: row.reference, purpose: row.purpose, payload: JSON.parse(payload.toString('utf8')),
      envelope: encodeGoBytes(EnvelopeSpec, { payloadBase64: payload.toString('base64'), signatureBase64: Buffer.from(row.signature).toString('base64') }),
    };
  }

  private async account(tx: Tx, participantId: string, currency: string) {
    return tx.simulatorAccount.upsert({
      where: { participantId_currency: { participantId, currency } }, update: {},
      create: { id: `${participantId}:${currency}`, participantId, currency },
    });
  }

  private async post(tx: Tx, participantId: string, currency: string, operationKey: string, balance: bigint, held: bigint) {
    const account = await this.account(tx, participantId, currency);
    await tx.simulatorEntry.create({ data: { accountId: account.id, operationKey, balanceDeltaMinor: balance, heldDeltaMinor: held } });
    await tx.simulatorAccount.update({ where: { id: account.id }, data: {
      balanceMinor: { increment: balance }, heldMinor: { increment: held },
    } });
  }

  /** Runs fn once per (provider, key). A repeat or a lost race returns the stored outcome. */
  private async once(key: string, kind: string, terms: { amountMinor: bigint; currency: string; settlementId?: string; payoutItemId?: string },
    fn: (tx: Tx, operationId: string) => Promise<{ status: string; holdRef?: string; code?: string; receipt?: SignedReceipt }>) {
    const replay = async () => {
      const op = await prisma.paymentOperation.findUnique({
        where: { providerId_idempotencyKey: { providerId: this.providerId, idempotencyKey: key } }, include: { receipts: true },
      });
      if (!op || op.status === 'PENDING') return null;
      return { status: op.status, holdRef: op.holdRef ?? undefined, code: op.lastErrorCode ?? undefined,
        receipt: op.receipts[0] ? PaymentSimulatorAdapter.envelopeOf(op.receipts[0]) : undefined };
    };
    const prior = await replay();
    if (prior) return prior;
    try {
      return await prisma.$transaction(async (tx) => {
        const op = await tx.paymentOperation.create({ data: {
          providerId: this.providerId, kind, idempotencyKey: key, amountMinor: terms.amountMinor, currency: terms.currency,
          settlementId: terms.settlementId, payoutItemId: terms.payoutItemId,
        } });
        const result = await fn(tx, op.id);
        await tx.paymentOperation.update({ where: { id: op.id }, data: {
          status: result.status, holdRef: result.holdRef, lastErrorCode: result.code, providerRef: result.receipt?.reference,
        } });
        return result;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      const stored = await replay();
      if (stored) return stored;
      throw error;
    }
  }

  private async settlementReceipt(tx: Tx, operationId: string, purpose: string, terms: SettlementTerms, holdRef: string, transferTxId: string) {
    const reference = `simop-${sha256Hex(`${purpose}:${terms.settlementId}`).slice(0, 32)}`;
    const payload = encodeGoBytes(PaymentReceiptSpec, {
      channelId: this.channelId, purpose, providerId: this.providerId, keyId: this.providerKeyId, settlementId: terms.settlementId,
      consentDigest: terms.consentDigest, buyerId: terms.buyerId, sellerId: terms.sellerId, totalMinor: terms.totalMinor,
      currency: terms.currency, holdRef, operationRef: reference, transferTxId,
    });
    return this.storeReceipt(tx, { providerId: this.providerId, reference, purpose, operationId, keyId: this.providerKeyId,
      payload, domain: PAYMENT_RECEIPT_DOMAIN, postedAt: this.now() });
  }

  private result(r: { status: string; holdRef?: string; code?: string; receipt?: SignedReceipt }): ProviderResult {
    if (r.status === 'SUCCEEDED' && r.receipt) return { status: 'SUCCEEDED', holdRef: r.holdRef ?? '', receipt: r.receipt };
    return { status: r.code === 'NOT_FOUND' ? 'NOT_FOUND' : 'DECLINED', code: r.code ?? 'DECLINED' };
  }

  async placeHold(terms: SettlementTerms): Promise<ProviderResult> {
    const amount = BigInt(terms.totalMinor);
    return this.result(await this.once(`HOLD:${terms.settlementId}`, 'HOLD', { amountMinor: amount, currency: terms.currency, settlementId: terms.settlementId },
      async (tx, operationId) => {
        const buyer = await this.account(tx, terms.buyerId, terms.currency);
        if (buyer.balanceMinor - buyer.heldMinor < amount) return { status: 'FAILED', code: 'INSUFFICIENT_FUNDS' };
        const holdRef = `hold-${terms.settlementId}`;
        await this.post(tx, terms.buyerId, terms.currency, `HOLD:${terms.settlementId}`, 0n, amount);
        return { status: 'SUCCEEDED', holdRef, receipt: await this.settlementReceipt(tx, operationId, 'FUNDS_HELD', terms, holdRef, '') };
      }));
  }

  async getStatus(kind: Kind, settlementId: string): Promise<OperationStatus> {
    const op = await prisma.paymentOperation.findUnique({
      where: { providerId_idempotencyKey: { providerId: this.providerId, idempotencyKey: `${kind}:${settlementId}` } }, include: { receipts: true },
    });
    if (!op) return { status: 'NOT_FOUND' };
    return { status: op.status as OperationStatus['status'], holdRef: op.holdRef ?? undefined,
      receipt: op.receipts[0] ? PaymentSimulatorAdapter.envelopeOf(op.receipts[0]) : undefined };
  }

  async releaseToSeller(terms: SettlementTerms & { holdRef: string; transferTxId: string }): Promise<ProviderResult> {
    const amount = BigInt(terms.totalMinor);
    return this.result(await this.once(`RELEASE:${terms.settlementId}`, 'RELEASE', { amountMinor: amount, currency: terms.currency, settlementId: terms.settlementId },
      async (tx, operationId) => {
        const hold = await this.getHold(tx, terms.settlementId);
        if (hold !== 'HELD') return { status: 'FAILED', code: 'NOT_FOUND' };
        await this.post(tx, terms.buyerId, terms.currency, `RELEASE:${terms.settlementId}`, -amount, -amount);
        await this.post(tx, terms.sellerId, terms.currency, `RELEASE:${terms.settlementId}`, amount, 0n);
        return { status: 'SUCCEEDED', holdRef: terms.holdRef,
          receipt: await this.settlementReceipt(tx, operationId, 'FUNDS_RELEASED', terms, terms.holdRef, terms.transferTxId) };
      }));
  }

  async cancelHold(terms: SettlementTerms & { holdRef: string }): Promise<ProviderResult> {
    const amount = BigInt(terms.totalMinor);
    return this.result(await this.once(`CANCEL:${terms.settlementId}`, 'CANCEL', { amountMinor: amount, currency: terms.currency, settlementId: terms.settlementId },
      async (tx, operationId) => {
        const hold = await this.getHold(tx, terms.settlementId);
        if (hold === 'RELEASED') return { status: 'FAILED', code: 'ALREADY_RELEASED' };
        let holdRef = '';
        if (hold === 'HELD') {
          await this.post(tx, terms.buyerId, terms.currency, `CANCEL:${terms.settlementId}`, 0n, -amount);
          holdRef = `hold-${terms.settlementId}`;
        }
        return { status: 'SUCCEEDED', holdRef, receipt: await this.settlementReceipt(tx, operationId, 'SETTLEMENT_CANCELLED', terms, holdRef, '') };
      }));
  }

  private async getHold(tx: Tx, settlementId: string): Promise<'NONE' | 'HELD' | 'RELEASED' | 'CANCELLED'> {
    const ops = await tx.paymentOperation.findMany({ where: { providerId: this.providerId, settlementId, status: 'SUCCEEDED' } });
    if (ops.some((op) => op.kind === 'RELEASE')) return 'RELEASED';
    if (ops.some((op) => op.kind === 'CANCEL')) return 'CANCELLED';
    return ops.some((op) => op.kind === 'HOLD') ? 'HELD' : 'NONE';
  }

  // ---------------------------------------------------------------- Citi collection and payouts

  private agentKey(agentId: string) {
    const keyId = this.agentKeys[agentId];
    if (!keyId) throw new Error(`No paying-agent key is configured for ${agentId}`);
    return keyId;
  }

  private async servicingReceipt(tx: Tx, operationId: string | undefined, r: {
    assetId: string; paymentId: string; agentId: string; reference: string; purpose: string; account: string; partyId: string;
    amountMinor: string; currency: string; batchDigest: string;
  }) {
    const keyId = this.agentKey(r.agentId);
    const posted = this.now();
    const payload = encodeGoBytes(ServicingReceiptSpec, { postedAt: rfc3339(posted), ...r, channelId: this.channelId, keyId });
    return this.storeReceipt(tx, { providerId: r.agentId, reference: r.reference, purpose: r.purpose, operationId, keyId,
      payload, domain: SERVICING_RECEIPT_DOMAIN, postedAt: posted });
  }

  /** Simulator only: the payer's bank transfer arriving in Citi's collection account. */
  async receivePayerFunds(input: { agentId: string; reference: string; account: string; payerId: string; assetId: string;
    paymentId: string; amountMinor: string; currency: string }): Promise<SignedReceipt> {
    const existing = await prisma.paymentReceipt.findUnique({ where: { providerId_reference: { providerId: input.agentId, reference: input.reference } } });
    if (existing) return PaymentSimulatorAdapter.envelopeOf(existing);
    return prisma.$transaction(async (tx) => {
      const amount = BigInt(input.amountMinor);
      await this.post(tx, input.payerId, input.currency, `COLLECT:${input.reference}`, -amount, 0n);
      await this.post(tx, input.account, input.currency, `COLLECT:${input.reference}`, amount, 0n);
      return this.servicingReceipt(tx, undefined, {
        assetId: input.assetId, paymentId: input.paymentId, agentId: input.agentId, reference: input.reference, purpose: 'COLLECTION',
        account: input.account, partyId: input.payerId, amountMinor: input.amountMinor, currency: input.currency, batchDigest: '',
      });
    });
  }

  async collectionReceipt(agentId: string, reference: string): Promise<SignedReceipt | null> {
    const row = await prisma.paymentReceipt.findUnique({ where: { providerId_reference: { providerId: agentId, reference } } });
    return row && row.purpose === 'COLLECTION' ? PaymentSimulatorAdapter.envelopeOf(row) : null;
  }

  async collectionReceipts(agentId: string, account: string, assetId: string, paymentId: string): Promise<SignedReceipt[]> {
    const rows = await prisma.paymentReceipt.findMany({ where: { providerId: agentId, purpose: 'COLLECTION' }, orderBy: { postedAt: 'asc' } });
    return rows.map(PaymentSimulatorAdapter.envelopeOf)
      .filter((r) => r.payload.account === account && r.payload.assetId === assetId && r.payload.paymentId === paymentId);
  }

  async payout(input: Parameters<PaymentPort['payout']>[0]): Promise<SignedReceipt> {
    const amount = BigInt(input.amountMinor);
    const result = await this.once(input.idempotencyKey, 'PAYOUT', { amountMinor: amount, currency: input.currency, payoutItemId: input.payoutItemId },
      async (tx, operationId) => {
        const pool = await this.account(tx, input.account, input.currency);
        const failed = this.failNextPayoutFor.delete(input.holderId) || pool.balanceMinor < amount;
        if (!failed) {
          await this.post(tx, input.account, input.currency, input.idempotencyKey, -amount, 0n);
          await this.post(tx, input.holderId, input.currency, input.idempotencyKey, amount, 0n);
        }
        const receipt = await this.servicingReceipt(tx, operationId, {
          assetId: input.assetId, paymentId: input.paymentId, agentId: input.agentId, reference: input.idempotencyKey,
          purpose: failed ? 'FAILED' : 'PAID', account: input.account, partyId: input.holderId, amountMinor: input.amountMinor,
          currency: input.currency, batchDigest: input.batchDigest,
        });
        return { status: failed ? 'FAILED' : 'SUCCEEDED', receipt };
      });
    if (!result.receipt) throw new Error('Payout receipt missing');
    return result.receipt;
  }
}

let adapter: PaymentSimulatorAdapter | undefined;
export const getPaymentAdapter = () => (adapter ??= new PaymentSimulatorAdapter());
