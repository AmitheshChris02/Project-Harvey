import { PrismaClient } from '@prisma/client';
import { ConflictError } from '../utils/errors';

type TxClient = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

export interface InvoiceTransferParams {
  assetId: string;
  buyerOrgId: string;
  sellerOrgId: string;
  amount: number;
  currency?: string;
}

export interface BondUnitTransferParams {
  assetId: string;
  buyerOrgId: string;
  sellerOrgId: string;
  units: number;
  amount: number;
  currency?: string;
  isPrimaryIssuance?: boolean;
}

export interface MarketplaceTransferParams {
  assetId: string;
  assetType: string;
  buyerOrgId: string;
  sellerOrgId: string;
  quantity: number;
  amount: number;
  currency?: string;
}

// ---------------------------------------------------------------------------
// simulateInvoiceOwnershipTransfer
// Requirements: 12.2, 24.2
// ---------------------------------------------------------------------------
export async function simulateInvoiceOwnershipTransfer(
  params: InvoiceTransferParams,
  tx: TxClient,
): Promise<void> {
  const { assetId, buyerOrgId, sellerOrgId, amount, currency = 'INR' } = params;

  await tx.asset.update({
    where: { assetId },
    data: { currentOwnerId: buyerOrgId, lifecycleStatus: 'SETTLED' },
  });

  await tx.invoiceDetail.update({
    where: { assetId },
    data: { purchaseStatus: 'FINANCED' },
  });

  await tx.settlementWorkflow.create({
    data: {
      assetId,
      buyerId: buyerOrgId,
      sellerId: sellerOrgId,
      amount,
      currency,
      state: 'COMPLETED',
      expiresAt: new Date(Date.now() + 1000),
      completedAt: new Date(),
    },
  });
}

// ---------------------------------------------------------------------------
// simulateBondUnitTransfer
// Requirements: 16.2, 24.2
// ---------------------------------------------------------------------------
export async function simulateBondUnitTransfer(
  params: BondUnitTransferParams,
  tx: TxClient,
): Promise<void> {
  const { assetId, buyerOrgId, sellerOrgId, units, amount, currency = 'INR', isPrimaryIssuance = false } = params;

  if (!isPrimaryIssuance) {
    // Secondary transfer: debit seller holding
    const sellerHolding = await tx.bondHolding.findFirst({
      where: { assetId, holderId: sellerOrgId },
    });

    if (!sellerHolding || sellerHolding.units < units) {
      throw new ConflictError('Seller does not hold sufficient bond units');
    }

    await tx.bondHolding.update({
      where: { id: sellerHolding.id },
      data: { units: { decrement: units } },
    });
  }

  // Credit buyer holding
  const buyerHolding = await tx.bondHolding.findFirst({
    where: { assetId, holderId: buyerOrgId },
  });

  if (buyerHolding) {
    await tx.bondHolding.update({
      where: { id: buyerHolding.id },
      data: { units: { increment: units } },
    });
  } else {
    await tx.bondHolding.create({
      data: { assetId, holderId: buyerOrgId, units },
    });
  }

  await tx.settlementWorkflow.create({
    data: {
      assetId,
      buyerId: buyerOrgId,
      sellerId: sellerOrgId,
      amount,
      currency,
      state: 'COMPLETED',
      expiresAt: new Date(Date.now() + 1000),
      completedAt: new Date(),
    },
  });
}

// ---------------------------------------------------------------------------
// simulateMarketplaceTransfer
// Requirements: 19.3, 24.2
// ---------------------------------------------------------------------------
export async function simulateMarketplaceTransfer(
  params: MarketplaceTransferParams,
  tx: TxClient,
): Promise<void> {
  const { assetType, assetId, buyerOrgId, sellerOrgId, quantity, amount, currency } = params;

  if (assetType === 'INVOICE') {
    await simulateInvoiceOwnershipTransfer({ assetId, buyerOrgId, sellerOrgId, amount, currency }, tx);
  } else {
    await simulateBondUnitTransfer(
      { assetId, buyerOrgId, sellerOrgId, units: quantity, amount, currency, isPrimaryIssuance: false },
      tx,
    );
  }
}
