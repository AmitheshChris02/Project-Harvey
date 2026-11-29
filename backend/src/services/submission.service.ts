import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import { publishSubmissionChange } from '../events/workflow-notifier';
import { discardDocument, saveDocument } from '../integrations/documents/storage';
import { reviewDraft, type InvoiceDraft } from '../validators/submission.validator';
import { createAuditEvent } from '../utils/audit';
import { findSubmission, type SubmissionScope, type Submission } from '../repositories/submission.repository';
import type { AuthenticatedUser } from '../types';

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
  const statusUrl = `/api/invoices/submissions/${row.id}`;
  const actions = [];
  if (['REVIEW_REQUIRED', 'READY_FOR_REVIEW', 'EXTRACTION_FAILED'].includes(row.status)) {
    actions.push({ code: 'EDIT_DRAFT', method: 'PATCH', href: `${statusUrl}/draft` });
  }
  if (row.status === 'READY_FOR_REVIEW') actions.push({ code: 'VERIFY', method: 'POST', href: `${statusUrl}/verify` });
  if (row.status === 'AWAITING_SIGNATURE') actions.push({ code: 'SIGN', method: 'POST', href: `${statusUrl}/challenges` });
  return {
    id: row.id, status: row.status, revision: row.revision, statusUrl,
    eventsUrl: '/api/workflow-events',
    draftFields: row.draftFields, reviewIssues: row.reviewIssues,
    documents: row.documents.map((document) => ({ ...document, sizeBytes: document.sizeBytes.toString() })),
    assetId: row.versions[0]?.registeredAssetId ?? null,
    allowedActions: actions,
  };
}

export async function uploadInvoice(scope: SubmissionScope, user: AuthenticatedUser, fileName: string, bytes: Buffer) {
  if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new SubmissionError(415, 'INVALID_PDF', 'The upload must be a PDF');
  }
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const supplierDocumentKey = createHash('sha256')
    .update(JSON.stringify([scope.channelId, scope.originatorParticipantId, sha256])).digest('hex');

  const existing = () => prisma.submissionDocument.findUnique({
    where: { supplierDocumentKey }, select: { submissionId: true },
  });
  const duplicate = async (id: string) => {
    await createAuditEvent(prisma, {
      actor: user.id, organizationId: user.organizationId, action: 'INVOICE_UPLOAD_DUPLICATE',
      resourceType: 'AssetSubmission', resourceId: id, outcome: 'REJECTED',
    });
    return { id, duplicate: true };
  };
  const prior = await existing();
  if (prior) return duplicate(prior.submissionId);

  const storageKey = await saveDocument(bytes);
  try {
    const submission = await prisma.$transaction(async (tx) => {
      const row = await tx.assetSubmission.create({
        data: {
          ...scope, assetTypeCode: 'INVOICE',
          documents: { create: {
            fileName, storageKey, contentType: 'application/pdf',
            sizeBytes: BigInt(bytes.length), sha256, supplierDocumentKey, uploadedBy: user.id,
          } },
        },
        select: { id: true },
      });
      await tx.outboxMessage.create({ data: {
        dedupeKey: `extract-invoice:${row.id}:1`, jobType: 'EXTRACT_INVOICE', subjectId: row.id,
        payload: { storageKey, sha256, revision: 1 },
      } });
      await createAuditEvent(tx, {
        actor: user.id, organizationId: user.organizationId, action: 'INVOICE_UPLOADED',
        resourceType: 'AssetSubmission', resourceId: row.id, outcome: 'ACCEPTED',
      });
      return row;
    });
    return { id: submission.id, duplicate: false };
  } catch (error) {
    // Resolve an uncertain commit before discarding the file.
    const stored = await prisma.submissionDocument.findUnique({ where: { storageKey } }).catch(() => undefined);
    if (stored) return { id: stored.submissionId, duplicate: false };
    if (stored === null) await discardDocument(storageKey).catch(console.error);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const concurrent = await existing();
      if (concurrent) return duplicate(concurrent.submissionId);
    }
    throw error;
  }
}

export async function updateInvoiceDraft(scope: SubmissionScope, user: AuthenticatedUser, id: string,
  expectedRevision: number, changes: InvoiceDraft) {
  const row = await findSubmission(scope, id);
  if (!row) throw new SubmissionError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found');
  const fields = { ...(row.draftFields as InvoiceDraft | null), ...changes };
  const issues = reviewDraft(fields);
  const status = issues.length ? 'REVIEW_REQUIRED' : 'READY_FOR_REVIEW';
  await prisma.$transaction(async (tx) => {
    const updated = await tx.assetSubmission.updateMany({
      where: { ...scope, id, revision: expectedRevision, status: { in: ['REVIEW_REQUIRED', 'READY_FOR_REVIEW', 'EXTRACTION_FAILED'] } },
      data: { draftFields: fields, reviewIssues: issues, status, revision: { increment: 1 } },
    });
    if (!updated.count) throw new SubmissionError(409, 'DRAFT_CONFLICT', 'Reload the submission before editing');
    await createAuditEvent(tx, {
      actor: user.id, organizationId: user.organizationId, action: 'INVOICE_DRAFT_EDITED',
      resourceType: 'AssetSubmission', resourceId: id, outcome: 'ACCEPTED',
    });
    await publishSubmissionChange(tx, { ...scope, id, revision: expectedRevision + 1, status });
  });
  const updated = await findSubmission(scope, id);
  if (!updated) throw new SubmissionError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found');
  return submissionView(updated);
}
