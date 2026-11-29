import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import { publishSubmissionChange } from '../events/workflow-notifier';
import { loadDemoSigner } from '../integrations/signing/demo-pem.adapter';
import { encodeGoBytes } from '../lib/canonical/go-json';
import { verifyDomain } from '../lib/crypto/ed25519';
import { attestFixture, lookupFixtureReference } from '../integrations/verification/fixture-verifier.adapter';
import { RegistrationStatementSpec } from '../lib/canonical/specs';
import { sha256Hex } from '../lib/crypto/digest';
import { findSubmission, type SubmissionScope } from '../repositories/submission.repository';
import type { AuthenticatedUser } from '../types';
import { createAuditEvent } from '../utils/audit';
import { invoiceDraftSchema, reviewDraft } from '../validators/submission.validator';
import { SubmissionError } from './submission.service';

export const originatorDomain = 'harvey.rail-originator.v1';

export async function queueVerification(scope: SubmissionScope, user: AuthenticatedUser, id: string, revision: number) {
  if (process.env.HARVEY_FIXTURE_VERIFIER !== 'true') {
    throw new SubmissionError(503, 'VERIFIER_UNAVAILABLE', 'The development verifier is disabled');
  }
  const row = await findSubmission(scope, id);
  if (!row) throw new SubmissionError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found');
  const draft = invoiceDraftSchema.parse(row.draftFields ?? {});
  const normalizedPayer = (draft.payerName ?? '').toLowerCase().trim();
  const isTata = ['tata', 'tata motors', 'tata motors ltd', 'tata motors limited'].includes(normalizedPayer) || normalizedPayer.startsWith('tata');
  if (!row.documents[0] || reviewDraft(draft).length || !isTata) {
    throw new SubmissionError(422, 'INVALID_REVIEWED_DRAFT', 'Complete the invoice fields and select Tata as the demo payer');
  }
  const versionId = randomUUID();
  const operationId = await prisma.$transaction(async (tx) => {
    const changed = await tx.assetSubmission.updateMany({
      where: { id, ...scope, status: 'READY_FOR_REVIEW', revision },
      data: { status: 'VERIFYING', revision: { increment: 1 } },
    });
    if (!changed.count) throw new SubmissionError(409, 'DRAFT_CONFLICT', 'Reload the ready draft before verifying');
    const fields = { ...draft, payerParticipantId: 'tata' };
    const reference = lookupFixtureReference(scope.originatorParticipantId, draft.invoiceNumber!, draft.invoiceDate!);
    await tx.submissionVersion.create({ data: {
      id: versionId, submissionId: id, version: revision, definitionVersion: 1, reviewedFields: fields,
      documentHash: row.documents[0].sha256, attributesHash: sha256Hex(JSON.stringify(fields)),
      claimFingerprint: reference ?? sha256Hex(draft.invoiceNumber!), createdBy: user.id,
    } });
    const job = await tx.outboxMessage.create({ data: {
      dedupeKey: `verify-invoice:${versionId}`, jobType: 'VERIFY_INVOICE', subjectId: id,
      payload: { versionId, organizationId: user.organizationId },
    } });
    await createAuditEvent(tx, { actor: user.id, organizationId: user.organizationId,
      action: 'INVOICE_VERIFICATION_QUEUED', resourceType: 'AssetSubmission', resourceId: id, outcome: 'ACCEPTED' });
    await publishSubmissionChange(tx, { ...scope, id, revision: revision + 1, status: 'VERIFYING' });
    return job.id;
  });
  return { operationId, submissionId: id, status: 'VERIFYING' };
}

async function reviewedVersion(scope: SubmissionScope, id: string) {
  const row = await findSubmission(scope, id);
  if (!row) throw new SubmissionError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found');
  if (row.status !== 'AWAITING_SIGNATURE') throw new SubmissionError(409, 'SIGNATURE_NOT_DUE', 'The submission is not awaiting signature');
  const version = await prisma.submissionVersion.findFirst({
    where: { submissionId: id }, orderBy: { version: 'desc' },
    include: { evidence: { where: { kind: 'ISSUER_ENVELOPE' }, take: 1 } },
  });
  if (!version?.signedStatement || !version.evidence[0]?.payload) throw new SubmissionError(409, 'EVIDENCE_PENDING', 'Verified statement is unavailable');
  return { row, version, statement: Buffer.from(version.signedStatement), envelope: Buffer.from(version.evidence[0].payload) };
}

export async function createRegistrationChallenge(scope: SubmissionScope, id: string, revision: number, keyId: string) {
  const { row, version, statement } = await reviewedVersion(scope, id);
  if (revision !== row.revision || keyId !== 'steelco-signing' || scope.originatorParticipantId !== 'steelco') {
    throw new SubmissionError(409, 'CHALLENGE_CONFLICT', 'Reload the submission and use the enrolled SteelCo signing key');
  }
  return { challengeId: version.id, keyId, domain: originatorDomain, payloadBase64: statement.toString('base64'),
    display: JSON.parse(statement.toString('utf8')).request };
}

