// Signing challenges (plan section 8): the server freezes the exact bytes to sign, the user's
// wallet (or the dev demo wallet) signs them, and the server verifies before acting.
import type { SigningChallenge } from '@prisma/client';
import { ROLE_KEY_PURPOSE } from '../config/ledger-catalog';
import { verifyDomain } from '../lib/crypto/ed25519';
import { toJson, type Db, type Tx } from '../lib/db';
import { AppError, conflict, forbidden, notFound, unprocessable } from '../lib/http/errors';
import type { Actor } from '../lib/http/actor';
import type { WalletPort } from '../ports/intake.ports';

export type ChallengeView = {
  challengeId: string;
  keyId: string;
  domain: string;
  payloadBase64: string;
  display: unknown;
  expiresAt: string;
};

export type Approval = { challengeId: string; signatureBase64?: string; useDemoWallet?: boolean };

export class ChallengeService {
  constructor(
    private readonly db: Db,
    private readonly wallet: WalletPort | null,
    private readonly ttlSeconds: number,
  ) {}

  /** The signing key this user signs with for the participant, chosen by role (ledger-catalog ROLE_KEY_PURPOSE). */
  async keyFor(actor: Actor, participantId: string, purposeOverride?: string): Promise<string> {
    const purpose = purposeOverride ?? ROLE_KEY_PURPOSE[actor.role];
    if (!purpose) throw forbidden('NO_SIGNING_ROLE', `Role ${actor.role} does not sign ledger actions`);
    const key = await this.db.signingIdentity.findFirst({
      where: { participantId, purpose, status: 'ACTIVE', ledgerCategory: 'SIGNERKEY' },
      orderBy: { createdAt: 'desc' },
    });
    if (!key) throw new AppError('NO_SIGNING_KEY', 409, `No active ${purpose} key for ${participantId}`);
    return key.keyId;
  }

  async create(
    tx: Tx | Db,
    input: {
      actor: Actor;
      participantId: string;
      keyId: string;
      domain: string;
      payload: Buffer;
      purpose: string;
      action?: string;
      subjectType: string;
      subjectId: string;
      context?: Record<string, unknown>;
      display?: unknown;
    },
  ): Promise<ChallengeView> {
    const expiresAt = new Date(Date.now() + this.ttlSeconds * 1000);
    const challenge = await tx.signingChallenge.create({
      data: {
        userId: input.actor.userId,
        organizationId: input.actor.organizationId,
        participantId: input.participantId,
        keyId: input.keyId,
        domain: input.domain,
        payload: input.payload,
        purpose: input.purpose,
        action: input.action,
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        context: toJson({ ...(input.context ?? {}), display: input.display ?? null }),
        expiresAt,
      },
    });
    return this.view(challenge);
  }

  view(challenge: SigningChallenge): ChallengeView {
    return {
      challengeId: challenge.id,
      keyId: challenge.keyId,
      domain: challenge.domain,
      payloadBase64: Buffer.from(challenge.payload).toString('base64'),
      display: ((challenge.context ?? {}) as { display?: unknown }).display ?? null,
      expiresAt: challenge.expiresAt.toISOString(),
    };
  }

  /**
   * Loads a challenge for approval and returns the verified signature. Does not consume it;
   * call consume() inside the transaction that acts on the approval.
   */
  async verify(
    actor: Actor,
    approval: Approval,
    expected: { subjectType: string; subjectId: string; purpose: string | string[] },
  ): Promise<{ challenge: SigningChallenge; signatureBase64: string }> {
    if (!approval?.challengeId) throw unprocessable('CHALLENGE_REQUIRED', 'challengeId is required');
    const challenge = await this.db.signingChallenge.findUnique({ where: { id: approval.challengeId } });
    const purposes = Array.isArray(expected.purpose) ? expected.purpose : [expected.purpose];
    if (!challenge || challenge.userId !== actor.userId || challenge.subjectType !== expected.subjectType || challenge.subjectId !== expected.subjectId || !purposes.includes(challenge.purpose)) {
      throw notFound('CHALLENGE_NOT_FOUND', 'Challenge not found for this action');
    }
    if (challenge.consumedAt) throw conflict('CHALLENGE_CONSUMED', 'Challenge was already used');
    if (challenge.expiresAt.getTime() <= Date.now()) throw unprocessable('CHALLENGE_EXPIRED', 'Challenge expired; request a new one');
    const hasSignature = typeof approval.signatureBase64 === 'string' && approval.signatureBase64.length > 0;
    if (hasSignature === Boolean(approval.useDemoWallet)) {
      throw unprocessable('APPROVAL_REQUIRED', 'Provide exactly one of signatureBase64 or useDemoWallet');
    }
    let signatureBase64 = approval.signatureBase64 ?? '';
    if (approval.useDemoWallet) {
      if (!this.wallet) throw forbidden('DEMO_WALLET_DISABLED', 'The demo wallet is disabled');
      if (!this.wallet.hasKey(challenge.keyId)) throw unprocessable('DEMO_WALLET_NO_KEY', `Demo wallet has no key ${challenge.keyId}`);
      signatureBase64 = await this.wallet.sign(challenge.keyId, challenge.domain, Buffer.from(challenge.payload));
    }
    const key = await this.db.signingIdentity.findUnique({ where: { keyId: challenge.keyId } });
    if (!key || key.status !== 'ACTIVE') throw unprocessable('KEY_NOT_ACTIVE', 'Signing key is not active');
    if (!verifyDomain(key.publicKeyBase64, challenge.domain, Buffer.from(challenge.payload), signatureBase64)) {
      throw unprocessable('INVALID_SIGNATURE', 'Signature does not verify against the challenge');
    }
    return { challenge, signatureBase64 };
  }

  /** Marks the challenge used; fails if another request consumed it first. */
  async consume(tx: Tx, challengeId: string, signatureBase64: string): Promise<void> {
    const result = await tx.signingChallenge.updateMany({
      where: { id: challengeId, consumedAt: null },
      data: { consumedAt: new Date(), signature: Buffer.from(signatureBase64, 'base64') },
    });
    if (result.count !== 1) throw conflict('CHALLENGE_CONSUMED', 'Challenge was already used');
  }

  /** Invalidates open challenges for a subject (for example after a draft edit). */
  async invalidate(tx: Tx, subjectType: string, subjectId: string): Promise<void> {
    await tx.signingChallenge.updateMany({
      where: { subjectType, subjectId, consumedAt: null },
      data: { expiresAt: new Date(0) },
    });
  }
}
