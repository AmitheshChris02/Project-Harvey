// Asset intake (plan sections 5 and 7.1): upload → extract → review → submit → source check →
// supplier signature → RegisterAsset. Lookup happens before signing (decision D1) because the
// signed RegistrationStatement contains the verified reference.
import { Prisma, type AssetSubmission, type LedgerOperation, type SubmissionVersion } from '@prisma/client';
import { CUSTODIAN_PARTICIPANT_ID, EVIDENCE_FORMAT, ISSUER_KEY_ID, ISSUER_PARTICIPANT_ID, definitionFor } from '../config/ledger-catalog';
import type { AppConfig } from '../config/env';
import { attributesHash, claimFingerprint } from '../domain/claim';
import { bondSchedule, invoiceSchedule, validateSchedule } from '../domain/schedule.rules';
import { assertTransition, submissionActions } from '../domain/submission.state';
import { asset as assetCalls } from '../integrations/drunix/calls';
import type { PaymentSchedule, RegisterAssetRequest, RegistrationStatement, WriteResult } from '../integrations/drunix/types';
import { encodeGoBytes } from '../lib/canonical/go-json';
import { RegistrationStatementSpec } from '../lib/canonical/specs';
import { sha256Bytes, sha256Hex } from '../lib/crypto/digest';
import { toHttp, toJson, type Db, type Tx } from '../lib/db';
import { requireParticipant, type Actor } from '../lib/http/actor';
import { AppError, badRequest, conflict, notFound, unprocessable, type FieldIssue } from '../lib/http/errors';
import { newAssetId, uuid } from '../lib/ids';
import { isCurrency, isReference } from '../lib/ledger/patterns';
import { parseQuantity } from '../lib/money';
import { isDateOnly } from '../lib/time';
import type { ExtractorPort, StoragePort, VerifierPort } from '../ports/intake.ports';
import { enqueueJob } from '../repositories/outbox.repository';
import { recordTransition } from '../repositories/workflow-event.repository';
import type { ChallengeService, Approval } from './challenge.service';
import type { LedgerOperationService } from './ledger-operation.service';
import type { JobRegistry } from '../workers/runner';
import { createAuditEvent } from '../utils/audit';

export const EXTRACT_DOCUMENT = 'EXTRACT_DOCUMENT';
export const VERIFY_SOURCE = 'VERIFY_SOURCE';
export const RAIL_ORIGINATOR_DOMAIN = 'harvey.rail-originator.v1';

export type DraftFields = {
  documentNumber?: string;
  buyerParticipantId?: string;
  issueDate?: string;
  dueDate?: string;
  faceValueMinor?: string;
  currency?: string;
  financialYear?: string;
  documentType?: string;
  // Municipal bonds only: fixed supply, issue price and annual coupon in basis points.
  fixedUnits?: string;
  issueUnitPriceMinor?: string;
  couponBps?: string;
};

export const EDITABLE_FIELDS: Array<keyof DraftFields> = [
  'documentNumber', 'buyerParticipantId', 'issueDate', 'dueDate', 'faceValueMinor', 'currency', 'financialYear', 'documentType',
  'fixedUnits', 'issueUnitPriceMinor', 'couponBps',
];

export type BondFields = {
  isin: string;
  faceValueMinor: string;
  fixedUnits: string;
  issueUnitPriceMinor: string;
  currency: string;
  issueDate: string;
  maturityDate: string;
  couponBps: number;
};

type Deps = {
  db: Db;
  config: AppConfig;
  storage: StoragePort;
  extractor: ExtractorPort;
  verifier: VerifierPort;
  challenges: ChallengeService;
  ledgerOps: LedgerOperationService;
  jobs: JobRegistry;
};

const isPdf = (bytes: Buffer) => bytes.subarray(0, 5).toString('latin1') === '%PDF-';

export class SubmissionService {
  constructor(private readonly deps: Deps) {
    deps.jobs.register(EXTRACT_DOCUMENT, async (job) => {
      await this.runExtraction((job.payload as { submissionId: string }).submissionId, job.id);
      return { done: true };
    });
    deps.jobs.register(VERIFY_SOURCE, async (job) => this.runVerification((job.payload as { versionId: string }).versionId, job.id));
    deps.ledgerOps.onCommit('asset.registered', (tx, op, result, txId) => this.onRegistered(tx, op, result as WriteResult, txId));
    deps.ledgerOps.onReject('asset.registrationRejected', (tx, op, code) => this.onRegistrationRejected(tx, op, code));
  }

  private get db() {
    return this.deps.db;
  }

  // ------------------------------------------------------------------ queries and views

  async load(actor: Actor, submissionId: string): Promise<AssetSubmission> {
    const submission = await this.db.assetSubmission.findUnique({ where: { id: submissionId } });
    // Other organizations get 404 so submission IDs leak nothing.
    if (!submission || submission.supplierOrgId !== actor.organizationId) throw notFound('SUBMISSION_NOT_FOUND');
    return submission;
  }

