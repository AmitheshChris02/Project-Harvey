import { evaluateTransaction, submitTransaction } from '../contract';
import type { TransactionResult } from '../types';

export async function issueBond(bondId: string, payload: string): Promise<TransactionResult> {
  return submitTransaction('IssueBond', bondId, payload);
}
export async function getBondHoldings(bondId: string): Promise<Uint8Array> {
  return evaluateTransaction('GetBondHoldings', bondId);
}
export async function reserveUnits(bondId: string, buyerId: string, units: string, expiresAt: string): Promise<TransactionResult> {
  return submitTransaction('ReserveUnits', bondId, buyerId, units, expiresAt);
}
export async function releaseReservation(reservationId: string): Promise<TransactionResult> {
  return submitTransaction('ReleaseReservation', reservationId);
}
export async function transferBondUnits(bondId: string, sellerId: string, buyerId: string, units: string): Promise<TransactionResult> {
  return submitTransaction('TransferBondUnits', bondId, sellerId, buyerId, units);
}
export async function createRecordDateSnapshot(bondId: string, recordDate: string): Promise<TransactionResult> {
  return submitTransaction('CreateBondRecordDateSnapshot', bondId, recordDate);
}
