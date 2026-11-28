// I0 schema constraints and I1 ledger bootstrap and tracker (plan section 14.2).
import { createTestContext, type TestContext } from '../helpers/context';
import { governance } from '../../integrations/drunix/calls';
import { sha256Bytes } from '../../lib/crypto/digest';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.close();
});

async function participantOp(id: string, onCommit?: string, onReject?: string, identity: 'governance' | 'relay' = 'governance') {
  const callers = await ctx.emulator.callerIds();
  await ctx.db.$transaction((tx) =>
    ctx.container.ledgerOps.enqueue(tx, {
      id,
      call: { identity, ...governance.upsertParticipant({ id: `ORG-${id}`, admitted: true, registrarIdentity: callers.relay }) },
      subjectType: 'Participant',
      subjectId: `ORG-${id}`,
      onCommit,
      onReject,
      createdBy: 'test',
    }),
  );
}

describe('I1 ledger bootstrap and tracker', () => {
  it('bootstraps all keys and definitions and is idempotent', async () => {
    const enrolled = await ctx.db.signingIdentity.count({ where: { enrolledOnLedger: true } });
    expect(enrolled).toBe(11);
    const again = await ctx.container.governance.bootstrap(ctx.devKeys);
    expect(again.find((s) => s.step === 'BootstrapGovernance')?.outcome).toBe('ALREADY_DONE');
    expect(again.filter((s) => s.step.startsWith('Register')).every((s) => s.outcome === 'ALREADY_DONE')).toBe(true);
    const state = await ctx.emulator.state('DEFACTIVE');
    expect(Object.keys(state).sort()).toEqual(['DEFACTIVE~INVOICE', 'DEFACTIVE~MUNICIPAL_BOND']);
  });

  it('commits a valid operation once and runs its projection handler in the same transaction', async () => {
    const committed: string[] = [];
    ctx.container.ledgerOps.onCommit('test.recordCommit', async (_tx, op) => {
      committed.push(op.id);
    });
    await participantOp('op-valid', 'test.recordCommit');
    await participantOp('op-valid', 'test.recordCommit'); // duplicate enqueue is a no-op
    await ctx.drain();
    const op = await ctx.db.ledgerOperation.findUniqueOrThrow({ where: { id: 'op-valid' }, include: { attemptsLog: true } });
    expect(op.status).toBe('COMMITTED');
    expect(op.attemptsLog).toHaveLength(1);
    expect(op.attemptsLog[0].txId).toMatch(/^[0-9a-f]{64}$/);
    expect(committed).toEqual(['op-valid']);
  });

  it('rejects a different payload under an existing operation ID', async () => {
    await expect(
      ctx.db.$transaction((tx) =>
        ctx.container.ledgerOps.enqueue(tx, {
          id: 'op-valid',
          call: { identity: 'governance', ...governance.activatePaymentProvider('KEY-PAYSIM-1') },
          subjectType: 'X',
          subjectId: 'X',
          createdBy: 'test',
        }),
      ),
    ).rejects.toThrow(/different arguments/);
  });

  it('records an endorsement rejection as INVALID and calls the reject handler', async () => {
    const rejected: string[] = [];
    ctx.container.ledgerOps.onReject('test.recordReject', async (_tx, _op, code) => {
      rejected.push(code);
    });
    await participantOp('op-unauthorized', undefined, 'test.recordReject', 'relay');
    await ctx.drain();
    const op = await ctx.db.ledgerOperation.findUniqueOrThrow({ where: { id: 'op-unauthorized' } });
    expect(op.status).toBe('INVALID');
    expect(op.errorCode).toBe('ERR_UNAUTHORIZED');
    expect(rejected).toEqual(['ERR_UNAUTHORIZED']);
  });

  it('retries an MVCC conflict with the same arguments', async () => {
    await ctx.emulator.fault('MVCC_ONCE');
    await participantOp('op-mvcc');
    await ctx.drain();
    const op = await ctx.db.ledgerOperation.findUniqueOrThrow({ where: { id: 'op-mvcc' }, include: { attemptsLog: { orderBy: { attemptNo: 'asc' } } } });
    expect(op.status).toBe('COMMITTED');
    expect(op.attemptsLog.map((a) => a.outcome)).toEqual(['INVALID', 'VALID']);
  });

  it('resolves a lost response by replaying the identical request', async () => {
    await ctx.emulator.fault('DROP_RESPONSE_AFTER_COMMIT');
    await participantOp('op-lost');
    await ctx.drain();
    const op = await ctx.db.ledgerOperation.findUniqueOrThrow({ where: { id: 'op-lost' }, include: { attemptsLog: { orderBy: { attemptNo: 'asc' } } } });
    expect(op.status).toBe('COMMITTED');
    expect(op.attemptsLog.map((a) => a.outcome)).toEqual(['UNKNOWN', 'VALID']);
    expect(await ctx.emulator.state('PART~ORG-op-lost')).toHaveProperty(['PART~ORG-op-lost']);
  });

  it('leaves an operation UNKNOWN with a discrepancy when the ledger never answers', async () => {
    await ctx.emulator.fault('REJECT_BEFORE_COMMIT_TRANSPORT', 5);
    await participantOp('op-unreachable');
    await ctx.drain();
    const op = await ctx.db.ledgerOperation.findUniqueOrThrow({ where: { id: 'op-unreachable' } });
    expect(op.status).toBe('UNKNOWN');
    const discrepancy = await ctx.db.discrepancy.findFirst({ where: { subjectId: 'ORG-op-unreachable' } });
    expect(discrepancy?.kind).toBe('LEDGER_OUTCOME_UNKNOWN');
    // Operator requeue after the ledger recovers commits it.
    await ctx.emulator.reset();
    await ctx.container.governance.bootstrap(ctx.devKeys);
    await ctx.container.ledgerOps.requeue('op-unreachable');
    await ctx.drain();
    expect((await ctx.db.ledgerOperation.findUniqueOrThrow({ where: { id: 'op-unreachable' } })).status).toBe('COMMITTED');
  });
});

