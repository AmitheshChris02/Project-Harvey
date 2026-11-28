import type { KycStatus } from '../../types/profile';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * Shape returned when querying a user's KYC state.
 * Mirrors the `KycStatusResponse` interface the api-client will expose.
 */
export interface KycStatusResponse {
  status: KycStatus;
  submittedAt?: string;
  verifiedAt?: string;
  expiresAt?: string;
  rejectionReason?: string;
}

/** Form data accepted by submitKyc / renewKyc. */
export interface KycFormData {
  panNumber: string;
  aadhaarLast4?: string;
  address: string;
  documentType: string;
}

/** One KYC status-transition history entry (activity log). */
export interface KycTimelineEntry {
  status: string;
  timestamp: string;
  note?: string;
}

// ---------------------------------------------------------------------------
// In-memory store
// ---------------------------------------------------------------------------

/** Two years from seed date (matches VERIFIED records). */
const twoYearsFrom = (iso: string): string => {
  const d = new Date(iso);
  d.setFullYear(d.getFullYear() + 2);
  return d.toISOString();
};

const VERIFIED_AT = '2026-09-10T08:00:00.000Z';
const REJECTED_SUBMITTED_AT = '2026-10-05T11:30:00.000Z';
const EXPIRED_VERIFIED_AT = '2024-01-15T07:00:00.000Z';

/**
 * Pre-seeded KYC state keyed by userId.
 *   priya        → VERIFIED (matches her eligibility in seed.ts)
 *   arjun        → VERIFIED (matches his eligibility in seed.ts)
 *   kyc-rejected → REJECTED with a rejectionReason
 *   kyc-expired  → EXPIRED with a past expiresAt
 * All other userIds have no record — they start as not-yet-submitted and
 * receive `{ status: 'PENDING' }` from getKycStatus.
 */
const kycStore = new Map<string, KycStatusResponse>([
  [
    'priya',
    {
      status: 'VERIFIED',
      submittedAt: '2026-09-08T07:00:00.000Z',
      verifiedAt: VERIFIED_AT,
      expiresAt: twoYearsFrom(VERIFIED_AT),
    },
  ],
  [
    'arjun',
    {
      status: 'VERIFIED',
      submittedAt: '2026-09-09T09:15:00.000Z',
      verifiedAt: VERIFIED_AT,
      expiresAt: twoYearsFrom(VERIFIED_AT),
    },
  ],
  [
    'kyc-rejected',
    {
      status: 'REJECTED',
      submittedAt: REJECTED_SUBMITTED_AT,
      rejectionReason:
        'PAN number does not match the name on file. Please resubmit with a valid PAN card.',
    },
  ],
  [
    'kyc-expired',
    {
      status: 'EXPIRED',
      submittedAt: '2024-01-13T10:00:00.000Z',
      verifiedAt: EXPIRED_VERIFIED_AT,
      expiresAt: twoYearsFrom(EXPIRED_VERIFIED_AT), // 2026-01-15 — already in the past
    },
  ],
]);

/** Timeline history (activity log) keyed by userId. */
const timelineStore = new Map<string, KycTimelineEntry[]>([
  [
    'priya',
    [
      { status: 'PENDING', timestamp: '2026-09-08T07:00:00.000Z', note: 'KYC application submitted' },
      { status: 'VERIFIED', timestamp: VERIFIED_AT, note: 'Identity verified by NPCI system' },
    ],
  ],
  [
    'arjun',
    [
      { status: 'PENDING', timestamp: '2026-09-09T09:15:00.000Z', note: 'KYC application submitted' },
      { status: 'VERIFIED', timestamp: VERIFIED_AT, note: 'Identity verified by NPCI system' },
    ],
  ],
  [
    'kyc-rejected',
    [
      { status: 'PENDING', timestamp: REJECTED_SUBMITTED_AT, note: 'KYC application submitted' },
      {
        status: 'REJECTED',
        timestamp: '2026-10-07T14:00:00.000Z',
        note: 'PAN number does not match the name on file',
      },
    ],
  ],
  [
    'kyc-expired',
    [
      { status: 'PENDING', timestamp: '2024-01-13T10:00:00.000Z', note: 'KYC application submitted' },
      { status: 'VERIFIED', timestamp: EXPIRED_VERIFIED_AT, note: 'Identity verified by NPCI system' },
      {
        status: 'EXPIRED',
        timestamp: twoYearsFrom(EXPIRED_VERIFIED_AT),
        note: 'KYC certificate expired after 2 years',
      },
    ],
  ],
]);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const wait = (ms = 420): Promise<void> => new Promise(r => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Exported mock functions
// ---------------------------------------------------------------------------

/**
 * Returns the current KYC state for the given user.
 * Users with no record (never submitted) receive `{ status: 'PENDING' }`.
 */
export async function getKycStatus(userId: string): Promise<KycStatusResponse> {
  await wait();
  return kycStore.get(userId) ?? { status: 'PENDING' };
}

/**
 * Accepts a KYC submission.  Immediately records and returns
 * `VERIFIED` immediately for the local demo, with a two-year certificate.
 */
export async function submitKyc(
  userId: string,
  _formData: KycFormData,
): Promise<{ status: KycStatus }> {
  await wait(650); // simulate network

  const submittedAt = new Date().toISOString();

  const verifiedAt = new Date().toISOString();
  const expiresAt = twoYearsFrom(verifiedAt);
  const timeline = timelineStore.get(userId) ?? [];
  timeline.push({ status: 'PENDING', timestamp: submittedAt, note: 'KYC application submitted' });
  timeline.push({ status: 'VERIFIED', timestamp: verifiedAt, note: 'Identity verified for local demo' });
  timelineStore.set(userId, timeline);
  kycStore.set(userId, { status: 'VERIFIED', submittedAt, verifiedAt, expiresAt });
  return { status: 'VERIFIED' };
}

/**
 * Renewal for an EXPIRED (or REJECTED) KYC certificate.
 * Same flow as submitKyc: PENDING now, VERIFIED after ~2 s with a fresh
 * 2-year expiry.
 */
export async function renewKyc(
  userId: string,
  formData: KycFormData,
): Promise<{ status: KycStatus }> {
  return submitKyc(userId, formData);
}

/**
 * Returns the full history of KYC status transitions (activity log) for a
 * user.  Unknown users receive an empty array.
 */
export async function getKycTimeline(userId: string): Promise<KycTimelineEntry[]> {
  await wait();
  return timelineStore.get(userId) ?? [];
}

/**
 * Bundle export consumed by the mock barrel (see task 14.1).
 * Feature components never import this directly — only `api-client.ts` does.
 */
export const kycM = {
  getKycStatus,
  submitKyc,
  renewKyc,
  getKycTimeline,
};
