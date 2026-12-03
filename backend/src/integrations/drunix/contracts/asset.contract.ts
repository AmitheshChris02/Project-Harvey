import { evaluateTransaction } from '../contract';

export async function readAsset(assetId: string): Promise<Uint8Array> {
  return evaluateTransaction('QueryContract:ReadAsset', assetId);
}
