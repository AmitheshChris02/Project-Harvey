// Payment simulator (stands in for a bank). Owns balances in the Sim* tables, applies each
// operation exactly once per idempotency key, and signs receipts in the formats verified by
// engine/payment.go (harvey.payment-receipt.v1) and contract/collection.go (harvey.servicing-receipt.v1).
import { Prisma } from '@prisma/client';
import { encodeGoBytes } from '../../lib/canonical/go-json';
import { EnvelopeSpec, PaymentReceiptSpec, ServicingReceiptSpec } from '../../lib/canonical/specs';
import { signDomain, type Ed25519KeyPair } from '../../lib/crypto/ed25519';
import { sha256Bytes } from '../../lib/crypto/digest';
import type { Db, Tx } from '../../lib/db';
import { rfc3339Seconds } from '../../lib/time';
import type { PaymentPort, PaymentResult, ServicingResult, SettlementTerms } from '../../ports/payment.port';
import type { PaymentPurpose, PaymentReceipt, ServicingReceipt } from '../drunix/types';

export const PAYMENT_RECEIPT_DOMAIN = 'harvey.payment-receipt.v1';
export const SERVICING_RECEIPT_DOMAIN = 'harvey.servicing-receipt.v1';

type Signer = { keyId: string; pair: Ed25519KeyPair };

export class PaymentSimulatorAdapter implements PaymentPort {
  constructor(
    private readonly db: Db,
    private readonly channelId: string,
    public readonly providerId: string,
    private readonly provider: Signer,
    private readonly agents: Record<string, Signer>,
  ) {}

  private envelope(domain: string, payload: Buffer, signer: Signer): Buffer {
    return encodeGoBytes(EnvelopeSpec, { payloadBase64: payload.toString('base64'), signatureBase64: signDomain(signer.pair, domain, payload) });
  }

  private settlementReceipt(purpose: PaymentPurpose, terms: SettlementTerms, holdRef: string, operationRef: string, transferTxId: string): Buffer {
    const receipt: PaymentReceipt = {
      channelId: this.channelId, purpose, providerId: this.providerId, keyId: this.provider.keyId, settlementId: terms.settlementId,
      consentDigest: terms.consentDigest, buyerId: terms.buyerId, sellerId: terms.sellerId, totalMinor: terms.totalMinor,
      currency: terms.currency, holdRef, operationRef, transferTxId,
    };
    return this.envelope(PAYMENT_RECEIPT_DOMAIN, encodeGoBytes(PaymentReceiptSpec, receipt), this.provider);
  }

