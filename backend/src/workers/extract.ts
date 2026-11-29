import { createHash } from 'node:crypto';
import type { OutboxMessage } from '@prisma/client';
import { z } from 'zod';
import prisma from '../config/prisma';
import { publishSubmissionChange } from '../events/workflow-notifier';
import { extractInvoice } from '../integrations/documents/extractor';
import { readDocument } from '../integrations/documents/storage';
import { reviewDraft, type InvoiceDraft } from '../validators/submission.validator';

const jobPayload = z.object({ storageKey: z.string(), sha256: z.string(), revision: z.number().int().positive() });
const maxAttempts = 3;

type Extraction = { fields: InvoiceDraft; issues: string[]; failure?: string };

async function finish(job: OutboxMessage, revision: number, result: Extraction) {
  const status = result.failure ? 'EXTRACTION_FAILED' : result.issues.length ? 'REVIEW_REQUIRED' : 'READY_FOR_REVIEW';
  await prisma.$transaction(async (tx) => {
    const lease = await tx.outboxMessage.updateMany({
      where: { id: job.id, leaseToken: job.leaseToken, status: 'PROCESSING' },
      data: {
        status: result.failure ? 'FAILED' : 'COMPLETED', leaseToken: null, leaseUntil: null,
        lastErrorCode: result.failure ?? null,
      },
    });
    if (!lease.count) return;
    const updated = await tx.assetSubmission.updateMany({
      where: { id: job.subjectId, revision, status: 'UPLOADED' },
      data: { status, draftFields: result.fields, reviewIssues: result.issues, revision: { increment: 1 } },
    });
    if (!updated.count) return;
    const submission = await tx.assetSubmission.findUniqueOrThrow({ where: { id: job.subjectId } });
    const participant = await tx.ledgerParticipant.findUnique({
      where: { channelId_participantId: {
        channelId: submission.channelId, participantId: submission.originatorParticipantId,
      } },
    });
    if (participant) {
      await tx.auditEvent.create({ data: {
        actor: 'invoice-extractor', organizationId: participant.organizationId,
        resourceType: 'AssetSubmission', resourceId: job.subjectId, action: 'INVOICE_EXTRACTED',
        outcome: status, note: result.failure ?? null,
      } });
    }
    await publishSubmissionChange(tx, {
      channelId: submission.channelId, originatorParticipantId: submission.originatorParticipantId,
      id: submission.id, revision: submission.revision, status,
    });
  });
}

function failure(code: string): Extraction {
  return { failure: code, fields: {}, issues: [code, ...reviewDraft({})] };
}

export async function runExtraction(job: OutboxMessage): Promise<void> {
  const payload = jobPayload.safeParse(job.payload);
  if (!payload.success) {
    await finish(job, 1, failure('INVALID_EXTRACTION_JOB'));
    return;
  }

  const { storageKey, sha256, revision } = payload.data;
  let bytes: Buffer;
  try {
    bytes = await readDocument(storageKey);
  } catch {
    if (job.attempts >= maxAttempts) return finish(job, revision, failure('DOCUMENT_UNAVAILABLE'));
    await prisma.outboxMessage.updateMany({
      where: { id: job.id, leaseToken: job.leaseToken, status: 'PROCESSING' },
      data: {
        status: 'PENDING', leaseToken: null, leaseUntil: null, lastErrorCode: 'DOCUMENT_UNAVAILABLE',
        nextAttemptAt: new Date(Date.now() + job.attempts * 5000),
      },
    });
    return;
  }
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) {
    await finish(job, revision, failure('DOCUMENT_HASH_MISMATCH'));
    return;
  }

  let result: Extraction;
  try {
    result = await extractInvoice(bytes);
  } catch {
    result = failure('PDF_UNREADABLE');
  }
  await finish(job, revision, result);
}
