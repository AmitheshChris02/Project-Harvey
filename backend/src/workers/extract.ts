import { createHash } from 'node:crypto';
import type { OutboxMessage, Prisma } from '@prisma/client';
import { z } from 'zod';
import prisma from '../config/prisma';
import { publishSubmissionChange } from '../events/workflow-notifier';
import { extractBond, extractInvoice } from '../integrations/documents/extractor';
import { documentStore } from '../integrations/documents/postgres-store';
import { DocumentStoreError } from '../ports/document-store.port';
import { reviewBondDraft, reviewDraft } from '../validators/submission.validator';

const jobPayload = z.object({
  blobId: z.string().uuid(),
  sha256: z.string(),
  revision: z.number().int().positive(),
});
const maxAttempts = 3;

type Extraction = { fields: Record<string, unknown>; issues: string[]; failure?: string };

async function finish(job: OutboxMessage, revision: number, result: Extraction, isBond: boolean) {
  const status = result.failure ? 'EXTRACTION_FAILED' : result.issues.length ? 'REVIEW_REQUIRED' : 'READY_FOR_REVIEW';
  await prisma.$transaction(async (tx) => {
    const lease = await tx.outboxMessage.updateMany({
      where: { id: job.id, leaseToken: job.leaseToken, status: 'PROCESSING' },
      data: {
        status: result.failure ? 'FAILED' : 'COMPLETED',
        leaseToken: null,
        leaseUntil: null,
        lastErrorCode: result.failure ?? null,
      },
    });
    if (!lease.count) return;
    const updated = await tx.assetSubmission.updateMany({
      where: { id: job.subjectId, revision, status: 'UPLOADED' },
      data: {
        status,
        draftFields: result.fields as Prisma.InputJsonObject,
        reviewIssues: result.issues,
        revision: { increment: 1 },
      },
    });
    if (!updated.count) return;
    const submission = await tx.assetSubmission.findUniqueOrThrow({ where: { id: job.subjectId } });
    const participant = await tx.ledgerParticipant.findUnique({
      where: {
        channelId_participantId: {
          channelId: submission.channelId,
          participantId: submission.originatorParticipantId,
        },
      },
    });
    if (participant) {
      await tx.auditEvent.create({
        data: {
          actor: isBond ? 'bond-extractor' : 'invoice-extractor',
          organizationId: participant.organizationId,
          resourceType: 'AssetSubmission',
          resourceId: job.subjectId,
          action: isBond ? 'BOND_EXTRACTED' : 'INVOICE_EXTRACTED',
          outcome: status,
          note: result.failure ?? null,
        },
      });
    }
    await publishSubmissionChange(tx, {
      channelId: submission.channelId,
      originatorParticipantId: submission.originatorParticipantId,
      id: submission.id,
      revision: submission.revision,
      status,
    });
  });
}

function failure(code: string, isBond: boolean): Extraction {
  return { failure: code, fields: {}, issues: [code, ...(isBond ? reviewBondDraft({}) : reviewDraft({}))] };
}

export async function runExtraction(job: OutboxMessage): Promise<void> {
  const isBond = job.jobType === 'EXTRACT_BOND';
  const payload = jobPayload.safeParse(job.payload);
  if (!payload.success) {
    await finish(job, 1, failure('INVALID_EXTRACTION_JOB', isBond), isBond);
    return;
  }

  const { blobId, sha256, revision } = payload.data;
  let bytes: Buffer;
  try {
    bytes = await documentStore.get(blobId);
  } catch (err) {
    if (err instanceof DocumentStoreError && err.code === 'BLOB_CORRUPTED') {
      await finish(job, revision, failure('DOCUMENT_HASH_MISMATCH', isBond), isBond);
      return;
    }
    if (job.attempts >= maxAttempts) return finish(job, revision, failure('DOCUMENT_UNAVAILABLE', isBond), isBond);
    await prisma.outboxMessage.updateMany({
      where: { id: job.id, leaseToken: job.leaseToken, status: 'PROCESSING' },
      data: {
        status: 'PENDING',
        leaseToken: null,
        leaseUntil: null,
        lastErrorCode: 'DOCUMENT_UNAVAILABLE',
        nextAttemptAt: new Date(Date.now() + job.attempts * 5000),
      },
    });
    return;
  }
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) {
    await finish(job, revision, failure('DOCUMENT_HASH_MISMATCH', isBond), isBond);
    return;
  }

  let result: Extraction;
  try {
    result = isBond ? await extractBond(bytes) : await extractInvoice(bytes);
  } catch {
    result = failure('PDF_UNREADABLE', isBond);
  }
  await finish(job, revision, result, isBond);
}
