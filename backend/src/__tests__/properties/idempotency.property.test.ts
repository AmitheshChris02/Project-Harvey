// Feature: marketplace-domain-apis, Property 3: Idempotency Round-Trip
import * as fc from 'fast-check';
import mockPrisma from '../__mocks__/prisma';

jest.mock('../../config/prisma');

import * as assetService from '../../services/asset.service';
import * as invoiceService from '../../services/invoice.service';
import * as bondService from '../../services/bond.service';
import * as marketplaceService from '../../services/marketplace.service';
import type { AuthenticatedUser } from '../../types';

const user: AuthenticatedUser = {
  id: 'u1', name: 'T', email: 't@t.com', role: 'ORIGINATOR',
  organizationId: 'org-1', organization: 'O', mspId: 'M',
  permissions: ['assets:create', 'invoices:create', 'bonds:create', 'marketplace:list', 'marketplace:order'],
  allowedWorkspaces: ['marketplace'],
};

const cachedAsset = { assetId: 'a1', assetType: 'INVOICE', verificationStatus: 'PENDING' };
const cachedInvoice = { assetId: 'i1', assetType: 'INVOICE', invoiceDetails: { purchaseStatus: 'NONE' } };
const cachedBond = { assetId: 'b1', assetType: 'MUNICIPAL_BOND', bondDetails: { distributionStatus: 'PENDING' } };
const cachedListing = { id: 'l1', assetId: 'a1', status: 'ACTIVE', remainingQuantity: 1 };

beforeEach(() => jest.clearAllMocks());

test('Property 3: repeated idempotency key returns cached result without calling write path', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.uuid(),
      async (idempotencyKey) => {
        // Simulate an existing BusinessTransaction with a cached response
        mockPrisma.businessTransaction.findUnique.mockResolvedValue({
          cachedResponse: cachedAsset,
        });

        const writeCallsBefore = (mockPrisma.asset.create as jest.Mock).mock.calls.length;

        const result = await assetService.createAsset(
          {
            assetType: 'INVOICE', legalInstrumentType: 'INV', faceValue: 1000,
            currency: 'INR', issueDate: new Date('2024-01-01'),
            dueDateOrMaturity: new Date('2025-01-01'), obligorId: 'org-2',
          },
          user,
          idempotencyKey,
        );

        // Must return the cached value
        expect(result).toEqual(cachedAsset);
        // Must NOT have called the write path
        const writeCallsAfter = (mockPrisma.asset.create as jest.Mock).mock.calls.length;
        expect(writeCallsAfter).toBe(writeCallsBefore);
      },
    ),
    { numRuns: 50 },
  );
});

test('Property 3: invoice service returns cached result on repeated key', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.uuid(),
      async (idempotencyKey) => {
        mockPrisma.businessTransaction.findUnique.mockResolvedValue({ cachedResponse: cachedInvoice });

        const result = await invoiceService.createInvoice(
          {
            invoiceNumber: 'INV-1', buyerId: 'b', supplierId: 's',
            deliveryReference: 'd', paymentTerms: 30, faceValue: 1000,
            currency: 'INR', issueDate: new Date('2024-01-01'),
            dueDateOrMaturity: new Date('2025-01-01'),
          },
          user,
          idempotencyKey,
        );

        expect(result).toEqual(cachedInvoice);
        expect(mockPrisma.asset.create).not.toHaveBeenCalled();
      },
    ),
    { numRuns: 50 },
  );
});

test('Property 3: marketplace createListing returns cached result on repeated key', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.uuid(),
      async (idempotencyKey) => {
        mockPrisma.businessTransaction.findUnique.mockResolvedValue({ cachedResponse: cachedListing });

        const result = await marketplaceService.createListing(
          { assetId: 'a1', quantity: 1, price: 100, currency: 'INR' },
          user,
          idempotencyKey,
        );

        expect(result).toEqual(cachedListing);
        expect(mockPrisma.marketplaceListing.create).not.toHaveBeenCalled();
      },
    ),
    { numRuns: 50 },
  );
});
