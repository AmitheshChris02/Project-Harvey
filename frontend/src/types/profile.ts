/** KYC verification states for Individual users (Requirement 27.2). */
export type KycStatus = 'PENDING' | 'VERIFIED' | 'EXPIRED' | 'REJECTED';

/** Organisation verification states (Requirement 27.3). */
export type OrgVerificationStatus = 'PENDING' | 'VERIFIED' | 'SUSPENDED';

/**
 * One entry in the profile activity log (Requirement 27.8).
 * Records each verification status change with who triggered it and when.
 */
export interface ActivityLogEntry {
  /** The status value that was recorded at this point. */
  status: KycStatus | OrgVerificationStatus;
  /** ISO-8601 timestamp of when the change occurred. */
  timestamp: string;
  /** The actor that triggered the change — either "system" or the user's display name. */
  actor: 'system' | string;
  /** Optional human-readable description of the change event. */
  description?: string;
}
