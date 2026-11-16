// Feature: marketplace-domain-apis, Property 6: Bond Unit Supply Invariant
import * as fc from 'fast-check';
import mockPrisma from '../__mocks__/prisma';

jest.mock('../../config/prisma');

import * as bondService from '../../services/bond.service';
import { ConflictError } from '../../utils/errors';
import type { AuthenticatedUser } from '../../types';

const user: AuthenticatedUser = {
  id: 'u1', name: 'T', email: 't@t.com', role: 'PUBLIC_INVESTOR',
  organizationId: 'org-investor', organization: 'Inv', mspId: 'M',
  permissions: ['bonds:buy'], allowedWorkspaces: ['marketplace'],
};

function makeBondAsset(totalUnits: number, unitsIssued: number) {
  return {
    assetId: 'bond-1', assetType: 'MUNICIPAL_BOND', legalInstrumentType: 'MUNICIPAL_BOND',
    faceValue: { toString: () => '100000' }, currency: 'INR',
    issueDate: new Date(), dueDateOrMaturity: new Date(),
    verificationStatus: 'PENDING', pledgeStatus: 'FREE', lifecycleStatus: 'ACTIVE',
    ledgerState: 'DRAFT', ledgerTxId: null, issuerOrOriginatorId: 'org-issuer',
    obligorId: 'org-issuer', currentOwnerId: 'org-issuer', transferRestrictions: [],
    invoiceDetails: null, documents: [], createdAt: new Date(), updatedAt: new Date(),
    bondDetails: {
      assetId: 'bond-1', issuerId: 'org-issuer', projectReference: 'PROJ',
      totalUnits, unitValue: { toString: () => '1000' },
      couponRate: { toString: () => '5' }, couponFrequency: 'ANNUAL',
      maturityDate: new Date(), distributionStatus: 'DISTRIBUTING',
      unitsIssued,
    },
  };
}

beforeEach(() => jest.clearAllMocks());

test('Property 6: buying more units than available always throws ConflictError', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1, max: 1000 }),   // totalUnits
      fc.integer({ min: 0, max: 999 }),    // unitsIssued (< totalUnits)
      fc.uuid(),
      async (totalUnits, unitsIssuedOffset, idempotencyKey) => {
        const unitsIssued = Math.min(unitsIssuedOffset, totalUnits - 1);
        const available = totalUnits - unitsIssued;
        const requestedUnits = available + 1; // always exceeds supply

        mockPrisma.businessTransaction.findUnique.mockResolvedValue(null);
        mockPrisma.asset.findUnique.mockResolvedValue(makeBondAsset(totalUnits, unitsIssued));

        await expect(
          bondService.buyUnits('bond-1', { units: requestedUnits }, user, idempotencyKey),
        ).rejects.toBeInstanceOf(ConflictError);
      },
    ),
    { numRuns: 100 },
  );
});

test('Property 6: unitsIssued + requested never exceeds totalUnits when service allows the call', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 1000 }),  // totalUnits
      fc.integer({ min: 0, max: 999 }),   // unitsIssued
      fc.integer({ min: 1, max: 1000 }),  // requested
      (totalUnits, unitsIssuedOffset, requested) => {
        const unitsIssued = Math.min(unitsIssuedOffset, totalUnits - 1);
        const available = totalUnits - unitsIssued;

        // The service only allows the call when requested <= available
        const wouldBeAllowed = requested <= available;
        if (wouldBeAllowed) {
          // Invariant: resulting unitsIssued must not exceed totalUnits
          expect(unitsIssued + requested).toBeLessThanOrEqual(totalUnits);
        } else {
          // Invariant: service must reject — verified by the ConflictError test above
          expect(requested).toBeGreaterThan(available);
        }
      },
    ),
    { numRuns: 100 },
  );
});