export async function attestRegistration(scope: SubmissionScope, user: AuthenticatedUser, id: string,
  approval: { challengeId: string; keyId: string; signatureBase64?: string; demo?: boolean }) {
  const { row, version, statement, envelope } = await reviewedVersion(scope, id);
  if (approval.challengeId !== version.id || approval.keyId !== 'steelco-signing' || scope.originatorParticipantId !== 'steelco') {
    throw new SubmissionError(409, 'CHALLENGE_CONFLICT', 'Request a challenge for the current submission');
  }
  const demoAllowed = process.env.HARVEY_DEMO_SIGNING === 'true' && process.env.NODE_ENV !== 'production';
  if (approval.demo && !demoAllowed) throw new SubmissionError(403, 'DEMO_SIGNING_DISABLED', 'Demo signing is disabled');
  const signer = demoAllowed ? await loadDemoSigner('steelco-signing') : undefined;
  const identity = await prisma.signingIdentity.findUnique({ where: {
    channelId_registry_keyId: { channelId: scope.channelId, registry: 'SIGNERKEY', keyId: approval.keyId },
  } });
  const publicKey = identity
    ? identity.status === 'ACTIVE' && identity.ownerId === scope.originatorParticipantId ? identity.publicKeyBase64 : undefined
    : signer?.publicKeyBase64;
  const signature = approval.demo ? signer!.sign(originatorDomain, statement) : approval.signatureBase64 ?? '';
  if (!publicKey || !verifyDomain(publicKey, originatorDomain, statement, signature)) {
    throw new SubmissionError(422, 'INVALID_SIGNATURE', 'The signature does not match the verified statement');
  }

  const operationId = `register-${version.id}`;
  const assetId = `invoice-${version.id}`;
  await prisma.$transaction(async (tx) => {
    const updated = await tx.assetSubmission.updateMany({
      where: { ...scope, id, status: 'AWAITING_SIGNATURE', revision: row.revision },
      data: { status: 'REGISTRATION_PENDING', revision: { increment: 1 } },
    });
    if (!updated.count) throw new SubmissionError(409, 'CHALLENGE_CONFLICT', 'The submission has already moved');
    await tx.signedEvidence.create({ data: {
      versionId: version.id, kind: 'ORIGINATOR_APPROVAL', issuerId: scope.originatorParticipantId,
      keyId: approval.keyId, format: 'HARVEY_RAIL_STATEMENT_V1', payloadHash: sha256Hex(statement),
      signature: Buffer.from(signature, 'base64'),
    } });
    await tx.businessTransaction.create({ data: {
      id: operationId, type: 'REGISTER_ASSET', assetId, reference: operationId,
      idempotencyKey: operationId, subjectType: 'AssetSubmission', subjectId: id,
      requestHash: sha256Hex(envelope), counterparties: [user.organizationId],
    } });
    await tx.outboxMessage.create({ data: {
      dedupeKey: operationId, jobType: 'REGISTER_INVOICE', subjectId: id,
      payload: { versionId: version.id, organizationId: user.organizationId, userId: user.id },
    } });
    await createAuditEvent(tx, { actor: user.id, organizationId: user.organizationId, action: 'INVOICE_REGISTRATION_QUEUED',
      resourceType: 'AssetSubmission', resourceId: id, outcome: 'ACCEPTED' });
    await publishSubmissionChange(tx, { ...scope, id, revision: row.revision + 1, status: 'REGISTRATION_PENDING' });
  });
  return { submissionId: id, operationId, status: 'REGISTRATION_PENDING' };
}

export async function verifiedStatement(version: Prisma.SubmissionVersionGetPayload<{ include: { submission: true } }>) {
  const fields = invoiceDraftSchema.parse(Object.fromEntries(Object.entries(version.reviewedFields as object)
    .filter(([key]) => key !== 'payerParticipantId')));
  const reference = lookupFixtureReference(version.submission.originatorParticipantId, fields.invoiceNumber!, fields.invoiceDate!);
  if (!reference) return null;
  const statement = encodeGoBytes(RegistrationStatementSpec, {
    channelId: version.submission.channelId,
    request: {
      operationId: `register-${version.id}`, assetId: `invoice-${version.id}`,
      assetTypeCode: 'INVOICE', definitionVersion: version.definitionVersion, submissionVersionId: version.id,
      originatorOrgId: version.submission.originatorParticipantId, counterpartyOrgId: 'tata',
      claimFingerprint: version.claimFingerprint, documentHash: version.documentHash, attributesHash: version.attributesHash,
      faceValueMinor: fields.amountMinor, currency: fields.currency, issueDate: fields.invoiceDate, maturityDate: fields.dueDate,
      sourceEvidence: { issuerId: 'demo-verifier', keyId: 'demo-issuer', format: 'HARVEY_RAIL_STATEMENT_V1', hash: '' },
    },
    claimNamespace: 'GST_IRN', verifiedReference: reference, fixedUnits: '', issueUnitPriceMinor: '',
  });
  return { reference, statement, envelope: await attestFixture(statement) };
}