  async view(submission: AssetSubmission) {
    const version = submission.currentVersionId
      ? await this.db.submissionVersion.findUnique({ where: { id: submission.currentVersionId } })
      : null;
    const attempts = version
      ? await this.db.verificationAttempt.findMany({ where: { submissionVersionId: version.id }, orderBy: { attemptNo: 'asc' } })
      : [];
    const operation = version ? await this.db.ledgerOperation.findUnique({ where: { id: version.operationId } }) : null;
    return toHttp({
      id: submission.id,
      submissionId: submission.id,
      assetTypeCode: submission.assetTypeCode,
      status: submission.status,
      revision: String(submission.draftRevision),
      reasonCode: submission.statusReasonCode ?? undefined,
      draftFields: submission.draftFields ?? {},
      reviewIssues: submission.reviewIssues ?? [],
      versionId: version?.id ?? null,
      assetId: submission.assetId ?? version?.assetId ?? null,
      verifiedReference: version?.verifiedReference ?? null,
      verification: attempts.map((a) => ({ attemptNo: a.attemptNo, status: a.status, reasonCode: a.reasonCode })),
      operationId: version?.operationId ?? null,
      operationStatus: operation?.status ?? null,
      statusUrl: `/api/submissions/${submission.id}`,
      eventsUrl: '/api/workflow-events',
      allowedActions: submissionActions(submission.status, submission.id),
    });
  }

  // ------------------------------------------------------------------ upload

