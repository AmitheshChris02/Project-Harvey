import { Router } from 'express';
import { z } from 'zod';
import prisma from '../config/prisma';
import { CUSTODIAN_ID } from '../config/rail';
import { handle } from '../controllers/submission.controller';
import { computeSha256, documentStore } from '../integrations/documents/postgres-store';
import { authenticate } from '../middleware/authentication';
import { DocumentStoreError } from '../ports/document-store.port';
import { SubmissionError } from '../services/submission.service';
import type { AuthenticatedUser } from '../types';
import { createAuditEvent } from '../utils/audit';

const router = Router();
const uuid = z.string().uuid();

router.use(authenticate);

// Scoped off-ledger PDF access (D-25): restricted strictly to the originating participant
// on the submission's channel or the custodian verification desk (operations:verification).
router.get('/:id/content', async (req, res, next) => {
  try {
    const user = (req as typeof req & { user: AuthenticatedUser }).user;
    const parsedId = uuid.safeParse(req.params.id);
    if (!parsedId.success) {
      throw new SubmissionError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
    }

    const doc = await prisma.submissionDocument.findUnique({
      where: { id: parsedId.data },
      select: {
        id: true,
        blobId: true,
        fileName: true,
        contentType: true,
        sizeBytes: true,
        sha256: true,
        submission: {
          select: {
            id: true,
            channelId: true,
            originatorParticipantId: true,
          },
        },
      },
    });
    if (!doc) {
      throw new SubmissionError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
    }

    const participants = await prisma.ledgerParticipant.findMany({
      where: {
        channelId: doc.submission.channelId,
        organizationId: user.organizationId,
        admitted: true,
      },
      select: { participantId: true },
      take: 2,
    });
    const callerParticipantId = participants.length === 1 ? participants[0].participantId : null;
    const isOriginator = callerParticipantId === doc.submission.originatorParticipantId;
    const isCustodianVerifier = user.permissions.includes('operations:verification')
      && callerParticipantId === CUSTODIAN_ID;

    if (!isOriginator && !isCustodianVerifier) {
      await createAuditEvent(prisma, {
        actor: user.id,
        organizationId: user.organizationId,
        action: 'DOCUMENT_READ_DENIED',
        resourceType: 'SubmissionDocument',
        resourceId: doc.id,
        outcome: 'REJECTED',
      });
      throw new SubmissionError(
        403,
        'DOCUMENT_ACCESS_FORBIDDEN',
        'Only the originating participant or custodian verification desk may view this document',
      );
    }

    let bytes: Buffer;
    try {
      bytes = await documentStore.get(doc.blobId);
    } catch (err) {
      if (err instanceof DocumentStoreError) {
        throw new SubmissionError(500, err.code, err.message);
      }
      throw err;
    }

    if (computeSha256(bytes) !== doc.sha256) {
      throw new SubmissionError(500, 'DOCUMENT_HASH_MISMATCH', 'Stored document binary failed SHA-256 verification');
    }

    const safeFileName = doc.fileName.replace(/[^\w.\- ]/g, '_').replace(/"/g, '') || 'document.pdf';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('Content-Disposition', `inline; filename="${safeFileName}"`);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).end(bytes);
  } catch (error) {
    handle(error, res, next);
  }
});

export default router;
