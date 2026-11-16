import { z } from 'zod';
import { PaginationSchema } from './common.validator';

// ---------------------------------------------------------------------------
// Enums (mirrored from requirements glossary; stored as strings in Prisma)
// ---------------------------------------------------------------------------

const AssetTypeEnum = z.enum(['INVOICE', 'MUNICIPAL_BOND']);

const VerificationStatusEnum = z.enum(['PENDING', 'VERIFIED', 'DISPUTED', 'REJECTED']);

const LifecycleStatusEnum = z.enum(['DRAFT', 'ACTIVE', 'SETTLED', 'REDEEMED', 'CANCELLED']);

const PledgeStatusEnum = z.enum(['FREE', 'PLEDGED']);

// ---------------------------------------------------------------------------
// CreateAssetSchema
// Requirements: 1.1, 1.3
// ---------------------------------------------------------------------------

export const CreateAssetSchema = z
  .object({
    assetType: AssetTypeEnum,
    legalInstrumentType: z.string().min(1, 'legalInstrumentType is required'),
    faceValue: z.number().positive('faceValue must be greater than zero'),
    currency: z.string().min(1, 'currency is required'),
    issueDate: z.coerce.date(),
    dueDateOrMaturity: z.coerce.date(),
    obligorId: z.string().min(1, 'obligorId is required'),
  })
  .refine(
    (data) => data.dueDateOrMaturity >= data.issueDate,
    {
      message: 'dueDateOrMaturity must be on or after issueDate',
      path: ['dueDateOrMaturity'],
    },
  );

export type CreateAssetInput = z.infer<typeof CreateAssetSchema>;

// ---------------------------------------------------------------------------
// UploadDocumentSchema
// Requirements: 5.1
// ---------------------------------------------------------------------------

export const UploadDocumentSchema = z.object({
  name: z.string().min(1, 'name is required'),
  hash: z.string().min(1, 'hash is required'),
  storageKey: z.string().min(1, 'storageKey is required'),
  assetId: z.string().min(1, 'assetId is required'),
});

export type UploadDocumentInput = z.infer<typeof UploadDocumentSchema>;

// ---------------------------------------------------------------------------
// ListAssetsQuerySchema
// Requirements: 2.2
// ---------------------------------------------------------------------------

export const ListAssetsQuerySchema = PaginationSchema.extend({
  assetType: AssetTypeEnum.optional(),
  verificationStatus: VerificationStatusEnum.optional(),
  lifecycleStatus: LifecycleStatusEnum.optional(),
  pledgeStatus: PledgeStatusEnum.optional(),
  issuerOrOriginatorId: z.string().optional(),
});

export type ListAssetsQuery = z.infer<typeof ListAssetsQuerySchema>;
