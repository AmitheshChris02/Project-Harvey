import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import prisma from '../../config/prisma';
import { DocumentStoreError, type DocumentStore, type StoredBlob } from '../../ports/document-store.port';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function computeSha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

type BlobClient = Pick<typeof prisma, 'documentBlob'>;

export class PostgresDocumentStore implements DocumentStore {
  constructor(private readonly defaultDb: BlobClient = prisma) {}

  async put(bytes: Buffer, tx?: Prisma.TransactionClient): Promise<StoredBlob> {
    const db: BlobClient = tx ?? this.defaultDb;
    const sha256 = computeSha256(bytes);
    const sizeBytes = BigInt(bytes.length);
    const row = await db.documentBlob.create({
      data: {
        content: bytes,
        sizeBytes,
        sha256,
      },
      select: { id: true },
    });
    return { blobId: row.id, sha256, sizeBytes };
  }

  async get(blobId: string): Promise<Buffer> {
    if (!UUID_RE.test(blobId)) {
      throw new DocumentStoreError('INVALID_BLOB_ID', 'Invalid document blob identifier');
    }
    const row = await this.defaultDb.documentBlob.findUnique({
      where: { id: blobId },
      select: { content: true, sizeBytes: true, sha256: true },
    });
    if (!row) {
      throw new DocumentStoreError('BLOB_NOT_FOUND', 'Document binary not found');
    }
    const bytes = Buffer.from(row.content);
    if (BigInt(bytes.length) !== row.sizeBytes || computeSha256(bytes) !== row.sha256) {
      throw new DocumentStoreError('BLOB_CORRUPTED', 'Document binary failed integrity verification');
    }
    return bytes;
  }
}

export const documentStore: DocumentStore = new PostgresDocumentStore();
