import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import prisma from '../config/prisma';
import { BOND_TYPE_CODE } from '../config/rail';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';
import { handle } from '../controllers/submission.controller';
import { originatorScope, SubmissionError } from '../services/submission.service';
import { signAsParticipant } from '../services/participant-signer.service';
import { attestFixture } from '../integrations/verification/fixture-verifier.adapter';
import { encodeGoBytes } from '../lib/canonical/go-json';
import { RegistrationStatementSpec } from '../lib/canonical/specs';
import { sha256Hex } from '../lib/crypto/digest';
import type { AuthenticatedUser } from '../types';

const router = Router();
const inputSchema = z.object({
  issuanceReference: z.string().trim().min(1).max(100).regex(/^[A-Z0-9][A-Z0-9-]*$/),
  documentHash: z.string().regex(/^[a-f0-9]{64}$/),
  faceValueMinor: z.string().regex(/^[1-9]\d{0,18}$/).refine(n => BigInt(n) <= 9223372036854775807n),
  currency: z.literal('INR'), issueDate: z.string().date(), maturityDate: z.string().date(),
  definitionVersion: z.number().int().positive().max(2147483647),
}).strict().refine(f => f.issueDate < f.maturityDate, 'Maturity must follow the issue date');

router.use(authenticate, authorize('bonds:issue'));
router.post('/', async (req, res, next) => {
  try {
    const user = (req as typeof req & { user: AuthenticatedUser }).user;
    const { channelId, originatorParticipantId } = await originatorScope(user);
    const fields = inputSchema.parse(req.body);
    if (process.env.HARVEY_FIXTURE_VERIFIER !== 'true') throw new SubmissionError(503, 'VERIFIER_UNAVAILABLE', 'Enable the development verifier');
    const id = randomUUID(), assetId = 'bond-' + id, operationId = 'register-' + id;
    const attributesHash = sha256Hex(JSON.stringify(fields));
    const claimFingerprint = sha256Hex(fields.issuanceReference);
    const format = 'HARVEY_RAIL_STATEMENT_V1';
    const request = { operationId, assetId, assetTypeCode: BOND_TYPE_CODE, definitionVersion: fields.definitionVersion,
      submissionVersionId: id, originatorOrgId: originatorParticipantId, counterpartyOrgId: '', claimFingerprint,
      documentHash: fields.documentHash, attributesHash, faceValueMinor: fields.faceValueMinor, currency: fields.currency,
      issueDate: fields.issueDate, maturityDate: fields.maturityDate,
      sourceEvidence: { issuerId: 'demo-verifier', keyId: 'demo-issuer', format, hash: '' } };
    const signedStatement = encodeGoBytes(RegistrationStatementSpec, { channelId, request, claimNamespace: 'SEBI_ISIN',
      verifiedReference: fields.issuanceReference, fixedUnits: '', issueUnitPriceMinor: '' });
    const envelope = await attestFixture(signedStatement);
    const approval = await signAsParticipant(channelId, originatorParticipantId, 'harvey.rail-originator.v1', signedStatement);
    const submission = await prisma.$transaction(async tx => {
      const row = await tx.assetSubmission.create({ data: { assetTypeCode: BOND_TYPE_CODE, channelId, originatorParticipantId,
        status: 'REGISTRATION_PENDING', draftFields: fields } });
      await tx.submissionVersion.create({ data: { id, submissionId: row.id, version: 1, definitionVersion: fields.definitionVersion,
        reviewedFields: fields, documentHash: fields.documentHash, attributesHash, claimFingerprint, claimNamespace: 'SEBI_ISIN',
        verifiedReference: fields.issuanceReference, signedStatement, createdBy: user.id, evidence: { create: [
          { kind: 'ISSUER_ENVELOPE', issuerId: 'demo-verifier', keyId: 'demo-issuer', format, payloadHash: sha256Hex(envelope), payload: envelope },
          { kind: 'ORIGINATOR_APPROVAL', issuerId: originatorParticipantId, keyId: approval.keyId, format,
            payloadHash: sha256Hex(signedStatement), signature: Buffer.from(approval.signatureBase64, 'base64') },
        ] } } });
      await tx.businessTransaction.create({ data: { id: operationId, type: 'REGISTER_ASSET', assetId, reference: operationId,
        idempotencyKey: operationId, subjectType: 'AssetSubmission', subjectId: row.id, counterparties: [user.organizationId] } });
      await tx.outboxMessage.create({ data: { jobType: 'REGISTER_BOND', dedupeKey: operationId, subjectId: row.id,
        payload: { versionId: id, organizationId: user.organizationId, userId: user.id } } });
      await tx.auditEvent.create({ data: { actor: user.id, organizationId: user.organizationId, action: 'BOND_REGISTRATION_QUEUED',
        resourceType: 'AssetSubmission', resourceId: row.id, outcome: 'ACCEPTED' } });
      return row;
    });
    const statusUrl = '/api/bonds/submissions/' + submission.id;
    res.location(statusUrl).status(202).json({ submissionId: submission.id, assetId, operationId, status: submission.status, statusUrl });
  } catch (error) { handle(error, res, next); }
});

router.get('/', async (req, res, next) => {
  try {
    const scope = await originatorScope((req as typeof req & { user: AuthenticatedUser }).user);
    const rows = await prisma.assetSubmission.findMany({
      where: { ...scope, assetTypeCode: BOND_TYPE_CODE },
      orderBy: { createdAt: 'desc' }, take: 100,
      select: { id: true, status: true, reviewIssues: true, draftFields: true, createdAt: true,
        versions: { select: { registeredAssetId: true }, orderBy: { version: 'desc' }, take: 1 } },
    });
    res.json({ items: rows.map((r) => ({
      id: r.id, status: r.status, reviewIssues: r.reviewIssues, draftFields: r.draftFields,
      createdAt: r.createdAt.toISOString(), assetId: r.versions[0]?.registeredAssetId ?? null,
    })) });
  } catch (error) { handle(error, res, next); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const scope = await originatorScope((req as typeof req & { user: AuthenticatedUser }).user);
    const row = await prisma.assetSubmission.findFirst({ where: { ...scope, id: req.params.id, assetTypeCode: BOND_TYPE_CODE },
      select: { status: true, reviewIssues: true, versions: { select: { registeredAssetId: true } } } });
    if (!row) throw new SubmissionError(404, 'SUBMISSION_NOT_FOUND', 'Bond submission not found');
    res.json({ status: row.status, reviewIssues: row.reviewIssues, assetId: row.versions[0]?.registeredAssetId ?? null });
  } catch (error) { handle(error, res, next); }
});
export default router;
