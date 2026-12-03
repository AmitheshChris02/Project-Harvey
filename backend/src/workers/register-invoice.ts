import { Prisma, type OutboxMessage } from '@prisma/client';
import { z } from 'zod';
import prisma from '../config/prisma';
import { publishSubmissionChange } from '../events/workflow-notifier';
import { getGatewayConnection } from '../integrations/drunix/gateway';
import { encodeGoBytes } from '../lib/canonical/go-json';
import { RegistrationProofSpec } from '../lib/canonical/specs';
import { sha256Hex } from '../lib/crypto/digest';
import { verifiedBondStatement, verifiedStatement } from '../services/registration.service';

const payloadSchema = z.object({ versionId: z.string().uuid(), organizationId: z.string(), userId: z.string().optional() });
const resultSchema = z.object({ assetId: z.string(), ledgerVersion: z.string(), state: z.string() });
const statementSchema = z.object({ claimNamespace: z.string(), verifiedReference: z.string(), request: z.object({
  operationId: z.string(), assetId: z.string(), assetTypeCode: z.string(), definitionVersion: z.number(),
  submissionVersionId: z.string(), claimFingerprint: z.string(),
  originatorOrgId: z.string(), counterpartyOrgId: z.string(), documentHash: z.string(), attributesHash: z.string(),
  faceValueMinor: z.string(), currency: z.string(), issueDate: z.string(), maturityDate: z.string(),
  sourceEvidence: z.object({ issuerId: z.string(), keyId: z.string(), format: z.string(), hash: z.string() }),
}) });

async function load(job: OutboxMessage) {
  const details = payloadSchema.parse(job.payload);
  const version = await prisma.submissionVersion.findUniqueOrThrow({
    where: { id: details.versionId }, include: { submission: true, evidence: true },
  });
  return { details, version };
}

async function finish(
  tx: Prisma.TransactionClient, job: OutboxMessage, expectedRevision: number, status: string,
  organizationId: string, reason?: string,
) {
  const lease = await tx.outboxMessage.updateMany({
    where: { id: job.id, leaseToken: job.leaseToken, status: 'PROCESSING' },
    data: { status: reason ? 'FAILED' : 'COMPLETED', leaseToken: null, leaseUntil: null, lastErrorCode: reason },
  });
  if (!lease.count) throw new Error('Worker no longer owns the job');
  const updated = await tx.assetSubmission.updateMany({
    where: { id: job.subjectId, revision: expectedRevision },
    data: { status, revision: { increment: 1 }, ...(reason ? { reviewIssues: [reason] } : {}) },
  });
  if (!updated.count) throw new Error('Submission has moved');
  const row = await tx.assetSubmission.findUniqueOrThrow({ where: { id: job.subjectId } });
  await tx.auditEvent.create({ data: { actor: 'invoice-worker', organizationId,
    action: job.jobType, resourceType: 'AssetSubmission', resourceId: row.id, outcome: status, note: reason } });
  await publishSubmissionChange(tx, {
    channelId: row.channelId, originatorParticipantId: row.originatorParticipantId,
    id: row.id, revision: row.revision, status,
  });
}

export async function verifyInvoice(job: OutboxMessage) {
  const { version, details } = await load(job);
  const verified = await verifiedStatement(version);
  await prisma.$transaction(async (tx) => {
    if (verified) {
      await tx.submissionVersion.update({ where: { id: version.id }, data: {
        signedStatement: verified.statement, claimNamespace: 'GST_IRN', verifiedReference: verified.reference,
      } });
      await tx.signedEvidence.create({ data: {
        versionId: version.id, kind: 'ISSUER_ENVELOPE', issuerId: 'demo-verifier', keyId: 'demo-issuer',
        format: 'HARVEY_RAIL_STATEMENT_V1', payloadHash: sha256Hex(verified.envelope), payload: verified.envelope,
      } });
    }
    await finish(tx, job, version.submission.revision, verified ? 'AWAITING_SIGNATURE' : 'REVIEW_REQUIRED',
      details.organizationId, verified ? undefined : 'VERIFIER_MISMATCH');
  });
}

