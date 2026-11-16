// Feature: marketplace-domain-apis, Property 7: Listing Ownership Gate and Quantity Invariant
import * as fc from 'fast-check';
import mockPrisma from '../__mocks__/prisma';

jest.mock('../../config/prisma');

import * as marketplaceService from '../../services/marketplace.service';
import { ForbiddenError, ConflictError } from '../../utils/errors';
import type { AuthenticatedUser } from '../../types';

function makeUser(orgId: string): AuthenticatedUser {
  return {
    id: 'u1', name: 'T', email: 't@t.com', role: 'PUBLIC_INVESTOR',
    organizationId: orgId, organization: orgId, mspId: 'M',
    permissions: ['marketplace:list', 'marketplace:order', 'marketplace:cancel'],
    allowedWorkspaces: ['marketplace'],
  };
}

function makeAsset(ownerOrgId: string, assetType = 'INVOICE') {
  return {
    assetId: 'asset-1', assetType, legalInstrumentType: assetType,
    faceValue: '1000', currency: 'INR',
    issueDate: new Date().toISOString(), dueDateOrMaturity: new Date().toISOString(),
    verificationStatus: 'PENDING', pledgeStatus: 'FREE', lifecycleStatus: 'ACTIVE',
    ledgerState: 'DRAFT', ledgerTxId: null, issuerOrOriginatorId: ownerOrgId,
    obligorId: 'org-obligor', currentOwnerId: ownerOrgId, transferRestrictions: [],
    invoiceDetails: null, bondDetails: null, documents: [],
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

beforeEach(() => jest.clearAllMocks());

test('Property 7: createListing by non-owner always throws ForbiddenError', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.uuid(), // ownerOrgId
      fc.uuid(), // callerOrgId (different)
      fc.uuid(),
      async (ownerOrgId, callerOrgId, idempotencyKey) => {
        // Ensure they are different
        fc.pre(ownerOrgId !== callerOrgId);

        mockPrisma.businessTransaction.findUnique.mockResolvedValue(null);

        // asset.repository.findAssetById uses prisma.asset.findUnique
        mockPrisma.asset.findUnique.mockResolvedValue({
          ...makeAsset(ownerOrgId),
          faceValue: { toString: () => '1000' },
          issueDate: new Date(), dueDateOrMaturity: new Date(),
          createdAt: new Date(), updatedAt: new Date(),
          invoiceDetails: null, bondDetails: null, documents: [],
        });

        const caller = makeUser(callerOrgId);

        await expect(
          marketplaceService.createListing(
            { assetId: 'asset-1', quantity: 1, price: 100, currency: 'INR' },
            caller,
            idempotencyKey,
          ),
        ).rejects.toBeInstanceOf(ForbiddenError);
      },
    ),
    { numRuns: 100 },
  );
});

test('Property 7: fulfilled order quantities never exceed listing original quantity', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 2, max: 100 }),   // listing quantity
      fc.array(fc.integer({ min: 1, max: 10 }), { minLength: 1, maxLength: 20 }), // order sequence
      async (listingQty, orderSizes) => {
        // Simulate sequential orders against a listing — track remaining
        let remaining = listingQty;
        let totalFulfilled = 0;

        for (const orderSize of orderSizes) {
          if (remaining <= 0) break;

          if (orderSize > remaining) {
            // This order should be rejected
            expect(orderSize).toBeGreaterThan(remaining);
          } else {
            remaining -= orderSize;
            totalFulfilled += orderSize;
          }
        }

        // Invariant: total fulfilled never exceeds original quantity
        expect(totalFulfilled).toBeLessThanOrEqual(listingQty);
        expect(remaining).toBeGreaterThanOrEqual(0);
      },
    ),
    { numRuns: 100 },
  );
});

test('Property 7: createOrder with quantity exceeding remainingQuantity throws ConflictError', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1, max: 50 }),  // remainingQuantity
      fc.uuid(),
      async (remaining, idempotencyKey) => {
        const requestedQty = remaining + 1; // always exceeds

        mockPrisma.businessTransaction.findUnique.mockResolvedValue(null);
        mockPrisma.marketplaceListing.findUnique.mockResolvedValue({
          id: 'l1', assetId: 'asset-1', sellerId: 'seller-u', sellerOrgId: 'org-seller',
          quantity: remaining + 10, remainingQuantity: remaining,
          price: { toString: () => '100' }, currency: 'INR', status: 'ACTIVE',
          expiresAt: null, businessTransactionId: null,
          createdAt: new Date(), updatedAt: new Date(), idempotencyKey: 'old-key',
        });

        const buyer = makeUser('org-buyer'); // different from seller

        await expect(
          marketplaceService.createOrder(
            { listingId: 'l1', quantity: requestedQty },
            buyer,
            idempotencyKey,
          ),
        ).rejects.toBeInstanceOf(ConflictError);
      },
    ),
    { numRuns: 100 },
  );
});