  async upload(actor: Actor, file: { buffer: Buffer; originalname: string; mimetype: string; size: number } | undefined, assetTypeCode: 'INVOICE' | 'MUNICIPAL_BOND', draft?: DraftFields, requestId?: string) {
    requireParticipant(actor);
    if (!file) throw badRequest('FILE_REQUIRED', 'Attach the document as multipart field "file"');
    if (file.size === 0 || file.buffer.length === 0) throw badRequest('EMPTY_FILE', 'The uploaded file is empty');
    if (!isPdf(file.buffer)) throw new AppError('UNSUPPORTED_MEDIA_TYPE', 415, 'Only PDF documents are accepted');
    const digest = sha256Bytes(file.buffer);
    const existing = await this.db.submissionDocument.findUnique({
      where: { supplierOrgId_sha256: { supplierOrgId: actor.organizationId, sha256: digest } },
    });
    if (existing) return this.duplicate(actor, existing.submissionId, digest, requestId);

    const storageKey = `${actor.organizationId}/${digest.toString('hex')}.pdf`;
    await this.deps.storage.put(storageKey, file.buffer);
    try {
      const submission = await this.db.$transaction(async (tx) => {
        const created = await tx.assetSubmission.create({
          data: {
            assetTypeCode,
            supplierOrgId: actor.organizationId,
            submittedByUserId: actor.userId,
            status: assetTypeCode === 'INVOICE' ? 'UPLOADED' : 'REVIEW_REQUIRED',
            draftFields: draft ? toJson(draft) : undefined,
            createdBy: actor.userId,
            updatedBy: actor.userId,
          },
        });
        await tx.submissionDocument.create({
          data: {
            submissionId: created.id,
            supplierOrgId: actor.organizationId,
            storageKey,
            originalFilename: file.originalname.slice(0, 255),
            mediaType: 'application/pdf',
            sizeBytes: file.size,
            sha256: digest,
            createdBy: actor.userId,
            updatedBy: actor.userId,
          },
        });
        if (assetTypeCode === 'INVOICE') {
          await enqueueJob(tx, { jobType: EXTRACT_DOCUMENT, subjectId: created.id, dedupeKey: `extract:${created.id}`, payload: { submissionId: created.id } });
        } else {
          const issues = await this.validateDraft(tx, created, draft ?? {});
          await tx.assetSubmission.update({ where: { id: created.id }, data: { reviewIssues: toJson(issues) } });
        }
        await recordTransition(tx, {
          actor: actor.userId, organizationId: actor.organizationId, action: 'UPLOAD_DOCUMENT', resourceType: 'AssetSubmission',
          resourceId: created.id, resultingState: created.status, visibleTo: [actor.organizationId], requestId,
          submissionId: created.id, revision: '1',
        });
        return created;
      });
      return this.view(submission);
    } catch (error) {
      // A concurrent upload of the same bytes lost the unique-constraint race.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const winner = await this.db.submissionDocument.findUnique({
          where: { supplierOrgId_sha256: { supplierOrgId: actor.organizationId, sha256: digest } },
        });
        if (winner) return this.duplicate(actor, winner.submissionId, digest, requestId);
      }
      throw error;
    }
  }

  /** Bond intake: the offer document is stored; particulars come from the issuer's form, not extraction. */
  async uploadBond(actor: Actor, file: Parameters<SubmissionService['upload']>[1], fields: BondFields, requestId?: string) {
    return this.upload(actor, file, 'MUNICIPAL_BOND', {
      documentNumber: fields.isin,
      issueDate: fields.issueDate,
      dueDate: fields.maturityDate,
      faceValueMinor: fields.faceValueMinor,
      currency: fields.currency,
      documentType: 'OFFER_DOCUMENT',
      fixedUnits: fields.fixedUnits,
      issueUnitPriceMinor: fields.issueUnitPriceMinor,
      couponBps: String(fields.couponBps),
    }, requestId);
  }

  private async duplicate(actor: Actor, submissionId: string, digest: Buffer, requestId?: string): Promise<never> {
    await createAuditEvent(this.db, {
      actor: actor.userId, organizationId: actor.organizationId, action: 'DUPLICATE_UPLOAD', resourceType: 'AssetSubmission',
      resourceId: submissionId, outcome: 'REJECTED', reasonCode: 'DUPLICATE_DOCUMENT', requestId, note: digest.toString('hex'),
    });
    throw conflict('DUPLICATE_DOCUMENT', 'This exact document was already uploaded', { existingUrl: `/api/submissions/${submissionId}` });
  }

  // ------------------------------------------------------------------ extraction

  async runExtraction(submissionId: string, jobId?: string): Promise<void> {
    const submission = await this.db.assetSubmission.findUnique({ where: { id: submissionId }, include: { documents: true } });
    if (!submission || submission.status !== 'UPLOADED') return;
    const document = submission.documents[0];
    const bytes = await this.deps.storage.get(document.storageKey);
    if (!sha256Bytes(bytes).equals(Buffer.from(document.sha256))) throw new AppError('DOCUMENT_INTEGRITY', 500, 'Stored document digest mismatch');
    const extracted = await this.deps.extractor.extractInvoice(bytes);
    const supplierOrg = await this.db.organization.findUniqueOrThrow({ where: { id: submission.supplierOrgId } });
    const issues: FieldIssue[] = [...extracted.issues];
    const draft: DraftFields = {
      documentNumber: extracted.fields.documentNumber,
      issueDate: extracted.fields.issueDate,
      dueDate: extracted.fields.dueDate,
      faceValueMinor: extracted.fields.faceValueMinor,
      currency: extracted.fields.currency,
      financialYear: extracted.fields.financialYear,
      documentType: 'TAX_INVOICE',
    };
    if (extracted.fields.supplierName && extracted.fields.supplierName.toLowerCase() !== supplierOrg.name.toLowerCase()) {
      issues.push({ field: 'supplierName', code: 'SUPPLIER_MISMATCH' });
    }
    if (extracted.fields.buyerName) {
      const buyer = await this.db.organization.findFirst({
        where: { name: { equals: extracted.fields.buyerName, mode: 'insensitive' }, ledgerParticipantId: { not: null } },
      });
      if (buyer?.ledgerParticipantId) draft.buyerParticipantId = buyer.ledgerParticipantId;
      else issues.push({ field: 'buyerParticipantId', code: 'UNKNOWN_BUYER' });
    }
    await this.db.$transaction(async (tx) => {
      const all = dedupeIssues([...issues, ...(await this.validateDraft(tx, submission, draft))]);
      await tx.assetSubmission.update({
        where: { id: submission.id },
        data: { status: 'REVIEW_REQUIRED', draftFields: toJson(draft), reviewIssues: toJson(all), updatedBy: 'worker' },
      });
      await recordTransition(tx, {
        actor: 'worker', organizationId: submission.supplierOrgId, action: 'EXTRACT_FIELDS', resourceType: 'AssetSubmission',
        resourceId: submission.id, previousState: 'UPLOADED', resultingState: 'REVIEW_REQUIRED', visibleTo: [submission.supplierOrgId],
        submissionId: submission.id, jobId, revision: String(submission.draftRevision),
        payload: { issues: all.length, extractorVersion: extracted.extractorVersion },
      });
    });
  }

  /** Business validation of draft fields. Returns review issues (empty when ready to submit). */
  async validateDraft(tx: Tx | Db, submission: AssetSubmission, draft: DraftFields): Promise<FieldIssue[]> {
    const issues: FieldIssue[] = [];
    const supplier = await tx.organization.findUniqueOrThrow({ where: { id: submission.supplierOrgId } });
    if (!draft.documentNumber) issues.push({ field: 'documentNumber', code: 'MISSING_FIELD' });
    else if (!isReference(draft.documentNumber.replace(/\s+/g, ''))) issues.push({ field: 'documentNumber', code: 'INVALID_FORMAT' });
    for (const field of ['issueDate', 'dueDate'] as const) {
      if (!draft[field]) issues.push({ field, code: 'MISSING_FIELD' });
      else if (!isDateOnly(draft[field]!)) issues.push({ field, code: 'INVALID_DATE' });
    }
    if (draft.issueDate && draft.dueDate && isDateOnly(draft.issueDate) && isDateOnly(draft.dueDate) && draft.dueDate <= draft.issueDate) {
      issues.push({ field: 'dueDate', code: 'DUE_BEFORE_ISSUE' });
    }
    if (!draft.faceValueMinor) issues.push({ field: 'faceValueMinor', code: 'MISSING_FIELD' });
    else {
      try {
        parseQuantity(draft.faceValueMinor);
      } catch {
        issues.push({ field: 'faceValueMinor', code: 'INVALID_AMOUNT' });
      }
    }
    if (!draft.currency) issues.push({ field: 'currency', code: 'MISSING_FIELD' });
    else if (!isCurrency(draft.currency)) issues.push({ field: 'currency', code: 'INVALID_CURRENCY' });
    if (submission.assetTypeCode === 'INVOICE') {
      if (!draft.buyerParticipantId) issues.push({ field: 'buyerParticipantId', code: 'MISSING_FIELD' });
      else if (draft.buyerParticipantId === supplier.ledgerParticipantId) issues.push({ field: 'buyerParticipantId', code: 'BUYER_IS_SUPPLIER' });
      else {
        const buyer = await tx.organization.findUnique({ where: { ledgerParticipantId: draft.buyerParticipantId } });
        if (!buyer) issues.push({ field: 'buyerParticipantId', code: 'UNKNOWN_BUYER' });
      }
      if (!draft.financialYear || !/^\d{4}-\d{2}$/.test(draft.financialYear)) issues.push({ field: 'financialYear', code: 'INVALID_FINANCIAL_YEAR' });
    } else {
      const definition = definitionFor('MUNICIPAL_BOND')!;
      if (!draft.documentNumber || !/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(draft.documentNumber)) issues.push({ field: 'documentNumber', code: 'INVALID_ISIN' });
      try {
        const units = parseQuantity(draft.fixedUnits ?? '');
        if (units < BigInt(definition.workflow.minUnits) || units > BigInt(definition.workflow.maxUnits)) issues.push({ field: 'fixedUnits', code: 'SUPPLY_OUT_OF_RANGE' });
        if (draft.faceValueMinor && /^[1-9]\d*$/.test(draft.faceValueMinor) && BigInt(draft.faceValueMinor) % units !== 0n) {
          issues.push({ field: 'fixedUnits', code: 'INEXACT_UNIT_FACE_VALUE' });
        }
      } catch {
        issues.push({ field: 'fixedUnits', code: 'INVALID_QUANTITY' });
      }
      try {
        parseQuantity(draft.issueUnitPriceMinor ?? '');
      } catch {
        issues.push({ field: 'issueUnitPriceMinor', code: 'INVALID_AMOUNT' });
      }
      if (!/^\d{1,4}$/.test(draft.couponBps ?? '')) issues.push({ field: 'couponBps', code: 'INVALID_COUPON' });
    }
    return issues;
  }

  // ------------------------------------------------------------------ review

  async patchDraft(actor: Actor, submissionId: string, expectedRevision: number, fields: Record<string, unknown>, requestId?: string) {
    const submission = await this.load(actor, submissionId);
    if (!['REVIEW_REQUIRED', 'VERIFICATION_FAILED', 'MATCHED'].includes(submission.status)) {
      throw conflict('SUBMISSION_NOT_EDITABLE', `Drafts cannot be edited in state ${submission.status}`);
    }
    const disallowed = Object.keys(fields).filter((key) => !EDITABLE_FIELDS.includes(key as keyof DraftFields));
    if (disallowed.length) {
      throw unprocessable('FIELD_NOT_EDITABLE', 'Some fields cannot be edited', disallowed.map((field) => ({ field, code: 'FIELD_NOT_EDITABLE' })));
    }
    for (const [key, value] of Object.entries(fields)) {
      if (value !== null && typeof value !== 'string') throw unprocessable('INVALID_FIELD', `${key} must be a string`, [{ field: key, code: 'INVALID_TYPE' }]);
    }
    const draft = { ...((submission.draftFields ?? {}) as DraftFields), ...(fields as DraftFields) };
    const updated = await this.db.$transaction(async (tx) => {
      // Optimistic concurrency: the revision guard makes simultaneous edits fail with 409.
      const result = await tx.assetSubmission.updateMany({
        where: { id: submission.id, draftRevision: expectedRevision },
        data: { draftRevision: { increment: 1 }, draftFields: toJson(draft), status: 'REVIEW_REQUIRED', statusReasonCode: null, updatedBy: actor.userId },
      });
      if (result.count !== 1) throw conflict('STALE_REVISION', 'The draft changed; reload and retry');
      const fresh = await tx.assetSubmission.findUniqueOrThrow({ where: { id: submission.id } });
      const issues = await this.validateDraft(tx, fresh, draft);
      await tx.assetSubmission.update({ where: { id: submission.id }, data: { reviewIssues: toJson(issues) } });
      await this.deps.challenges.invalidate(tx, 'AssetSubmission', submission.id);
      await recordTransition(tx, {
        actor: actor.userId, organizationId: actor.organizationId, action: 'EDIT_DRAFT', resourceType: 'AssetSubmission',
        resourceId: submission.id, previousState: submission.status, resultingState: 'REVIEW_REQUIRED', visibleTo: [actor.organizationId],
        submissionId: submission.id, requestId, revision: String(fresh.draftRevision),
      });
      return tx.assetSubmission.findUniqueOrThrow({ where: { id: submission.id } });
    });
    return this.view(updated);
  }

  async submit(actor: Actor, submissionId: string, expectedRevision: number, requestId?: string) {
    const submission = await this.load(actor, submissionId);
    if (submission.status !== 'REVIEW_REQUIRED') throw conflict('SUBMISSION_NOT_READY', `Cannot submit in state ${submission.status}`);
    if (submission.draftRevision !== expectedRevision) throw conflict('STALE_REVISION', 'The draft changed; reload and retry');
    const draft = (submission.draftFields ?? {}) as DraftFields;
    const issues = await this.validateDraft(this.db, submission, draft);
    if (issues.length) throw unprocessable('REVIEW_ISSUES_OPEN', 'Resolve review issues before submitting', issues);
    const participantId = requireParticipant(actor);
    const definition = definitionFor(submission.assetTypeCode);
    if (!definition) throw unprocessable('UNSUPPORTED_ASSET_TYPE');
    const fingerprint = claimFingerprint({
      assetTypeCode: submission.assetTypeCode,
      supplierParticipantId: participantId,
      documentNumber: draft.documentNumber!,
      financialYear: draft.financialYear,
    });
    const document = await this.db.submissionDocument.findFirstOrThrow({ where: { submissionId: submission.id } });
    const prefix = submission.assetTypeCode === 'INVOICE' ? 'INV' : 'MUN';
    const assetId = submission.assetId ?? newAssetId(prefix, Number(draft.issueDate!.slice(0, 4)));
    const attributes: Record<string, unknown> = { ...draft, supplierParticipantId: participantId, documentSha256: Buffer.from(document.sha256).toString('hex') };
    if (submission.assetTypeCode === 'MUNICIPAL_BOND') {
      // The issuer is also the payer of coupons and principal (counterparty is empty on the ledger).
      attributes.scheduleJson = JSON.stringify(bondSchedule({
        assetId, payerId: participantId, agentId: CUSTODIAN_PARTICIPANT_ID, issueDate: draft.issueDate!,
        maturityDate: draft.dueDate!, faceValueMinor: draft.faceValueMinor!, couponBps: Number(draft.couponBps),
      }));
    }
    try {
      const updated = await this.db.$transaction(async (tx) => {
        const claim = await tx.claimIdentity.findUnique({
          where: { assetTypeCode_claimFingerprint: { assetTypeCode: submission.assetTypeCode, claimFingerprint: fingerprint } },
        });
        if (claim && claim.submissionId !== submission.id) {
          throw conflict('CLAIM_ALREADY_SUBMITTED', 'This invoice was already submitted', { existingUrl: `/api/submissions/${claim.submissionId}` });
        }
        if (!claim) {
          await tx.claimIdentity.create({
            data: { assetTypeCode: submission.assetTypeCode, claimFingerprint: fingerprint, submissionId: submission.id, createdBy: actor.userId },
          });
        }
        const previous = await tx.submissionVersion.count({ where: { submissionId: submission.id } });
        const version = await tx.submissionVersion.create({
          data: {
            submissionId: submission.id,
            version: previous + 1,
            documentId: document.id,
            definitionVersion: definition.version,
            supplierOrgId: submission.supplierOrgId,
            buyerOrgId: draft.buyerParticipantId ?? null,
            documentNumber: draft.documentNumber!,
            financialYear: draft.financialYear ?? null,
            documentType: draft.documentType ?? (submission.assetTypeCode === 'INVOICE' ? 'TAX_INVOICE' : 'OFFER_DOCUMENT'),
            issueDate: draft.issueDate!,
            dueDate: draft.dueDate!,
            faceValueMinor: parseQuantity(draft.faceValueMinor!),
            currency: draft.currency!,
            attributes: toJson(attributes),
            claimFingerprint: fingerprint,
            attributesHash: attributesHash(attributes),
            assetId,
            operationId: uuid(),
            createdBy: actor.userId,
            updatedBy: actor.userId,
          },
        });
        await tx.assetSubmission.update({
          where: { id: submission.id },
          data: { status: 'VERIFICATION_QUEUED', currentVersionId: version.id, statusReasonCode: null, updatedBy: actor.userId },
        });
        await enqueueJob(tx, { jobType: VERIFY_SOURCE, subjectId: version.id, dedupeKey: `verify:${version.id}`, payload: { versionId: version.id }, maxAttempts: this.deps.config.VERIFY_MAX_ATTEMPTS + 2 });
        await recordTransition(tx, {
          actor: actor.userId, organizationId: actor.organizationId, action: 'SUBMIT_FOR_VERIFICATION', resourceType: 'AssetSubmission',
          resourceId: submission.id, previousState: submission.status, resultingState: 'VERIFICATION_QUEUED', visibleTo: [actor.organizationId],
          submissionId: submission.id, submissionVersionId: version.id, requestId, revision: String(submission.draftRevision),
        });
        return tx.assetSubmission.findUniqueOrThrow({ where: { id: submission.id } });
      });
      return this.view(updated);
    } catch (error) {
      if (error instanceof AppError && error.code === 'CLAIM_ALREADY_SUBMITTED') {
        await this.db.assetSubmission.update({
          where: { id: submission.id },
          data: { reviewIssues: toJson([{ field: 'documentNumber', code: 'CLAIM_ALREADY_SUBMITTED' }]) },
        });
      }
      throw error;
    }
  }

  async withdraw(actor: Actor, submissionId: string, reasonCode: string, requestId?: string) {
    const submission = await this.load(actor, submissionId);
    assertTransition(submission.status, 'WITHDRAWN');
    const updated = await this.db.$transaction(async (tx) => {
      await tx.assetSubmission.update({ where: { id: submission.id }, data: { status: 'WITHDRAWN', statusReasonCode: reasonCode, updatedBy: actor.userId } });
      await tx.claimIdentity.deleteMany({ where: { submissionId: submission.id } });
      await this.deps.challenges.invalidate(tx, 'AssetSubmission', submission.id);
      await recordTransition(tx, {
        actor: actor.userId, organizationId: actor.organizationId, action: 'WITHDRAW_SUBMISSION', resourceType: 'AssetSubmission',
        resourceId: submission.id, previousState: submission.status, resultingState: 'WITHDRAWN', reasonCode, visibleTo: [actor.organizationId],
        submissionId: submission.id, requestId,
      });
      return tx.assetSubmission.findUniqueOrThrow({ where: { id: submission.id } });
    });
    return this.view(updated);
  }

  // ------------------------------------------------------------------ source verification

  /** Builds the RegistrationStatement for a version. Hash of the issuer envelope is left empty. */
  async buildStatement(version: SubmissionVersion, verifiedReference: string): Promise<{ statement: RegistrationStatement; bytes: Buffer }> {
    const submission = await this.db.assetSubmission.findUniqueOrThrow({ where: { id: version.submissionId } });
    const supplier = await this.db.organization.findUniqueOrThrow({ where: { id: submission.supplierOrgId } });
    const document = await this.db.submissionDocument.findUniqueOrThrow({ where: { id: version.documentId } });
    const definition = definitionFor(submission.assetTypeCode)!;
    const attributes = version.attributes as Record<string, string>;
    const request: RegisterAssetRequest = {
      operationId: version.operationId,
      assetId: version.assetId,
      assetTypeCode: submission.assetTypeCode,
      definitionVersion: version.definitionVersion,
      submissionVersionId: version.id,
      originatorOrgId: supplier.ledgerParticipantId!,
      counterpartyOrgId: version.buyerOrgId ?? '',
      claimFingerprint: Buffer.from(version.claimFingerprint).toString('hex'),
      documentHash: Buffer.from(document.sha256).toString('hex'),
      attributesHash: Buffer.from(version.attributesHash).toString('hex'),
      faceValueMinor: version.faceValueMinor.toString(),
      currency: version.currency,
      issueDate: version.issueDate,
      maturityDate: version.dueDate,
      sourceEvidence: { issuerId: ISSUER_PARTICIPANT_ID, keyId: ISSUER_KEY_ID, format: EVIDENCE_FORMAT, hash: '' },
    };
    let schedule: PaymentSchedule;
    if (submission.assetTypeCode === 'INVOICE') {
      schedule = invoiceSchedule({
        assetId: version.assetId, payerId: request.counterpartyOrgId, agentId: CUSTODIAN_PARTICIPANT_ID,
        issueDate: request.issueDate, dueDate: request.maturityDate, faceValueMinor: request.faceValueMinor,
      });
    } else {
      schedule = JSON.parse(attributes.scheduleJson ?? 'null') as PaymentSchedule;
    }
    const scheduleError = validateSchedule(schedule, request);
    if (scheduleError) throw unprocessable(scheduleError, 'Payment schedule is not valid for this asset');
    const statement: RegistrationStatement = {
      schedule,
      channelId: this.deps.config.DRUNIX_CHANNEL,
      request,
      claimNamespace: definition.claimNamespace,
      verifiedReference,
      fixedUnits: attributes.fixedUnits ?? '',
      issueUnitPriceMinor: attributes.issueUnitPriceMinor ?? '',
    };
    return { statement, bytes: encodeGoBytes(RegistrationStatementSpec, statement) };
  }

  async runVerification(versionId: string, jobId: string): Promise<{ done: true } | { done: false; code: string; message: string; retryAfterMs?: number }> {
    const version = await this.db.submissionVersion.findUnique({ where: { id: versionId } });
    if (!version) return { done: true };
    const submission = await this.db.assetSubmission.findUniqueOrThrow({ where: { id: version.submissionId } });
    // A late reply for a superseded version must not advance the current submission.
    if (submission.currentVersionId !== version.id || !['VERIFICATION_QUEUED', 'VERIFYING', 'VERIFICATION_RETRY'].includes(submission.status)) {
      return { done: true };
    }
    const supplier = await this.db.organization.findUniqueOrThrow({ where: { id: submission.supplierOrgId } });
    const attemptNo = (await this.db.verificationAttempt.count({ where: { submissionVersionId: version.id } })) + 1;
    const startedAt = new Date();
    const request = {
      assetTypeCode: submission.assetTypeCode,
      attemptNo,
      supplierParticipantId: supplier.ledgerParticipantId!,
      documentNumber: version.documentNumber,
      financialYear: version.financialYear,
      faceValueMinor: version.faceValueMinor.toString(),
      currency: version.currency,
    };
    await this.db.assetSubmission.update({ where: { id: submission.id }, data: { status: 'VERIFYING' } });

    let outcome: { status: 'MATCH'; reference: string; envelope: Buffer; issuerId: string; keyId: string; format: string; simulated: boolean; bytes: Buffer }
      | { status: 'MISMATCH' | 'UNAVAILABLE'; reasonCode: string; field?: string };
    const lookup = await this.deps.verifier.lookupReference(request);
    if (lookup.status !== 'FOUND') {
      outcome = lookup.status === 'MISMATCH'
        ? { status: 'MISMATCH', reasonCode: lookup.reasonCode, field: lookup.field }
        : { status: 'UNAVAILABLE', reasonCode: lookup.reasonCode };
    } else {
      const { bytes } = await this.buildStatement(version, lookup.verifiedReference);
      const attested = await this.deps.verifier.attest({ ...request, statementBytes: bytes });
      outcome = attested.status === 'MATCH'
        ? { status: 'MATCH', reference: lookup.verifiedReference, envelope: attested.envelope, issuerId: attested.issuerId, keyId: attested.keyId, format: attested.format, simulated: attested.isSimulated, bytes }
        : attested.status === 'MISMATCH'
          ? { status: 'MISMATCH', reasonCode: attested.reasonCode, field: attested.field }
          : { status: 'UNAVAILABLE', reasonCode: attested.reasonCode };
    }

    const exhausted = outcome.status === 'UNAVAILABLE' && attemptNo >= this.deps.config.VERIFY_MAX_ATTEMPTS;
    const next = outcome.status === 'MATCH' ? 'MATCHED' : outcome.status === 'MISMATCH' ? 'REVIEW_REQUIRED' : exhausted ? 'VERIFICATION_FAILED' : 'VERIFICATION_RETRY';
    await this.db.$transaction(async (tx) => {
      let evidenceId: string | undefined;
      if (outcome.status === 'MATCH') {
        const evidence = await tx.signedEvidence.create({
          data: {
            submissionVersionId: version.id, kind: 'SOURCE_STATEMENT', issuerId: outcome.issuerId, keyId: outcome.keyId, format: outcome.format,
            payload: outcome.envelope, payloadSha256: sha256Bytes(outcome.envelope), isSimulated: outcome.simulated, createdBy: 'worker',
          },
        });
        evidenceId = evidence.id;
        await tx.submissionVersion.update({
          where: { id: version.id },
          data: { statementBytes: outcome.bytes, verifiedReference: outcome.reference, issuerEnvelope: outcome.envelope, updatedBy: 'worker' },
        });
      }
      await tx.verificationAttempt.create({
        data: {
          submissionVersionId: version.id, jobId, attemptNo, status: outcome.status,
          reasonCode: outcome.status === 'MATCH' ? null : outcome.reasonCode, evidenceId, startedAt, finishedAt: new Date(), createdBy: 'worker',
        },
      });
      const reviewIssues = outcome.status === 'MISMATCH' ? [{ field: outcome.field ?? 'documentNumber', code: outcome.reasonCode }] : undefined;
      await tx.assetSubmission.update({
        where: { id: submission.id },
        data: {
          status: next,
          statusReasonCode: outcome.status === 'MATCH' ? null : outcome.reasonCode,
          ...(reviewIssues ? { reviewIssues: toJson(reviewIssues) } : {}),
          updatedBy: 'worker',
        },
      });
      await recordTransition(tx, {
        actor: 'worker', organizationId: submission.supplierOrgId, action: 'VERIFY_SOURCE', resourceType: 'AssetSubmission',
        resourceId: submission.id, previousState: submission.status, resultingState: next,
        reasonCode: outcome.status === 'MATCH' ? null : outcome.reasonCode, visibleTo: [submission.supplierOrgId],
        submissionId: submission.id, submissionVersionId: version.id, jobId, outcome: outcome.status,
      });
    });
    if (next === 'VERIFICATION_RETRY') return { done: false, code: 'SOURCE_UNAVAILABLE', message: outcome.status === 'UNAVAILABLE' ? outcome.reasonCode : '', retryAfterMs: 2000 * attemptNo };
    return { done: true };
  }

  // ------------------------------------------------------------------ signing and registration

  async createChallenge(actor: Actor, submissionId: string) {
    const submission = await this.load(actor, submissionId);
    if (submission.status !== 'MATCHED') throw conflict('SUBMISSION_NOT_MATCHED', 'The source check must pass before signing');
    const version = await this.db.submissionVersion.findUniqueOrThrow({ where: { id: submission.currentVersionId! } });
    const participantId = requireParticipant(actor);
    const keyId = await this.deps.challenges.keyFor(actor, participantId);
    const statement = JSON.parse(Buffer.from(version.statementBytes!).toString('utf8')) as RegistrationStatement;
    return this.deps.challenges.create(this.db, {
      actor, participantId, keyId, domain: RAIL_ORIGINATOR_DOMAIN, payload: Buffer.from(version.statementBytes!),
      purpose: 'REGISTRATION', subjectType: 'AssetSubmission', subjectId: submission.id, context: { versionId: version.id },
      display: {
        assetId: version.assetId, documentNumber: version.documentNumber, faceValueMinor: version.faceValueMinor.toString(),
        currency: version.currency, issueDate: version.issueDate, maturityDate: version.dueDate,
        counterparty: version.buyerOrgId, verifiedReference: version.verifiedReference, schedule: statement.schedule,
      },
    });
  }

  async attest(actor: Actor, submissionId: string, approval: Approval, requestId?: string) {
    const submission = await this.load(actor, submissionId);
    if (submission.status !== 'MATCHED') throw conflict('SUBMISSION_NOT_MATCHED', `Cannot sign in state ${submission.status}`);
    const { challenge, signatureBase64 } = await this.deps.challenges.verify(actor, approval, {
      subjectType: 'AssetSubmission', subjectId: submission.id, purpose: 'REGISTRATION',
    });
    const version = await this.db.submissionVersion.findUniqueOrThrow({ where: { id: submission.currentVersionId! } });
    if (!Buffer.from(challenge.payload).equals(Buffer.from(version.statementBytes!))) {
      throw conflict('CHALLENGE_STALE', 'The statement changed; request a new challenge');
    }
    const statement = JSON.parse(Buffer.from(version.statementBytes!).toString('utf8')) as RegistrationStatement;
    const envelope = Buffer.from(version.issuerEnvelope!);
    const request: RegisterAssetRequest = { ...statement.request, sourceEvidence: { ...statement.request.sourceEvidence, hash: sha256Hex(envelope) } };
    const call = assetCalls.register(request, {
      supplierApproval: { keyId: challenge.keyId, signatureBase64 },
      signedSubmissionBase64: Buffer.from(version.statementBytes!).toString('base64'),
      issuerSignedEvidenceBase64: envelope.toString('base64'),
    });
    await this.db.$transaction(async (tx) => {
      await this.deps.challenges.consume(tx, challenge.id, signatureBase64);
      await tx.submissionVersion.update({
        where: { id: version.id },
        data: { supplierKeyId: challenge.keyId, supplierSignature: Buffer.from(signatureBase64, 'base64'), signedAt: new Date(), updatedBy: actor.userId },
      });
      await tx.assetSubmission.update({ where: { id: submission.id }, data: { status: 'REGISTRATION_PENDING', assetId: version.assetId, updatedBy: actor.userId } });
      await this.deps.ledgerOps.enqueue(tx, {
        id: version.operationId,
        call: { identity: 'relay', ...call },
        subjectType: 'AssetSubmission',
        subjectId: submission.id,
        onCommit: 'asset.registered',
        onReject: 'asset.registrationRejected',
        context: { submissionId: submission.id, versionId: version.id, actorUserId: actor.userId },
        createdBy: actor.userId,
      });
      await recordTransition(tx, {
        actor: actor.userId, organizationId: actor.organizationId, action: 'SIGN_REGISTRATION', resourceType: 'AssetSubmission',
        resourceId: submission.id, previousState: 'MATCHED', resultingState: 'REGISTRATION_PENDING', visibleTo: [actor.organizationId],
        submissionId: submission.id, submissionVersionId: version.id, requestId,
      });
    });
    return { operationId: version.operationId, status: 'PENDING', statusUrl: `/api/operations/${version.operationId}`, submissionUrl: `/api/submissions/${submission.id}` };
  }

  private async onRegistered(tx: Tx, op: LedgerOperation, result: WriteResult, txId: string): Promise<void> {
    const { submissionId, versionId } = op.context as { submissionId: string; versionId: string };
    const submission = await tx.assetSubmission.findUniqueOrThrow({ where: { id: submissionId } });
    const version = await tx.submissionVersion.findUniqueOrThrow({ where: { id: versionId } });
    const statement = JSON.parse(Buffer.from(version.statementBytes!).toString('utf8')) as RegistrationStatement;
    const supplier = await tx.organization.findUniqueOrThrow({ where: { id: submission.supplierOrgId } });
    const counterparty = version.buyerOrgId ? await tx.organization.findUnique({ where: { ledgerParticipantId: version.buyerOrgId } }) : null;
    const document = await tx.submissionDocument.findUniqueOrThrow({ where: { id: version.documentId } });
    const isInvoice = submission.assetTypeCode === 'INVOICE';
    const faceRupees = new Prisma.Decimal(version.faceValueMinor.toString()).div(100);
    await tx.asset.create({
      data: {
        assetId: version.assetId,
        assetType: isInvoice ? 'INVOICE' : 'MUNICIPAL_BOND',
        legalInstrumentType: isInvoice ? 'Trade receivable' : 'Municipal debt security',
        faceValue: faceRupees,
        currency: version.currency,
        issueDate: new Date(`${version.issueDate}T00:00:00Z`),
        dueDateOrMaturity: new Date(`${version.dueDate}T00:00:00Z`),
        verificationStatus: 'PENDING',
        pledgeStatus: 'FREE',
        lifecycleStatus: 'REGISTERED',
        transferRestrictions: [],
        issuerOrOriginatorId: supplier.id,
        obligorId: counterparty?.id ?? supplier.id,
        currentOwnerId: supplier.id,
        ledgerTxId: txId,
        ledgerState: 'COMMITTED',
        chainState: result.state,
        ledgerVersion: BigInt(result.ledgerVersion),
        definitionVersion: version.definitionVersion,
        submissionVersionId: version.id,
        claimFingerprint: version.claimFingerprint,
        documentHash: document.sha256,
        faceValueMinor: version.faceValueMinor,
        fixedUnits: statement.fixedUnits ? BigInt(statement.fixedUnits) : null,
        issueUnitPriceMinor: statement.issueUnitPriceMinor ? BigInt(statement.issueUnitPriceMinor) : null,
        verifiedReference: statement.verifiedReference,
        claimNamespace: statement.claimNamespace,
        schedule: statement.schedule ? toJson(statement.schedule) : undefined,
        originatorParticipantId: supplier.ledgerParticipantId,
        counterpartyParticipantId: version.buyerOrgId,
        documents: { create: { name: document.originalFilename, hash: Buffer.from(document.sha256).toString('hex'), storageKey: document.storageKey, uploader: submission.submittedByUserId } },
        ...(isInvoice && counterparty
          ? {
              invoiceDetails: {
                create: {
                  invoiceNumber: version.documentNumber, supplierId: supplier.id, buyerId: counterparty.id, deliveryReference: '',
                  paymentTerms: Math.round((Date.parse(version.dueDate) - Date.parse(version.issueDate)) / 86_400_000),
                },
              },
            }
          : {}),
      },
    });
    for (const payment of statement.schedule?.payments ?? []) {
      await tx.scheduledPaymentProjection.create({
        data: {
          assetId: version.assetId, paymentId: payment.id, kind: payment.kind, recordDate: payment.recordDate, dueDate: payment.dueDate,
          amountMinor: BigInt(payment.amountMinor), outstandingMinor: BigInt(payment.amountMinor), status: 'SCHEDULED',
        },
      });
    }
    await tx.assetSubmission.update({ where: { id: submission.id }, data: { status: 'REGISTERED', assetId: version.assetId, updatedBy: 'worker' } });
    const visibleTo = [supplier.id, ...(counterparty ? [counterparty.id] : [])];
    await recordTransition(tx, {
      actor: 'ledger', organizationId: supplier.id, action: 'REGISTER_ASSET', resourceType: 'AssetSubmission', resourceId: submission.id,
      previousState: 'REGISTRATION_PENDING', resultingState: 'REGISTERED', visibleTo, submissionId: submission.id,
      submissionVersionId: version.id, ledgerTxId: txId,
    });
    await recordTransition(tx, {
      actor: 'ledger', organizationId: supplier.id, action: 'ASSET_REGISTERED', resourceType: 'Asset', resourceId: version.assetId,
      resultingState: result.state, visibleTo, ledgerTxId: txId, revision: result.ledgerVersion,
    });
  }

  private async onRegistrationRejected(tx: Tx, op: LedgerOperation, code: string): Promise<void> {
    const { submissionId } = op.context as { submissionId: string };
    const submission = await tx.assetSubmission.update({
      where: { id: submissionId },
      data: { status: 'REGISTRATION_REJECTED', statusReasonCode: code, assetId: null, updatedBy: 'worker' },
    });
    await recordTransition(tx, {
      actor: 'ledger', organizationId: submission.supplierOrgId, action: 'REGISTER_ASSET', resourceType: 'AssetSubmission',
      resourceId: submissionId, previousState: 'REGISTRATION_PENDING', resultingState: 'REGISTRATION_REJECTED', reasonCode: code,
      visibleTo: [submission.supplierOrgId], submissionId, outcome: 'REJECTED',
    });
  }
}

function dedupeIssues(issues: FieldIssue[]): FieldIssue[] {
  const seen = new Set<string>();
  return issues.filter((issue) => {
    const key = `${issue.field}:${issue.code}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
