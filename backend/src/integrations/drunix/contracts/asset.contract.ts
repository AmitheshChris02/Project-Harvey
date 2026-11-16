import { evaluateTransaction, submitTransaction } from '../contract';
import type { TransactionResult } from '../types';

export async function createAsset(assetId: string, payload: string): Promise<TransactionResult> {
  return submitTransaction('CreateAsset', assetId, payload);
}
export async function readAsset(assetId: string): Promise<Uint8Array> {
  return evaluateTransaction('ReadAsset', assetId);
}
export async function getAssetStatus(assetId: string): Promise<Uint8Array> {
  return evaluateTransaction('GetAssetStatus', assetId);
}
export async function getOwnershipHistory(assetId: string): Promise<Uint8Array> {
  return evaluateTransaction('GetOwnershipHistory', assetId);
}
export async function transferOwnership(assetId: string, newOwnerId: string): Promise<TransactionResult> {
  return submitTransaction('TransferOwnership', assetId, newOwnerId);
}