describe('I0 schema constraints', () => {
  it('rejects a duplicate document for the same supplier', async () => {
    const submission = await ctx.db.assetSubmission.create({
      data: { assetTypeCode: 'INVOICE', supplierOrgId: 'org', submittedByUserId: 'u', status: 'UPLOADED', createdBy: 't', updatedBy: 't' },
    });
    const doc = { submissionId: submission.id, supplierOrgId: 'org', storageKey: 'k', originalFilename: 'a.pdf', mediaType: 'application/pdf', sizeBytes: 1, sha256: sha256Bytes('x'), createdBy: 't', updatedBy: 't' };
    await ctx.db.submissionDocument.create({ data: doc });
    await expect(ctx.db.submissionDocument.create({ data: { ...doc, storageKey: 'k2' } })).rejects.toThrow();
  });

  it('allows one active primary offering per asset but any number of resale listings', async () => {
    const base = { assetId: 'A1', ownerParticipantId: 'ORG-X', mode: 'PUBLIC', status: 'OPEN', totalUnits: 10n, offeredUnits: 5n, availableUnits: 5n, unitFaceMinor: 1n, currency: 'INR', closesAt: new Date(), createdBy: 't', updatedBy: 't' };
    await ctx.db.offering.create({ data: { ...base, id: 'o1', ledgerOperationId: 'l1' } });
    await expect(ctx.db.offering.create({ data: { ...base, id: 'o2', ledgerOperationId: 'l2' } })).rejects.toThrow();
    await ctx.db.offering.create({ data: { ...base, id: 'o3', ledgerOperationId: 'l3', secondary: true } });
    await ctx.db.offering.create({ data: { ...base, id: 'o4', ledgerOperationId: 'l4', secondary: true } });
    await expect(ctx.db.offering.create({ data: { ...base, id: 'o5', ledgerOperationId: 'l5', secondary: true, availableUnits: 6n } })).rejects.toThrow();
  });

  it('enforces holding balance checks', async () => {
    await expect(ctx.db.holding.create({ data: { assetId: 'A1', participantId: 'P', ownedUnits: 5n, lockedUnits: 6n } })).rejects.toThrow();
    await expect(ctx.db.holding.create({ data: { assetId: 'A1', participantId: 'P', ownedUnits: -1n, lockedUnits: 0n } })).rejects.toThrow();
  });
});
