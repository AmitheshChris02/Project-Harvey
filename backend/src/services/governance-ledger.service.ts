// Ledger trust setup (plan section 3.6): bootstrap governance, admit participants, enroll keys,
// activate the payment provider and asset definitions. Every step tolerates "already done".
import { DEFINITIONS, KEYS, PARTICIPANTS, PAYMENT_PROVIDER_KEY_ID } from '../config/ledger-catalog';
import type { DevKeyFile } from '../config/dev-keys';
import { encodeGoBytes } from '../lib/canonical/go-json';
import { SigningKeySpec } from '../lib/canonical/specs';
import { signDomain } from '../lib/crypto/ed25519';
import type { Db } from '../lib/db';
import { governance } from '../integrations/drunix/calls';
import type { LedgerPort, LedgerCall } from '../ports/ledger.port';

export type BootstrapStep = { step: string; outcome: 'APPLIED' | 'ALREADY_DONE' };

export class BootstrapError extends Error {
  constructor(public readonly step: string, public readonly code: string, message: string) {
    super(`${step}: ${code} ${message}`);
    this.name = 'BootstrapError';
  }
}

export class GovernanceLedgerService {
  constructor(private readonly db: Db, private readonly ledger: LedgerPort) {}

  private async apply(step: string, call: Omit<LedgerCall, 'identity'>, alreadyCodes: string[]): Promise<BootstrapStep> {
    const outcome = await this.ledger.submit({ identity: 'governance', ...call });
    if (outcome.outcome === 'VALID') return { step, outcome: 'APPLIED' };
    if (outcome.outcome === 'ENDORSEMENT_REJECTED' && alreadyCodes.includes(outcome.code)) return { step, outcome: 'ALREADY_DONE' };
    const code = 'code' in outcome ? outcome.code : 'LEDGER_OUTCOME_UNKNOWN';
    throw new BootstrapError(step, code, outcome.message);
  }

  /** Runs the full bootstrap. Requires signer private keys for proof of possession. */
  async bootstrap(devKeys: DevKeyFile): Promise<BootstrapStep[]> {
    const callers = await this.ledger.callerIds();
    const steps: BootstrapStep[] = [];
    steps.push(await this.apply('BootstrapGovernance', governance.bootstrap(), ['ERR_ALREADY_BOOTSTRAPPED']));

    for (const participant of PARTICIPANTS) {
      steps.push(
        await this.apply(
          `UpsertParticipant ${participant.participantId}`,
          governance.upsertParticipant({
            financialInstitution: participant.financialInstitution,
            additionalRelays: (participant.additionalRelays ?? []).map((name) => callers[name]),
            id: participant.participantId,
            admitted: true,
            registrarIdentity: callers.relay,
          }),
          [],
        ),
      );
    }

    for (const entry of KEYS) {
      const pair = devKeys.keys[entry.keyId];
      if (!pair) throw new BootstrapError(`Key ${entry.keyId}`, 'MISSING_KEY', 'dev key not found');
      const key = { id: entry.keyId, ownerId: entry.participantId, publicKeyBase64: pair.publicKeyBase64, revoked: false };
      const proof = entry.category === 'SIGNERKEY' ? signDomain(pair, 'harvey.enroll-signer.v1', encodeGoBytes(SigningKeySpec, key)) : '';
      const request = { key, proofOfPossession: proof };
      const call =
        entry.category === 'SIGNERKEY'
          ? governance.registerSignerKey(request)
          : entry.category === 'ISSUERKEY'
            ? governance.registerIssuerKey(request)
            : governance.registerPaymentAttestor(request);
      steps.push(await this.apply(`Register ${entry.category} ${entry.keyId}`, call, ['ERR_KEY_EXISTS']));
      await this.db.signingIdentity.updateMany({ where: { keyId: entry.keyId }, data: { enrolledOnLedger: true, updatedBy: 'bootstrap' } });
    }

    steps.push(await this.apply('ActivatePaymentProvider', governance.activatePaymentProvider(PAYMENT_PROVIDER_KEY_ID), []));
    for (const definition of DEFINITIONS) {
      steps.push(
        await this.apply(`ActivateDefinition ${definition.typeCode} v${definition.version}`, governance.activateDefinition(definition), [
          'ERR_DEFINITION_VERSION',
        ]),
      );
    }
    return steps;
  }

  async status() {
    const callers = await this.ledger.callerIds();
    const keys = await this.db.signingIdentity.findMany({ orderBy: { keyId: 'asc' } });
    return {
      channel: this.ledger.channelId,
      callers,
      participants: PARTICIPANTS.map((p) => p.participantId),
      definitions: DEFINITIONS.map((d) => `${d.typeCode}@${d.version}`),
      keys: keys.map((k) => ({ keyId: k.keyId, participantId: k.participantId, category: k.ledgerCategory, status: k.status, enrolledOnLedger: k.enrolledOnLedger })),
    };
  }
}
