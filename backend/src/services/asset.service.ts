import * as assetRepository from '../repositories/asset.repository';
import { checkIdempotency } from '../utils/idempotency';
import { ConflictError } from '../utils/errors';
import type { CreateAssetInput, ListAssetsQuery, UploadDocumentInput } from '../validators/asset.validator';
import type { AuthenticatedUser } from '../types';
import type {
  AssetResponse,
  AssetListResult,
  AssetHistoryEntry,
  DocumentResponse,
} from '../repositories/asset.repository';

// ---------------------------------------------------------------------------
// createAsset
// Requirements: 1.1, 1.2, 1.4, 1.5, 1.6, 1.7
// ---------------------------------------------------------------------------

/**
 * Creates a new common asset record.
 *
 * Order of operations:
 *  1. Idempotency check — if the key was already processed, return cached result.
 *  2. Domain validation — verify date ordering (Zod enforces this too, but the
 *     service re-checks as a safeguard for callers that bypass the validator).
 *  3. Delegate to the repository transaction.
 */
export async function createAsset(
  input: CreateAssetInput,
  user: AuthenticatedUser,
  idempotencyKey: string,
): Promise<AssetResponse> {
  // 1. Idempotency check
  const cached = await checkIdempotency(idempotencyKey);
  if (cached !== null) {
    return cached as unknown as AssetResponse;
  }

  // 2. Domain validation: due date must not precede issue date
  if (input.dueDateOrMaturity < input.issueDate) {
    throw new ConflictError('dueDateOrMaturity must be on or after issueDate');
  }

  // 3. Delegate to repository
  return assetRepository.createAssetWithTransaction({ input, user, idempotencyKey });
}

// ---------------------------------------------------------------------------
// listAssets
// Requirements: 2.1, 2.2, 2.3
// ---------------------------------------------------------------------------

/**
 * Returns a paginated, filtered list of assets.
 * Applies optional query filters and enforces pagination defaults.
 */
export async function listAssets(
  query: Partial<ListAssetsQuery>,
  _user: AuthenticatedUser,
): Promise<AssetListResult> {
  const { limit = 50, offset = 0, ...filters } = query;
  return assetRepository.findAssets(filters, { limit, offset });
}

// ---------------------------------------------------------------------------
// getAsset
// Requirements: 3.1, 3.2
// ---------------------------------------------------------------------------

/**
 * Retrieves a single asset by assetId.
 * Throws NotFoundError when no matching asset exists.
 */
export async function getAsset(
  assetId: string,
  _user: AuthenticatedUser,
): Promise<AssetResponse> {
  return assetRepository.findAssetById(assetId);
}

// ---------------------------------------------------------------------------
// getAssetHistory
// Requirements: 4.1
// ---------------------------------------------------------------------------

/**
 * Returns the full audit trail for an asset as a chronological list of
 * BusinessTransactionEvent and AuditEvent entries.
 * Throws NotFoundError when no matching asset exists.
 */
export async function getAssetHistory(
  assetId: string,
  _user: AuthenticatedUser,
): Promise<AssetHistoryEntry[]> {
  return assetRepository.findAssetHistory(assetId);
}

// ---------------------------------------------------------------------------
// uploadDocument
// Requirements: 5.1
// ---------------------------------------------------------------------------

/**
 * Uploads a supporting document for an existing asset.
 *
 * This operation is idempotency-free — the caller does not supply an
 * Idempotency-Key because document upload is a simple, low-risk append.
 *
 * Order of operations:
 *  1. Verify the referenced asset exists (throws NotFoundError when absent).
 *  2. Delegate the document creation + audit write to the repository.
 */
export async function uploadDocument(
  input: UploadDocumentInput,
  user: AuthenticatedUser,
): Promise<DocumentResponse> {
  // 1. Verify asset exists — throws NotFoundError if not
  await assetRepository.findAssetById(input.assetId);

  // 2. Create document and audit event
  return assetRepository.createDocumentWithAudit({ input, user });
}
