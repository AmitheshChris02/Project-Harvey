import { Prisma } from '@prisma/client';
import prisma from '../config/prisma';

const include = {
  versions: { select: { registeredAssetId: true }, orderBy: { version: 'desc' }, take: 1 },
  documents: {
    select: { id: true, fileName: true, contentType: true, sizeBytes: true, sha256: true },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.AssetSubmissionInclude;

export type Submission = Prisma.AssetSubmissionGetPayload<{ include: typeof include }>;
export type SubmissionScope = { channelId: string; originatorParticipantId: string };

export async function findSubmission(scope: SubmissionScope, id: string, tx = prisma): Promise<Submission | null> {
  return tx.assetSubmission.findFirst({ where: { ...scope, id, assetTypeCode: 'INVOICE' }, include });
}

export async function listSubmissions(scope: SubmissionScope, after?: string): Promise<Submission[]> {
  const cursor = after ? await findSubmission(scope, after) : null;
  const criteria = cursor ? {
    OR: [
      { createdAt: { lt: cursor.createdAt } },
      { createdAt: cursor.createdAt, id: { lt: cursor.id } },
    ],
  } : {};
  return prisma.assetSubmission.findMany({
    where: { ...scope, assetTypeCode: 'INVOICE', ...criteria },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 26,
    include,
  });
}
