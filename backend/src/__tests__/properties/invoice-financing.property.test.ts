// Feature: marketplace-domain-apis, Property 5: Duplicate-Financing Prevention
import * as fc from 'fast-check';
import mockPrisma from '../__mocks__/prisma';

jest.mock('../../config/prisma');

import * as invoiceService from '../../services/invoice.service';
import { ConflictError } from '../../utils/errors';
import type { AuthenticatedUser } from '../../types';

const user: AuthenticatedUser = {
  id: 'u1', name: 'T', email: 't@t.com', role: 'ORIGINATOR',
  organizationId: 'org-1', organization: 'O', mspId: 'M',
  permissions: ['invoices:request-purchase', 'invoices:offer', 'invoices:accept-offer'],
  allowedWorkspaces: ['marketplace'],
};

// A fully-financed invoice returned by findInvoiceById
const financedInvoice = {
  assetId: 'inv-1',
  assetType: 'INVOICE',
  verificationStatus: 'VERIFIED',
  pledgeStatus: 'FREE',
  lifecycleStatus: 'SETTLED',
  invoiceDetails: {
    purchaseStatus: 'FINANCED',
    acknowledgementStatus: 'ACKNOWLEDGED',
    disputeReason: null,
  },
};

beforeEach(() => {
  jest.clearAllMocks();
  // idempotency miss so we always reach the domain check
  mockPrisma.businessTransaction.findUnique.mockResolvedValue(null);
  // findInvoiceById path: asset.findUnique
  mockPrisma.asset.findUnique.mockResolvedValue({
    ...financedInvoice,
    faceValue: { toString: () => '1000' },
    currency: 'INR',
    issueDate: new Date(),
    dueDateOrMaturity: new Date(),
    ledgerState: 'DRAFT',
    ledgerTxId: null,
    issuerOrOriginatorId: 'org-1',
    obligorId: 'org-2',
    currentOwnerId: 'org-financier',
    transferRestrictions: [],
    bondDetails: null,
    documents: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    invoiceDetails: financedInvoice.invoiceDetails,
  });
});

test('Property 5: requestPurchase on FINANCED invoice always throws ConflictError', async () => {
  await fc.assert(
    fc.asyncProperty(fc.uuid(), async (idempotencyKey) => {
      await expect(
        invoiceService.requestPurchase('inv-1', {}, user, idempotencyKey),
      ).rejects.toBeInstanceOf(ConflictError);
    }),
    { numRuns: 100 },
  );
});

test('Property 5: makeOffer on FINANCED invoice always throws ConflictError', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.uuid(),
      fc.float({ min: 1, max: 100_000, noNaN: true }),
      async (idempotencyKey, amount) => {
        await expect(
          invoiceService.makeOffer('inv-1', { amount }, user, idempotencyKey),
        ).rejects.toBeInstanceOf(ConflictError);
      },
    ),
    { numRuns: 100 },
  );
});

test('Property 5: acceptOffer on FINANCED invoice always throws ConflictError', async () => {
  await fc.assert(
    fc.asyncProperty(fc.uuid(), async (idempotencyKey) => {
      await expect(
        invoiceService.acceptOffer('inv-1', { businessTransactionId: 'biz-1' }, user, idempotencyKey),
      ).rejects.toBeInstanceOf(ConflictError);
    }),
    { numRuns: 100 },
  );
});
