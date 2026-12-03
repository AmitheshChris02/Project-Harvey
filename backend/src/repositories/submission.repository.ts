import { Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import { INVOICE_TYPE_CODE } from '../config/rail';

const include = {
  versions: { select: { registeredAssetId: true }, orderBy: { version: 'desc' }, take: 1 },
  documents: {
    // Never select or include DocumentBlob.content here (D-23).
    select: { id: true, kind: true, fileName: true, contentType: true, sizeBytes: true, sha256: true },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.AssetSubmissionInclude;

export type Submission = Prisma.AssetSubmissionGetPayload<{ include: typeof include }>;
export type SubmissionScope = { channelId: string; originatorParticipantId: string };

export async function findSubmission(
  scope: SubmissionScope,
  id: string,
  tx: Prisma.TransactionClient | typeof prisma = prisma,
  assetTypeCode: string = INVOICE_TYPE_CODE,
): Promise<Submission | null> {
  return tx.assetSubmission.findFirst({ where: { ...scope, id, assetTypeCode }, include });
}

export async function listSubmissions(
  scope: SubmissionScope,
  after?: string,
  assetTypeCode: string = INVOICE_TYPE_CODE,
): Promise<Submission[]> {
  const cursor = after ? await findSubmission(scope, after, prisma, assetTypeCode) : null;
  const criteria = cursor ? {
    OR: [
      { createdAt: { lt: cursor.createdAt } },
      { createdAt: cursor.createdAt, id: { lt: cursor.id } },
    ],
  } : {};
  return prisma.assetSubmission.findMany({
    where: { ...scope, assetTypeCode, ...criteria },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 26,
    include,
  });
}
