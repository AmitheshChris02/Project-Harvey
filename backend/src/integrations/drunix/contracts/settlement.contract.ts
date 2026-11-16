import { submitTransaction } from '../contract';
import type { TransactionResult } from '../types';

export async function recordSettlement(assetId: string, settlementRef: string): Promise<TransactionResult> {
  return submitTransaction('RecordSettlement', assetId, settlementRef);
}
export async function redeemAsset(assetId: string): Promise<TransactionResult> {
  return submitTransaction('RedeemAsset', assetId);
}
export async function recordCouponPayment(assetId: string, couponRef: string): Promise<TransactionResult> {
  return submitTransaction('RecordCouponPayment', assetId, couponRef);
}
