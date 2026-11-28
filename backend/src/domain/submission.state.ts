// Submission state machine (plan section 7.1).
export type SubmissionStatus =
  | 'UPLOADED'
  | 'EXTRACTING'
  | 'REVIEW_REQUIRED'
  | 'VERIFICATION_QUEUED'
  | 'VERIFYING'
  | 'VERIFICATION_RETRY'
  | 'VERIFICATION_FAILED'
  | 'MATCHED'
  | 'REGISTRATION_PENDING'
  | 'REGISTERED'
  | 'REGISTRATION_REJECTED'
  | 'WITHDRAWN';

const TRANSITIONS: Record<SubmissionStatus, SubmissionStatus[]> = {
  UPLOADED: ['EXTRACTING', 'REVIEW_REQUIRED', 'WITHDRAWN'],
  EXTRACTING: ['REVIEW_REQUIRED', 'WITHDRAWN'],
  REVIEW_REQUIRED: ['REVIEW_REQUIRED', 'VERIFICATION_QUEUED', 'WITHDRAWN'],
  VERIFICATION_QUEUED: ['VERIFYING', 'MATCHED', 'REVIEW_REQUIRED', 'VERIFICATION_RETRY', 'VERIFICATION_FAILED', 'WITHDRAWN'],
  VERIFYING: ['MATCHED', 'REVIEW_REQUIRED', 'VERIFICATION_RETRY', 'VERIFICATION_FAILED', 'WITHDRAWN'],
  VERIFICATION_RETRY: ['VERIFYING', 'MATCHED', 'REVIEW_REQUIRED', 'VERIFICATION_RETRY', 'VERIFICATION_FAILED', 'WITHDRAWN'],
  VERIFICATION_FAILED: ['REVIEW_REQUIRED', 'WITHDRAWN'],
  MATCHED: ['REGISTRATION_PENDING', 'REVIEW_REQUIRED', 'WITHDRAWN'],
  REGISTRATION_PENDING: ['REGISTERED', 'REGISTRATION_REJECTED'],
  REGISTERED: [],
  REGISTRATION_REJECTED: ['REVIEW_REQUIRED'],
  WITHDRAWN: [],
};

export class InvalidTransition extends Error {
  constructor(public readonly from: string, public readonly to: string) {
    super(`INVALID_TRANSITION ${from} -> ${to}`);
    this.name = 'InvalidTransition';
  }
}

export function canTransition(from: SubmissionStatus, to: SubmissionStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertTransition(from: string, to: SubmissionStatus): void {
  if (!canTransition(from as SubmissionStatus, to)) throw new InvalidTransition(from, to);
}

/** Actions the owning organization may take in each state. */
export function submissionActions(status: string, submissionId: string) {
  const base = `/api/submissions/${submissionId}`;
  switch (status) {
    case 'REVIEW_REQUIRED':
      return [
        { code: 'EDIT_DRAFT', method: 'PATCH' as const, href: `${base}/draft` },
        { code: 'SUBMIT_FOR_VERIFICATION', method: 'POST' as const, href: `${base}/submit` },
        { code: 'WITHDRAW', method: 'POST' as const, href: `${base}/withdraw` },
      ];
    case 'MATCHED':
      return [
        { code: 'SIGN_REGISTRATION', method: 'POST' as const, href: `${base}/challenges` },
        { code: 'WITHDRAW', method: 'POST' as const, href: `${base}/withdraw` },
      ];
    case 'VERIFICATION_FAILED':
      return [{ code: 'EDIT_DRAFT', method: 'PATCH' as const, href: `${base}/draft` }];
    default:
      return [];
  }
}
