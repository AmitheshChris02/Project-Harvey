// Feature: marketplace-domain-apis, Property 4: Audit Trail Completeness
import * as fc from 'fast-check';
import mockPrisma from '../__mocks__/prisma';

jest.mock('../../config/prisma');

import * as assetRepository from '../../repositories/asset.repository';
import * as invoiceRepository from '../../repositories/invoice.repository';
import * as bondRepository from '../../repositories/bond.repository';
import type { AuthenticatedUser } from '../../types';

const user: AuthenticatedUser = {
  id: 'u1', name: 'T', email: 't@t.com', role: 'ORIGINATOR',
  organizationId: 'org-1', organization: 'O', mspId: 'M',
  permissions: ['assets:create'], allowedWorkspaces: ['marketplace'],
};

function makeAssetRow(overrides = {}) {
  return {
    assetId: 'a1', assetType: 'INVOICE', legalInstrumentType: 'INV',
    faceValue: { toString: () => '1000' }, currency: 'INR',
    issueDate: new Date('2024-01-01'), dueDateOrMaturity: new Date('2025-01-01'),
    verificationStatus: 'PENDING', pledgeStatus: 'FREE', lifecycleStatus: 'DRAFT',
    ledgerState: 'DRAFT', ledgerTxId: null, issuerOrOriginatorId: 'org-1',
    obligorId: 'org-2', currentOwnerId: 'org-1', transferRestrictions: [],
    invoiceDetails: null, bondDetails: null, documents: [],
    createdAt: new Date(), updatedAt: new Date(),
    ...overrides,
  };
}

beforeEach(() => jest.clearAllMocks());

test('Property 4: createAsset always writes BusinessTransaction + Event + AuditEvent', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        faceValue: fc.float({ min: 1, max: 1_000_000, noNaN: true }),
        currency: fc.constantFrom('INR', 'USD'),
        obligorId: fc.uuid(),
      }),
      async (vars) => {
        mockPrisma.businessTransaction.findUnique.mockResolvedValue(null);
        mockPrisma.asset.create.mockResolvedValue(makeAssetRow({ currency: vars.currency, obligorId: vars.obligorId }));
        mockPrisma.businessTransaction.create.mockResolvedValue({ id: 'biz-1' });
        mockPrisma.businessTransactionEvent.create.mockResolvedValue({});
        mockPrisma.auditEvent.create.mockResolvedValue({});

        await assetRepository.createAssetWithTransaction({
          input: {
            assetType: 'INVOICE', legalInstrumentType: 'INV',
            faceValue: vars.faceValue, currency: vars.currency,
            issueDate: new Date('2024-01-01'), dueDateOrMaturity: new Date('2025-01-01'),
            obligorId: vars.obligorId,
          },
          user,
          idempotencyKey: `k-${Math.random()}`,
        });

        // Must have written exactly one BusinessTransaction
        expect(mockPrisma.businessTransaction.create).toHaveBeenCalledTimes(1);
        const bizTxCall = (mockPrisma.businessTransaction.create as jest.Mock).mock.calls[0][0];
        expect(bizTxCall.data.type).toBe('ASSET_CREATION');

        // Must have written at least one BusinessTransactionEvent
        expect(mockPrisma.businessTransactionEvent.create).toHaveBeenCalledTimes(1);

        // Must have written at least one AuditEvent with correct fields
        expect(mockPrisma.auditEvent.create).toHaveBeenCalledTimes(1);
        const auditCall = (mockPrisma.auditEvent.create as jest.Mock).mock.calls[0][0];
        expect(auditCall.data.action).toBe('CREATE_ASSET');
        expect(auditCall.data.outcome).toBe('SUCCESS');
        expect(auditCall.data.actor).toBe(user.id);
        expect(auditCall.data.organizationId).toBe(user.organizationId);

        jest.clearAllMocks();
      },
    ),
    { numRuns: 100 },
  );
});

test('Property 4: createInvoice always writes BusinessTransaction + Event + AuditEvent', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.record({ invoiceNumber: fc.string({ minLength: 1, maxLength: 20 }) }),
      async (vars) => {
        mockPrisma.businessTransaction.findUnique.mockResolvedValue(null);
        mockPrisma.asset.create.mockResolvedValue(makeAssetRow());
        mockPrisma.invoiceDetail.create.mockResolvedValue({});
        mockPrisma.asset.findUnique.mockResolvedValue(makeAssetRow({ invoiceDetails: { invoiceNumber: vars.invoiceNumber, supplierId: 's', buyerId: 'b', deliveryReference: 'd', paymentTerms: 30, acknowledgementStatus: 'PENDING', disputeReason: null, purchaseStatus: 'NONE' } }));
        mockPrisma.businessTransaction.create.mockResolvedValue({ id: 'biz-1' });
        mockPrisma.businessTransactionEvent.create.mockResolvedValue({});
        mockPrisma.auditEvent.create.mockResolvedValue({});

        await invoiceRepository.createInvoiceWithTransaction({
          input: {
            invoiceNumber: vars.invoiceNumber, buyerId: 'b', supplierId: 's',
            deliveryReference: 'd', paymentTerms: 30, faceValue: 1000,
            currency: 'INR', issueDate: new Date('2024-01-01'),
            dueDateOrMaturity: new Date('2025-01-01'),
          },
          user,
          idempotencyKey: `k-${Math.random()}`,
        });

        expect(mockPrisma.businessTransaction.create).toHaveBeenCalledTimes(1);
        expect(mockPrisma.businessTransactionEvent.create).toHaveBeenCalledTimes(1);
        expect(mockPrisma.auditEvent.create).toHaveBeenCalledTimes(1);
        const auditCall = (mockPrisma.auditEvent.create as jest.Mock).mock.calls[0][0];
        expect(auditCall.data.outcome).toBe('SUCCESS');

        jest.clearAllMocks();
      },
    ),
    { numRuns: 100 },
  );
});