  /** Runs fn once per idempotency key; a repeat returns the stored result. Serializable for balance safety. */
  private async once<T extends PaymentResult | ServicingResult>(key: string, kind: string, settlementId: string | null, fn: (tx: Tx, operationRef: string) => Promise<T>): Promise<T> {
    const existing = await this.db.simOperation.findUnique({ where: { idempotencyKey: key } });
    if (existing) return this.revive<T>(existing.resultJson, existing.receiptBytes);
    const operationRef = `simop-${sha256Bytes(key).toString('hex').slice(0, 32)}`;
    try {
      return await this.db.$transaction(async (tx) => {
        const result = await fn(tx, operationRef);
        const { envelope, ...rest } = result as T & { envelope?: Buffer };
        await tx.simOperation.create({
          data: { operationRef, kind, idempotencyKey: key, settlementId, resultJson: rest as Prisma.InputJsonValue, receiptBytes: envelope ?? null },
        });
        return result;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      // Lost a race with an identical request: return the winner's stored result.
      const stored = await this.db.simOperation.findUnique({ where: { idempotencyKey: key } });
      if (stored) return this.revive<T>(stored.resultJson, stored.receiptBytes);
      throw error;
    }
  }

  private revive<T>(json: Prisma.JsonValue, receipt: Uint8Array | null): T {
    return { ...(json as object), ...(receipt ? { envelope: Buffer.from(receipt) } : {}) } as T;
  }

  private async account(tx: Tx, participantId: string) {
    return tx.simAccount.upsert({ where: { participantId }, update: {}, create: { participantId, balanceMinor: 0n } });
  }

  async placeHold(terms: SettlementTerms): Promise<PaymentResult> {
    return this.once(`HOLD:${terms.settlementId}`, 'HOLD', terms.settlementId, async (tx, operationRef) => {
      const amount = BigInt(terms.totalMinor);
      const buyer = await this.account(tx, terms.buyerId);
      if (buyer.balanceMinor - buyer.heldMinor < amount) return { status: 'INSUFFICIENT_FUNDS' as const, operationRef };
      const holdRef = `hold-${terms.settlementId}`;
      await tx.simAccount.update({ where: { participantId: terms.buyerId }, data: { heldMinor: { increment: amount } } });
      await tx.simHold.create({
        data: { holdRef, settlementId: terms.settlementId, buyerParticipantId: terms.buyerId, sellerParticipantId: terms.sellerId, amountMinor: amount, currency: terms.currency, termsDigest: sha256Bytes(JSON.stringify(terms)), status: 'HELD' },
      });
      return { status: 'HELD' as const, holdRef, operationRef, envelope: this.settlementReceipt('FUNDS_HELD', terms, holdRef, operationRef, '') };
    });
  }

  async releaseToSeller(terms: SettlementTerms & { holdRef: string; transferTxId: string }): Promise<PaymentResult> {
    return this.once(`RELEASE:${terms.settlementId}`, 'RELEASE', terms.settlementId, async (tx, operationRef) => {
      const hold = await tx.simHold.findUnique({ where: { holdRef: terms.holdRef } });
      if (!hold || hold.status !== 'HELD' || hold.settlementId !== terms.settlementId) return { status: 'HOLD_NOT_FOUND' as const, operationRef };
      await tx.simAccount.update({ where: { participantId: hold.buyerParticipantId }, data: { heldMinor: { decrement: hold.amountMinor }, balanceMinor: { decrement: hold.amountMinor } } });
      await this.account(tx, hold.sellerParticipantId);
      await tx.simAccount.update({ where: { participantId: hold.sellerParticipantId }, data: { balanceMinor: { increment: hold.amountMinor } } });
      await tx.simHold.update({ where: { holdRef: hold.holdRef }, data: { status: 'RELEASED' } });
      // Postings are written after the operation row exists (see postAfter).
      this.pending.set(operationRef, [
        { participantId: hold.buyerParticipantId, deltaMinor: -hold.amountMinor, currency: hold.currency },
        { participantId: hold.sellerParticipantId, deltaMinor: hold.amountMinor, currency: hold.currency },
      ]);
      return { status: 'RELEASED' as const, holdRef: hold.holdRef, operationRef, envelope: this.settlementReceipt('FUNDS_RELEASED', terms, hold.holdRef, operationRef, terms.transferTxId) };
    }).then((result) => this.postAfter(result));
  }

  async cancelHold(terms: SettlementTerms & { holdRef: string | null }): Promise<PaymentResult> {
    return this.once(`CANCEL:${terms.settlementId}`, 'CANCEL', terms.settlementId, async (tx, operationRef) => {
      const hold = await tx.simHold.findUnique({ where: { settlementId: terms.settlementId } });
      let holdRef = '';
      if (hold && hold.status === 'HELD') {
        await tx.simAccount.update({ where: { participantId: hold.buyerParticipantId }, data: { heldMinor: { decrement: hold.amountMinor } } });
        await tx.simHold.update({ where: { holdRef: hold.holdRef }, data: { status: 'CANCELLED' } });
        holdRef = hold.holdRef;
      } else if (hold && hold.status === 'RELEASED') {
        return { status: 'HOLD_NOT_FOUND' as const, operationRef };
      }
      return { status: 'CANCELLED' as const, holdRef, operationRef, envelope: this.settlementReceipt('SETTLEMENT_CANCELLED', terms, holdRef, operationRef, '') };
    });
  }

  private servicingReceipt(receipt: Omit<ServicingReceipt, 'channelId' | 'keyId' | 'postedAt'>, signer: Signer): Buffer {
    const full: ServicingReceipt = { postedAt: rfc3339Seconds(new Date()), ...receipt, channelId: this.channelId, keyId: signer.keyId } as ServicingReceipt;
    // Field order is fixed by ServicingReceiptSpec regardless of object key order.
    return this.envelope(SERVICING_RECEIPT_DOMAIN, encodeGoBytes(ServicingReceiptSpec, full), signer);
  }

  private agent(agentId: string): Signer {
    const signer = this.agents[agentId];
    if (!signer) throw new Error(`No servicing key for agent ${agentId}`);
    return signer;
  }

  async collect(input: Parameters<PaymentPort['collect']>[0]): Promise<ServicingResult> {
    return this.once(`COLLECT:${input.agentId}:${input.reference}`, 'COLLECTION', null, async (tx, operationRef) => {
      const amount = BigInt(input.amountMinor);
      const payer = await this.account(tx, input.payerId);
      if (payer.balanceMinor - payer.heldMinor < amount) return { status: 'INSUFFICIENT_FUNDS' as const, operationRef };
      await tx.simAccount.update({ where: { participantId: input.payerId }, data: { balanceMinor: { decrement: amount } } });
      await this.account(tx, input.account);
      await tx.simAccount.update({ where: { participantId: input.account }, data: { balanceMinor: { increment: amount } } });
      this.pending.set(operationRef, [
        { participantId: input.payerId, deltaMinor: -amount, currency: input.currency },
        { participantId: input.account, deltaMinor: amount, currency: input.currency },
      ]);
      const envelope = this.servicingReceipt({
        assetId: input.assetId, paymentId: input.paymentId, agentId: input.agentId, reference: input.reference, purpose: 'COLLECTION',
        account: input.account, partyId: input.payerId, amountMinor: input.amountMinor, currency: input.currency, batchDigest: '',
      }, this.agent(input.agentId));
      return { status: 'POSTED' as const, operationRef, envelope };
    }).then((result) => this.postAfter(result));
  }

  async payout(input: Parameters<PaymentPort['payout']>[0]): Promise<ServicingResult> {
    return this.once(`PAYOUT:${input.agentId}:${input.reference}`, 'PAYOUT', null, async (tx, operationRef) => {
      const amount = BigInt(input.amountMinor);
      const pool = await this.account(tx, input.account);
      const failed = input.fail === true || pool.balanceMinor < amount;
      if (!failed) {
        await tx.simAccount.update({ where: { participantId: input.account }, data: { balanceMinor: { decrement: amount } } });
        await this.account(tx, input.holderId);
        await tx.simAccount.update({ where: { participantId: input.holderId }, data: { balanceMinor: { increment: amount } } });
        this.pending.set(operationRef, [
          { participantId: input.account, deltaMinor: -amount, currency: input.currency },
          { participantId: input.holderId, deltaMinor: amount, currency: input.currency },
        ]);
      }
      const envelope = this.servicingReceipt({
        assetId: input.assetId, paymentId: input.paymentId, agentId: input.agentId, reference: input.reference, purpose: failed ? 'FAILED' : 'PAID',
        account: input.account, partyId: input.holderId, amountMinor: input.amountMinor, currency: input.currency, batchDigest: input.batchDigest,
      }, this.agent(input.agentId));
      return { status: failed ? ('FAILED' as const) : ('PAID' as const), operationRef, envelope };
    }).then((result) => this.postAfter(result));
  }

  async balance(participantId: string) {
    const account = await this.db.simAccount.findUnique({ where: { participantId } });
    return { balanceMinor: account?.balanceMinor ?? 0n, heldMinor: account?.heldMinor ?? 0n };
  }

  // Postings reference the operation row, which is created after fn returns; write them afterwards.
  private readonly pending = new Map<string, Array<{ participantId: string; deltaMinor: bigint; currency: string }>>();

  private async postAfter<T extends { operationRef: string }>(result: T): Promise<T> {
    const postings = this.pending.get(result.operationRef);
    if (postings) {
      this.pending.delete(result.operationRef);
      await this.db.simPosting.createMany({ data: postings.map((p) => ({ ...p, operationRef: result.operationRef })) });
    }
    return result;
  }
}