export async function verifyBond(job: OutboxMessage) {
  const { version, details } = await load(job);
  const verified = await verifiedBondStatement(version);
  await prisma.$transaction(async (tx) => {
    if (verified) {
      await tx.submissionVersion.update({ where: { id: version.id }, data: {
        signedStatement: verified.statement, claimNamespace: 'SEBI_ISIN', verifiedReference: verified.reference,
      } });
      await tx.signedEvidence.create({ data: {
        versionId: version.id, kind: 'ISSUER_ENVELOPE', issuerId: 'demo-verifier', keyId: 'demo-issuer',
        format: 'HARVEY_RAIL_STATEMENT_V1', payloadHash: sha256Hex(verified.envelope), payload: verified.envelope,
      } });
    }
    await finish(tx, job, version.submission.revision, verified ? 'AWAITING_SIGNATURE' : 'REVIEW_REQUIRED',
      details.organizationId, verified ? undefined : 'VERIFIER_MISMATCH');
  });
}

export async function registerInvoice(job: OutboxMessage) {
  const { version, details } = await load(job);
  const issuer = version.evidence.find((proof) => proof.kind === 'ISSUER_ENVELOPE');
  const originator = version.evidence.find((proof) => proof.kind === 'ORIGINATOR_APPROVAL');
  if (!issuer?.payload || !originator?.signature || !version.signedStatement) throw new Error('Registration proof is incomplete');
  const statement = statementSchema.parse(JSON.parse(Buffer.from(version.signedStatement).toString('utf8')));
  const request = { ...statement.request, sourceEvidence: { ...statement.request.sourceEvidence, hash: issuer.payloadHash } };
  const proof = encodeGoBytes(RegistrationProofSpec, {
    supplierApproval: { keyId: originator.keyId, signatureBase64: Buffer.from(originator.signature).toString('base64') },
    signedSubmissionBase64: Buffer.from(version.signedStatement).toString('base64'),
    issuerSignedEvidenceBase64: Buffer.from(issuer.payload).toString('base64'),
  });
  const ledger = await getGatewayConnection();
  if (ledger.channelId !== version.submission.channelId) throw new Error('The Gateway channel differs from the signed channel');
  const attemptKey = `${request.operationId}:1`;
  const prior = await prisma.ledgerTransaction.findUnique({ where: { idempotencyKey: attemptKey } });
  let result: z.infer<typeof resultSchema> | undefined;
  let txId: string | undefined;
  if (prior) {
    // The receipt is written in the same transaction as the asset, so it is the source of truth.
    const relay = (await ledger.callerIds()).relay;
    const outcome = await ledger.evaluate({ identity: 'relay', contract: 'QueryContract', fn: 'ReadRegistrationResult',
      args: [JSON.stringify({ submitterScope: relay, operationId: request.operationId })] });
    if (!outcome.ok) throw new Error(`Could not query original registration receipt: ${outcome.message}`);
    const receipt = JSON.parse(outcome.payload.toString('utf8'));
    if (receipt.found) {
      if (!prior.ledgerTransactionId) throw new Error('Registration committed but its transaction ID was not recorded');
      result = resultSchema.parse(receipt.result);
      txId = prior.ledgerTransactionId;
    } else if (prior.commitStatus !== 'NOT_ORDERED' && prior.commitStatus !== 'UNKNOWN' && prior.commitStatus !== null) {
      // The earlier attempt may still commit; resubmitting could register the invoice twice.
      throw new Error(`Registration outcome is unknown (${prior.errorMessage ?? 'no detail recorded'}). `
        + 'Reconcile the original transaction before retrying.');
    }
    // NOT_ORDERED: the orderer refused the earlier attempt, so it can never commit. Resubmit below.
  }
  if (!result) {
    const inFlight = {
      ledgerTransactionId: null, submissionStatus: 'IN_FLIGHT', commitStatus: null, validationCode: null,
      errorMessage: null, submittedAt: new Date(),
    };
    if (prior) {
      await prisma.ledgerTransaction.update({ where: { idempotencyKey: attemptKey }, data: inFlight });
    } else {
      await prisma.ledgerTransaction.create({ data: {
        businessTransactionId: request.operationId, assetId: request.assetId, attempt: 1,
        transactionFunction: 'AssetContract:RegisterAsset', channelId: ledger.channelId,
        chaincodeName: process.env.DRUNIX_CHAINCODE ?? 'trusted-asset',
        submittingOrg: details.organizationId, submittedByUserId: details.userId ?? version.createdBy,
        ...inFlight, idempotencyKey: attemptKey,
      } });
    }
    const submitted = await ledger.submit({
      identity: 'relay', contract: 'AssetContract', fn: 'RegisterAsset', args: [JSON.stringify(request)],
      transient: { registrationProof: proof },
      beforeSubmit: async (id) => {
        await prisma.ledgerTransaction.update({ where: { idempotencyKey: attemptKey }, data: { ledgerTransactionId: id } });
      },
    });
    if (submitted.outcome === 'UNKNOWN') {
      await prisma.ledgerTransaction.update({ where: { idempotencyKey: attemptKey }, data: {
        ...(submitted.txId ? { ledgerTransactionId: submitted.txId } : {}),
        commitStatus: submitted.notOrdered ? 'NOT_ORDERED' : 'UNKNOWN',
        errorMessage: submitted.message.slice(0, 2000),
      } });
      throw new Error(submitted.notOrdered
        ? `Drunix orderer refused the registration; it will be resubmitted: ${submitted.message}`
        : `Registration outcome is unknown: ${submitted.message}`);
    }
    if (submitted.outcome !== 'VALID') {
      await prisma.$transaction(async (tx) => {
        await tx.ledgerTransaction.update({ where: { idempotencyKey: attemptKey }, data: {
          ledgerTransactionId: submitted.txId, commitStatus: submitted.outcome, validationCode: submitted.code,
          errorMessage: submitted.message.slice(0, 2000),
        } });
        await tx.businessTransaction.update({ where: { id: request.operationId }, data: { workflowState: 'REJECTED' } });
        await finish(tx, job, version.submission.revision, 'REGISTRATION_REJECTED', details.organizationId, submitted.code);
      });
      return;
    }
    result = resultSchema.parse(JSON.parse(submitted.payload.toString('utf8')));
    txId = submitted.txId;
  }
  const committedTxId = txId as string;
  if (result.assetId !== request.assetId) throw new Error('Mismatched ledger registration result');
  await prisma.$transaction(async (tx) => {
    await tx.asset.create({ data: {
      assetId: request.assetId, assetTypeCode: request.assetTypeCode, ledgerChannel: ledger.channelId,
      definitionVersion: request.definitionVersion, originatorParticipantId: request.originatorOrgId,
      counterpartyParticipantId: request.counterpartyOrgId, claimNamespace: statement.claimNamespace,
      verifiedReference: statement.verifiedReference, documentHash: request.documentHash,
      attributesHash: request.attributesHash, faceValueMinor: BigInt(request.faceValueMinor), currency: request.currency,
      issueDate: new Date(request.issueDate), maturityDate: new Date(request.maturityDate),
      ledgerState: result.state, ledgerVersion: result.ledgerVersion, ledgerTxId: committedTxId, registeredAt: new Date(),
    } });
    await tx.submissionVersion.update({ where: { id: version.id }, data: { registeredAssetId: request.assetId } });
    await tx.ledgerTransaction.update({ where: { idempotencyKey: attemptKey }, data: {
      ledgerTransactionId: committedTxId, submissionStatus: 'SUBMITTED', commitStatus: 'VALID', committedAt: new Date(),
    } });
    await tx.businessTransaction.update({ where: { id: request.operationId }, data: { workflowState: 'COMPLETED' } });
    await finish(tx, job, version.submission.revision, 'REGISTERED', details.organizationId);
  });
}
