export type IdentityName = 'governance' | 'relay' | 'checker';
export type ContractName = 'AssetContract' | 'GovernanceContract' | 'IdentityContract' | 'QueryContract';

export type LedgerCall = {
  identity: IdentityName;
  contract: ContractName;
  fn: string;
  /** Positional chaincode arguments; struct arguments are canonical JSON strings. */
  args: string[];
  /** Private proposal inputs delivered only to endorsers. */
  transient?: Record<string, Buffer>;
  /** Persist the proposal ID before sending an endorsed transaction. */
  beforeSubmit?: (txId: string) => Promise<void>;
};

export type SubmitOutcome =
  | { outcome: 'VALID'; txId: string; payload: Buffer }
  | { outcome: 'ENDORSEMENT_REJECTED'; txId?: string; code: string; message: string }
  | { outcome: 'INVALID'; txId: string; code: string; message: string }
  /**
   * `notOrdered` is set when the orderer refused the endorsed transaction (for example
   * "no Raft leader"). Such a transaction can never commit, so it is safe to resubmit.
   */
  | { outcome: 'UNKNOWN'; txId?: string; message: string; notOrdered?: boolean };

export type EvaluateOutcome = { ok: true; payload: Buffer } | { ok: false; code: string; message: string };

export interface LedgerPort {
  readonly channelId: string;
  evaluate(call: LedgerCall): Promise<EvaluateOutcome>;
  submit(call: LedgerCall): Promise<SubmitOutcome>;
  /** Caller IDs as computed by the chaincode (authz.Caller) for each configured identity. */
  callerIds(): Promise<Record<IdentityName, string>>;
  close(): Promise<void>;
}
