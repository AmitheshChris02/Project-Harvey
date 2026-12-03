// Document binary storage port (D-03 revised, D-19, D-23).
// MVP implementation persists bytes in PostgreSQL BYTEA (DocumentBlob) inside the caller's
// database transaction; future S3/MinIO implementations can sit behind the same contract.
import type { Prisma } from '@prisma/client';

export type StoredBlob = {
  blobId: string;
  sha256: string;
  sizeBytes: bigint;
};

export type DocumentStoreErrorCode = 'BLOB_NOT_FOUND' | 'BLOB_CORRUPTED' | 'INVALID_BLOB_ID';

export class DocumentStoreError extends Error {
  constructor(readonly code: DocumentStoreErrorCode, message: string) {
    super(message);
    this.name = 'DocumentStoreError';
  }
}

export interface DocumentStore {
  /** Persists raw document bytes and returns the assigned blob identifier and verified digest. */
  put(bytes: Buffer, tx?: Prisma.TransactionClient): Promise<StoredBlob>;
  /** Loads raw document bytes by blobId and verifies stored byte length and SHA-256 integrity. */
  get(blobId: string): Promise<Buffer>;
}
