// Feature: marketplace-domain-apis, Property 1: Asset Creation Round-Trip
import * as fc from 'fast-check';
import mockPrisma from '../__mocks__/prisma';

jest.mock('../../config/prisma');

import * as assetRepository from '../../repositories/asset.repository';
import type { AuthenticatedUser } from '../../types';

const baseUser: AuthenticatedUser = {
  id: 'user-1', name: 'Test', email: 'test@test.com',
  role: 'ORIGINATOR', organizationId: 'org-1', organization: 'OrgA',
  mspId: 'OrgAMSP', permissions: ['assets:create'], allowedWorkspaces: ['marketplace'],
};

beforeEach(() => jest.clearAllMocks());

test('Property 1: created asset fields match inputs and system defaults are correct', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        assetType: fc.constantFrom('INVOICE', 'MUNICIPAL_BOND'),
        legalInstrumentType: fc.string({ minLength: 1, maxLength: 30 }),
        faceValue: fc.double({ min: 0.01, max: 1_000_000, noNaN: true }),
        currency: fc.constantFrom('INR', 'USD'),
        issueDate: fc.date({ min: new Date('2020-01-01'), max: new Date('2024-01-01'), noInvalidDate: true }),
        dueDateOrMaturity: fc.date({ min: new Date('2024-01-02'), max: new Date('2030-01-01'), noInvalidDate: true }),
        obligorId: fc.uuid(),
      }),
      async (input) => {
        const idempotencyKey = `idem-${Math.random()}`;

        // idempotency miss
        mockPrisma.businessTransaction.findUnique.mockResolvedValue(null);

        const expectedResponse = {
          assetId: 'asset-abc',
          assetType: input.assetType,
          legalInstrumentType: input.legalInstrumentType,
          faceValue: String(input.faceValue),
          currency: input.currency,
          issueDate: input.issueDate.toISOString(),
          dueDateOrMaturity: input.dueDateOrMaturity.toISOString(),
          verificationStatus: 'PENDING',
          pledgeStatus: 'FREE',
          lifecycleStatus: 'DRAFT',
          ledgerState: 'DRAFT',
          ledgerTxId: null,
          issuerOrOriginatorId: baseUser.organizationId,
          obligorId: input.obligorId,
          currentOwnerId: baseUser.organizationId,
          transferRestrictions: [],
          invoiceDetails: null,
          bondDetails: null,
          documents: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        // $transaction calls the callback — mock asset.create to return the shape
        mockPrisma.asset.create.mockResolvedValue({
          ...expectedResponse,
          faceValue: { toString: () => String(input.faceValue) },
          issueDate: input.issueDate,
          dueDateOrMaturity: input.dueDateOrMaturity,
          createdAt: new Date(),
          updatedAt: new Date(),
          invoiceDetails: null,
          bondDetails: null,
          documents: [],
        });
        mockPrisma.businessTransaction.create.mockResolvedValue({ id: 'biz-1' });
        mockPrisma.businessTransactionEvent.create.mockResolvedValue({});
        mockPrisma.auditEvent.create.mockResolvedValue({});

        const result = await assetRepository.createAssetWithTransaction({
          input: { ...input, issueDate: input.issueDate, dueDateOrMaturity: input.dueDateOrMaturity },
          user: baseUser,
          idempotencyKey,
        });

        // System defaults must always be set regardless of input
        expect(result.verificationStatus).toBe('PENDING');
        expect(result.pledgeStatus).toBe('FREE');
        expect(result.lifecycleStatus).toBe('DRAFT');
        expect(result.ledgerState).toBe('DRAFT');
        expect(result.ledgerTxId).toBeNull();
        expect(result.issuerOrOriginatorId).toBe(baseUser.organizationId);
        expect(result.currentOwnerId).toBe(baseUser.organizationId);

        // Supplied fields must be preserved
        expect(result.assetType).toBe(input.assetType);
        expect(result.currency).toBe(input.currency);
        expect(result.obligorId).toBe(input.obligorId);
      },
    ),
    { numRuns: 100 },
  );
});
