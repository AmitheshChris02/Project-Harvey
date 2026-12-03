import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import { BOND_TYPE_CODE, INVOICE_TYPE_CODE } from '../config/rail';
import { publishSubmissionChange } from '../events/workflow-notifier';
import { computeSha256, documentStore } from '../integrations/documents/postgres-store';
import { assertValidPdfBytes, PdfUploadError } from '../lib/http/multipart-pdf';
import { findSubmission, type Submission, type SubmissionScope } from '../repositories/submission.repository';
import type { AuthenticatedUser } from '../types';
import { createAuditEvent } from '../utils/audit';
import {
  reviewBondDraft, reviewDraft, type BondDraft, type InvoiceDraft,
} from '../validators/submission.validator';

export class SubmissionError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export async function originatorScope(user: AuthenticatedUser): Promise<SubmissionScope> {
  const channelId = process.env.DRUNIX_CHANNEL ?? 'harvey';
  const participants = await prisma.ledgerParticipant.findMany({
    where: { channelId, organizationId: user.organizationId, admitted: true },
    select: { participantId: true },
    take: 2,
  });
  if (participants.length !== 1) {
    throw new SubmissionError(403, 'ORIGINATOR_MAPPING_REQUIRED', 'An admitted ledger participant is required');
  }
  return { channelId, originatorParticipantId: participants[0].participantId };
}

export function submissionView(row: Submission) {
  const baseUrl = row.assetTypeCode === BOND_TYPE_CODE ? '/api/bonds/submissions' : '/api/invoices/submissions';
  const statusUrl = `${baseUrl}/${row.id}`;
  const actions = [];
  if (['REVIEW_REQUIRED', 'READY_FOR_REVIEW', 'EXTRACTION_FAILED'].includes(row.status)) {
    actions.push({ code: 'EDIT_DRAFT', method: 'PATCH', href: `${statusUrl}/draft` });
  }
  if (row.status === 'READY_FOR_REVIEW') actions.push({ code: 'VERIFY', method: 'POST', href: `${statusUrl}/verify` });
  if (row.status === 'AWAITING_SIGNATURE') actions.push({ code: 'SIGN', method: 'POST', href: `${statusUrl}/challenges` });
  return {
    id: row.id,
    assetTypeCode: row.assetTypeCode,
    status: row.status,
    revision: row.revision,
    statusUrl,
    eventsUrl: '/api/workflow-events',
    createdAt: row.createdAt.toISOString(),
    draftFields: row.draftFields,
    reviewIssues: row.reviewIssues,
    documents: row.documents.map((document) => ({
      ...document,
      sizeBytes: document.sizeBytes.toString(),
      contentUrl: `/api/documents/${document.id}/content`,
    })),
    assetId: row.versions[0]?.registeredAssetId ?? null,
    allowedActions: actions,
  };
}

async function uploadPdfSubmission(
  assetTypeCode: string,
  scope: SubmissionScope,
  user: AuthenticatedUser,
  fileName: string,
  bytes: Buffer,
) {
  try {
    assertValidPdfBytes(bytes);
  } catch (err) {
    if (err instanceof PdfUploadError) throw new SubmissionError(err.status, err.code, err.message);
    throw err;
  }

  const isBond = assetTypeCode === BOND_TYPE_CODE;
  const sha256 = computeSha256(bytes);
  const supplierDocumentKey = createHash('sha256')
    .update(JSON.stringify([scope.channelId, scope.originatorParticipantId, sha256]))
    .digest('hex');

  const existing = () => prisma.submissionDocument.findUnique({
    where: { supplierDocumentKey },
    select: { submissionId: true, submission: { select: { assetTypeCode: true } } },
  });
  const duplicate = async (id: string, existingTypeCode: string) => {
    await createAuditEvent(prisma, {
      actor: user.id,
      organizationId: user.organizationId,
      action: isBond ? 'BOND_UPLOAD_DUPLICATE' : 'INVOICE_UPLOAD_DUPLICATE',
      resourceType: 'AssetSubmission',
      resourceId: id,
      outcome: 'REJECTED',
    });
    return { id, assetTypeCode: existingTypeCode, duplicate: true };
  };

  const prior = await existing();
  if (prior) return duplicate(prior.submissionId, prior.submission.assetTypeCode);

  try {
    // Single ACID transaction: DocumentBlob + AssetSubmission + SubmissionDocument + OutboxMessage + AuditEvent (D-23).
    const submission = await prisma.$transaction(async (tx) => {
      const stored = await documentStore.put(bytes, tx);
      const row = await tx.assetSubmission.create({
        data: {
          ...scope,
          assetTypeCode,
          documents: {
            create: {
              kind: isBond ? 'BOND_OFFERING_DOCUMENT' : 'INVOICE_PDF',
              blobId: stored.blobId,
              fileName,
              contentType: 'application/pdf',
              sizeBytes: stored.sizeBytes,
              sha256: stored.sha256,
              supplierDocumentKey,
              uploadedBy: user.id,
            },
          },
        },
        select: { id: true },
      });
      await tx.outboxMessage.create({
        data: {
          dedupeKey: `extract-${isBond ? 'bond' : 'invoice'}:${row.id}:1`,
          jobType: isBond ? 'EXTRACT_BOND' : 'EXTRACT_INVOICE',
          subjectId: row.id,
          payload: { blobId: stored.blobId, sha256: stored.sha256, revision: 1 },
        },
      });
      await createAuditEvent(tx, {
        actor: user.id,
        organizationId: user.organizationId,
        action: isBond ? 'BOND_UPLOADED' : 'INVOICE_UPLOADED',
        resourceType: 'AssetSubmission',
        resourceId: row.id,
        outcome: 'ACCEPTED',
      });
      return row;
    });
    return { id: submission.id, assetTypeCode, duplicate: false };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const concurrent = await existing();
      if (concurrent) return duplicate(concurrent.submissionId, concurrent.submission.assetTypeCode);
    }
    throw error;
  }
}

