/**
 * orgs.mock.ts
 * In-memory mock service for organization records, verification status, and
 * the organization activity log. Follows the same conventions as kyc.mock.ts
 * and offers.mock.ts: `wait()` for latency simulation, mutable in-memory
 * stores, and promise-returning async functions.
 */

import type { OrgVerificationStatus, ActivityLogEntry } from '../../types/profile';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface OrgRecord {
  orgId: string;
  name: string;
  /** Registered email address of the organization. */
  email: string;
  phone: string;
  /** GST Identification Number (15 chars). */
  gstin: string;
  /** Permanent Account Number of the organization. */
  pan: string;
  /** Registered postal address. */
  address: string;
  /** Organization category from the signup dropdown. */
  orgType: 'MSME' | 'CORPORATE' | 'FINANCIAL_INSTITUTION' | 'MUNICIPAL_BODY' | 'OTHER';
  /** Name of the authorized representative. */
  authorizedRepresentative: string;
  /** Current organization verification state (Requirement 27.3). */
  verificationStatus: OrgVerificationStatus;
  /** Optional reason for the latest status change (e.g. suspension cause). */
  verificationReason?: string;
  /** ISO timestamp of when the org was last verified, if ever. */
  verifiedAt?: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Latency helper — matches the 420 ms default used across the mock layer
// ---------------------------------------------------------------------------
const wait = (ms = 420) => new Promise<void>((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Seed data
// Base time matches seed.ts / offers.mock.ts so data is stable.
// ---------------------------------------------------------------------------
const baseTime = new Date('2026-11-16T10:00:00.000Z').getTime();
const iso = (offsetMs: number) => new Date(baseTime + offsetMs).toISOString();
const days = (n: number) => n * 24 * 60 * 60 * 1000;

const seedOrgs: OrgRecord[] = [
  {
    orgId: 'steelco',
    name: 'SteelCo Pvt Ltd',
    email: 'ops@steelco.example.com',
    phone: '+91 44 4012 3456',
    gstin: '33AAACS1234F1Z5',
    pan: 'AAACS1234F',
    address: '18 Mount Road, Chennai 600002, Tamil Nadu',
    orgType: 'CORPORATE',
    authorizedRepresentative: 'Amithesh',
    verificationStatus: 'VERIFIED',
    verifiedAt: iso(-days(68)),
    createdAt: iso(-days(70)),
  },
  {
    orgId: 'tata',
    name: 'Tata Motors',
    email: 'ap.tata@tatamotors.example.com',
    phone: '+91 22 6665 8282',
    gstin: '27AAACT2727Q1ZW',
    pan: 'AAACT2727Q',
    address: 'Bombay House, Homi Modi Street, Mumbai 400001',
    orgType: 'CORPORATE',
    authorizedRepresentative: 'Tata Motors Reviewer',
    verificationStatus: 'VERIFIED',
    verifiedAt: iso(-days(120)),
    createdAt: iso(-days(125)),
  },
  {
    orgId: 'kaveri-auto-components',
    name: 'Kaveri Auto Components',
    email: 'accounts@kaveriauto.example.com',
    phone: '+91 452 432 1100',
    gstin: '33AABCK9876L1ZP',
    pan: 'AABCK9876L',
    address: 'Plot 42, SIDCO Industrial Estate, Coimbatore 641021',
    orgType: 'MSME',
    authorizedRepresentative: 'R. Kaveri',
    verificationStatus: 'PENDING',
    createdAt: iso(-days(6)),
  },
  {
    orgId: 'madras-precision-tools',
    name: 'Madras Precision Tools',
    email: 'contact@madrasprecision.example.com',
    phone: '+91 44 2814 7788',
    gstin: '33AABCM5544H1ZK',
    pan: 'AABCM5544H',
    address: '7 Industrial Estate, Ambattur, Chennai 600058',
    orgType: 'MSME',
    authorizedRepresentative: 'S. Madhavan',
    verificationStatus: 'PENDING',
    createdAt: iso(-days(3)),
  },
  {
    orgId: 'chennai-corporation',
    name: 'Chennai Municipal Corporation',
    email: 'treasury@chennaicorp.example.gov.in',
    phone: '+91 44 2538 4520',
    gstin: '33AAAGC0032M1ZD',
    pan: 'AAAGC0032M',
    address: 'Ripon Building, Chennai 600003',
    orgType: 'MUNICIPAL_BODY',
    authorizedRepresentative: 'Municipal Issuer',
    verificationStatus: 'SUSPENDED',
    verificationReason:
      'Recurring failure to reconcile escrow account statements within the mandated 5 working days.',
    verifiedAt: iso(-days(200)),
    createdAt: iso(-days(365)),
  },
];

/**
 * Activity log keyed by orgId, stored in chronological order (oldest first).
 * Each entry records a verification status change (Requirement 27.8).
 */
const activityStore = new Map<string, ActivityLogEntry[]>([
  [
    'steelco',
    [
      { status: 'PENDING', timestamp: iso(-days(70)), actor: 'system', description: 'Organization registration submitted for verification' },
      { status: 'VERIFIED', timestamp: iso(-days(68)), actor: 'NPCI Admin', description: 'GSTIN and PAN matched registrar records; organization verified' },
    ],
  ],
  [
    'tata',
    [
      { status: 'PENDING', timestamp: iso(-days(125)), actor: 'system', description: 'Organization registration submitted for verification' },
      { status: 'VERIFIED', timestamp: iso(-days(120)), actor: 'NPCI Admin', description: 'Corporate records verified via MCA lookup' },
    ],
  ],
  [
    'kaveri-auto-components',
    [
      { status: 'PENDING', timestamp: iso(-days(6)), actor: 'system', description: 'Organization registration submitted for verification' },
      { status: 'PENDING', timestamp: iso(-days(5)), actor: 'NPCI Admin', description: 'Additional Udyam registration certificate requested from MSME' },
    ],
  ],
  [
    'madras-precision-tools',
    [
      { status: 'PENDING', timestamp: iso(-days(3)), actor: 'system', description: 'Organization registration submitted for verification' },
    ],
  ],
  [
    'chennai-corporation',
    [
      { status: 'PENDING', timestamp: iso(-days(365)), actor: 'system', description: 'Municipal body registration submitted for verification' },
      { status: 'VERIFIED', timestamp: iso(-days(360)), actor: 'NPCI Admin', description: 'State treasury authorization letter validated' },
      { status: 'SUSPENDED', timestamp: iso(-days(30)), actor: 'NPCI Admin', description: 'Escrow reconciliation overdue beyond 5 working days' },
    ],
  ],
]);

// Mutable in-memory store
const orgs: OrgRecord[] = [...seedOrgs];

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

const findOrg = (orgId: string) => orgs.find((o) => o.orgId === orgId);

/** Appends an entry to the org's chronological log and returns it. */
function appendActivity(
  orgId: string,
  entry: Omit<ActivityLogEntry, 'id' | 'timestamp'>,
  timestamp = new Date().toISOString(),
): ActivityLogEntry {
  const record: ActivityLogEntry = {
    status: entry.status,
    actor: entry.actor,
    description: entry.description,
    timestamp,
  };
  const log = activityStore.get(orgId) ?? [];
  log.push(record);
  activityStore.set(orgId, log);
  return record;
}

// ---------------------------------------------------------------------------
// Exported mock functions
// ---------------------------------------------------------------------------

/**
 * Returns the organization record for the given orgId, or `undefined` when
 * no such organization exists.
 */
export async function getOrg(orgId: string): Promise<OrgRecord | undefined> {
  await wait();
  return findOrg(orgId);
}

/** Directory lookup used by direct-offer recipient selection. */
export async function searchOrgs(query: string): Promise<OrgRecord[]> {
  await wait();
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  return orgs.filter((org) => org.name.toLowerCase().startsWith(q) || org.gstin.toLowerCase().startsWith(q)).slice(0, 20).map((org) => ({ ...org }));
}

/**
 * Returns all organizations whose current verification status matches.
 */
export async function getOrgsByVerificationStatus(
  status: OrgVerificationStatus,
): Promise<OrgRecord[]> {
  await wait();
  return orgs.filter((o) => o.verificationStatus === status).map((o) => ({ ...o }));
}

/**
 * Returns the organization's activity log, most recent entries first.
 * `limit` (when provided) truncates the result to the newest N entries.
 * Unknown orgs receive an empty array.
 */
export async function getActivityLog(
  orgId: string,
  limit?: number,
): Promise<ActivityLogEntry[]> {
  await wait();
  const log = activityStore.get(orgId) ?? [];
  const newestFirst = [...log].reverse();
  return typeof limit === 'number' && limit >= 0 ? newestFirst.slice(0, limit) : newestFirst;
}

/**
 * Appends a new activity entry to the organization's log and returns it
 * with a generated timestamp.
 */
export async function recordActivity(
  orgId: string,
  entry: Omit<ActivityLogEntry, 'id' | 'timestamp'>,
): Promise<ActivityLogEntry> {
  await wait();
  const org = findOrg(orgId);
  if (!org) throw new Error(`Organization ${orgId} not found`);
  return appendActivity(orgId, entry);
}

/**
 * Updates the organization's verification status, records the transition in
 * the activity log, and returns the updated organization record.
 * Throws when the organization does not exist.
 */
export async function updateVerificationStatus(
  orgId: string,
  status: OrgVerificationStatus,
  reason?: string,
): Promise<OrgRecord> {
  await wait();
  const org = findOrg(orgId);
  if (!org) throw new Error(`Organization ${orgId} not found`);

  org.verificationStatus = status;
  org.verificationReason = reason;
  if (status === 'VERIFIED') {
    org.verifiedAt = new Date().toISOString();
  }

  appendActivity(orgId, {
    status,
    actor: 'NPCI Admin',
    description: reason ?? `Verification status changed to ${status}`,
  });

  return { ...org };
}
