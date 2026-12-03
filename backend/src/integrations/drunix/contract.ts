import { LedgerRejection } from '../../lib/ledger/errors';
import type { LedgerCall } from '../../ports/ledger.port';
import { getGatewayConnection } from './gateway';

function call(name: string, args: string[]): LedgerCall {
  const [contract, fn] = name.split(':');
  if (!fn || !['AssetContract', 'QueryContract', 'IdentityContract', 'GovernanceContract'].includes(contract)) {
    throw new Error('Use a qualified Drunix contract method');
  }
  return { identity: 'relay', contract: contract as LedgerCall['contract'], fn, args };
}

export async function evaluateTransaction(name: string, ...args: string[]): Promise<Uint8Array> {
  const result = await (await getGatewayConnection()).evaluate(call(name, args));
  if (!result.ok) throw new LedgerRejection(result.code, result.message);
  return result.payload;
}
