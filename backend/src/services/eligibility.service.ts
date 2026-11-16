import type { AuthenticatedUser } from '../types';

// ---------------------------------------------------------------------------
// checkBuyerEligibility
// Requirements: 19.1
// Prototype: returns true for any user holding marketplace:order permission.
// Replace with real KYC/AML integration when available.
// ---------------------------------------------------------------------------
export function checkBuyerEligibility(user: AuthenticatedUser): boolean {
  return user.permissions.includes('marketplace:order');
}
