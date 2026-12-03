// LedgerPort backed by the Fabric Gateway client against a running Drunix network.
// Follows the Drunix TypeScript gateway sample: one gRPC connection to the Org1 Lite Peer,
// one Gateway per signing identity, newProposal → endorse → submit → getStatus.
import * as fs from 'fs';
import { createPrivateKey } from 'crypto';
import * as grpc from '@grpc/grpc-js';
import { connect, hash, signers, EndorseError, StatusCode, type Gateway } from '@hyperledger/fabric-gateway';

const STATUS_NAMES: Record<number, string> = Object.fromEntries(
  Object.entries(StatusCode).map(([name, code]) => [code as number, name]),
);
import { ledgerErrorCode, LedgerUnavailable } from '../../lib/ledger/errors';
import type { EvaluateOutcome, IdentityName, LedgerCall, LedgerPort, SubmitOutcome } from '../../ports/ledger.port';
import type { FabricIdentity } from './identities';

export type GatewayOptions = {
  peerEndpoint: string;
  peerHostAlias: string;
  tlsCertPath?: string;
  channel: string;
  chaincode: string;
  identities: Record<IdentityName, FabricIdentity>;
  timeouts: { evaluate: number; endorse: number; submit: number; commit: number };
};

function detailMessage(error: unknown): string {
  if (error instanceof EndorseError) {
    const details = error.details.map((d) => d.message).join('; ');
    return details || error.message;
  }
  return (error as Error).message ?? String(error);
}

export class GatewayLedgerAdapter implements LedgerPort {
  public readonly channelId: string;
  private readonly client: grpc.Client;
  private readonly gateways = new Map<IdentityName, Gateway>();
  private cachedCallers: Record<IdentityName, string> | null = null;

  constructor(private readonly options: GatewayOptions) {
    this.channelId = options.channel;
    const credentials = options.tlsCertPath
      ? grpc.credentials.createSsl(fs.readFileSync(options.tlsCertPath))
      : grpc.credentials.createInsecure();
    this.client = new grpc.Client(options.peerEndpoint, credentials, {
      'grpc.ssl_target_name_override': options.peerHostAlias,
    });
  }

  private gateway(name: IdentityName): Gateway {
    const existing = this.gateways.get(name);
    if (existing) return existing;
    const identity = this.options.identities[name];
    const deadline = (ms: number) => () => ({ deadline: Date.now() + ms });
    const gateway = connect({
      client: this.client,
      identity: { mspId: identity.mspId, credentials: Buffer.from(identity.certificatePem) },
      signer: signers.newPrivateKeySigner(createPrivateKey(identity.privateKeyPem)),
      hash: hash.sha256,
      evaluateOptions: deadline(this.options.timeouts.evaluate),
      endorseOptions: deadline(this.options.timeouts.endorse),
      submitOptions: deadline(this.options.timeouts.submit),
      commitStatusOptions: deadline(this.options.timeouts.commit),
    });
    this.gateways.set(name, gateway);
    return gateway;
  }

  private contract(call: LedgerCall) {
    return this.gateway(call.identity).getNetwork(this.channelId).getContract(this.options.chaincode, call.contract);
  }

  private transient(call: LedgerCall): Record<string, Uint8Array> | undefined {
    if (!call.transient) return undefined;
    return Object.fromEntries(Object.entries(call.transient).map(([k, v]) => [k, new Uint8Array(v)]));
  }

  async evaluate(call: LedgerCall): Promise<EvaluateOutcome> {
    try {
      const payload = await this.contract(call).evaluate(call.fn, { arguments: call.args, transientData: this.transient(call) });
      return { ok: true, payload: Buffer.from(payload) };
    } catch (error) {
      const message = detailMessage(error);
      if (error instanceof EndorseError || /ERR_[A-Z]/.test(message)) {
        return { ok: false, code: ledgerErrorCode(message), message };
      }
      throw new LedgerUnavailable(`Ledger evaluate failed: ${message}`);
    }
  }

  async submit(call: LedgerCall): Promise<SubmitOutcome> {
    const proposal = this.contract(call).newProposal(call.fn, { arguments: call.args, transientData: this.transient(call) });
    const txId = proposal.getTransactionId();
    let transaction;
    try {
      transaction = await proposal.endorse();
    } catch (error) {
      const message = detailMessage(error);
      // A chaincode rejection is definitive: nothing was ordered. Transport errors are not.
      if (/ERR_[A-Z]/.test(message) || (error instanceof EndorseError && error.code === grpc.status.ABORTED)) {
        return { outcome: 'ENDORSEMENT_REJECTED', txId, code: ledgerErrorCode(message), message };
      }
      return { outcome: 'UNKNOWN', txId, message };
    }
    const payload = Buffer.from(transaction.getResult());
    await call.beforeSubmit?.(txId);
    try {
      const commit = await transaction.submit();
      const status = await commit.getStatus();
      if (status.successful) return { outcome: 'VALID', txId, payload };
      const code = STATUS_NAMES[status.code] ?? String(status.code);
      return { outcome: 'INVALID', txId, code, message: `commit status ${code}` };
    } catch (error) {
      // SubmitError: the orderer rejected the broadcast, so the transaction was never ordered.
      // Anything else (e.g. a commit-status timeout) may still commit later.
      const notOrdered = (error as Error)?.name === 'SubmitError';
      return { outcome: 'UNKNOWN', txId, message: detailMessage(error), notOrdered };
    }
  }

  async callerIds(): Promise<Record<IdentityName, string>> {
    if (this.cachedCallers) return this.cachedCallers;
    const out = {} as Record<IdentityName, string>;
    for (const name of ['governance', 'relay', 'checker'] as IdentityName[]) {
      const result = await this.evaluate({ identity: name, contract: 'IdentityContract', fn: 'ReadCallerIdentity', args: [] });
      if (!result.ok) throw new LedgerUnavailable(`ReadCallerIdentity failed for ${name}: ${result.message}`);
      out[name] = result.payload.toString('utf8');
    }
    this.cachedCallers = out;
    return out;
  }

  async close(): Promise<void> {
    for (const gateway of this.gateways.values()) gateway.close();
    this.gateways.clear();
    this.client.close();
  }
}
