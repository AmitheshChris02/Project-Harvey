import { submitTransaction } from '../contract';
import type { TransactionResult } from '../types';

export async function acknowledgeInvoice(invoiceId: string, ref: string): Promise<TransactionResult> {
  return submitTransaction('AcknowledgeInvoice', invoiceId, ref);
}
export async function disputeInvoice(invoiceId: string, reason: string): Promise<TransactionResult> {
  return submitTransaction('DisputeInvoice', invoiceId, reason);
}
export async function verifyAsset(assetId: string, verifierRef: string): Promise<TransactionResult> {
  return submitTransaction('VerifyAsset', assetId, verifierRef);
}
export async function pledgeAsset(assetId: string, lender: string, obligationRef: string, amount: string): Promise<TransactionResult> {
  return submitTransaction('PledgeAsset', assetId, lender, obligationRef, amount);
}
export async function releasePledge(assetId: string): Promise<TransactionResult> {
  return submitTransaction('ReleasePledge', assetId);
}