export async function uploadInvoice(scope: SubmissionScope, user: AuthenticatedUser, fileName: string, bytes: Buffer) {
  return uploadPdfSubmission(INVOICE_TYPE_CODE, scope, user, fileName, bytes);
}

export async function uploadBond(scope: SubmissionScope, user: AuthenticatedUser, fileName: string, bytes: Buffer) {
  return uploadPdfSubmission(BOND_TYPE_CODE, scope, user, fileName, bytes);
}

async function updateSubmissionDraft<TDraft extends Record<string, unknown>>(
  assetTypeCode: string,
  scope: SubmissionScope,
  user: AuthenticatedUser,
  id: string,
  expectedRevision: number,
  changes: TDraft,
  review: (fields: TDraft) => string[],
  auditAction: string,
) {
  const row = await findSubmission(scope, id, prisma, assetTypeCode);
  if (!row) throw new SubmissionError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found');
  const fields = { ...((row.draftFields as TDraft | null) ?? ({} as TDraft)), ...changes };
  const issues = review(fields);
  const status = issues.length ? 'REVIEW_REQUIRED' : 'READY_FOR_REVIEW';
  await prisma.$transaction(async (tx) => {
    const updated = await tx.assetSubmission.updateMany({
      where: {
        ...scope,
        id,
        assetTypeCode,
        revision: expectedRevision,
        status: { in: ['REVIEW_REQUIRED', 'READY_FOR_REVIEW', 'EXTRACTION_FAILED'] },
      },
      data: { draftFields: fields as Prisma.InputJsonObject, reviewIssues: issues, status, revision: { increment: 1 } },
    });
    if (!updated.count) throw new SubmissionError(409, 'DRAFT_CONFLICT', 'Reload the submission before editing');
    await createAuditEvent(tx, {
      actor: user.id,
      organizationId: user.organizationId,
      action: auditAction,
      resourceType: 'AssetSubmission',
      resourceId: id,
      outcome: 'ACCEPTED',
    });
    await publishSubmissionChange(tx, { ...scope, id, revision: expectedRevision + 1, status });
  });
  const updated = await findSubmission(scope, id, prisma, assetTypeCode);
  if (!updated) throw new SubmissionError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found');
  return submissionView(updated);
}

export async function updateInvoiceDraft(
  scope: SubmissionScope,
  user: AuthenticatedUser,
  id: string,
  expectedRevision: number,
  changes: InvoiceDraft,
) {
  return updateSubmissionDraft(INVOICE_TYPE_CODE, scope, user, id, expectedRevision, changes, reviewDraft, 'INVOICE_DRAFT_EDITED');
}

export async function updateBondDraft(
  scope: SubmissionScope,
  user: AuthenticatedUser,
  id: string,
  expectedRevision: number,
  changes: BondDraft,
) {
  return updateSubmissionDraft(BOND_TYPE_CODE, scope, user, id, expectedRevision, changes, reviewBondDraft, 'BOND_DRAFT_EDITED');
}
