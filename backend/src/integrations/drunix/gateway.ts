import type { LedgerPort } from '../../ports/ledger.port';
import { GatewayLedgerAdapter } from './gateway.adapter';
import { EmulatorLedgerAdapter } from './emulator.adapter';
import { loadFabricIdentities } from './identities';

let ledger: LedgerPort | undefined;

export async function getGatewayConnection(): Promise<LedgerPort> {
  if (ledger) return ledger;
  const channel = process.env.DRUNIX_CHANNEL ?? 'harvey';
  if (process.env.LEDGER_MODE === 'emulator') {
    ledger = new EmulatorLedgerAdapter(process.env.LEDGER_EMULATOR_URL ?? 'http://127.0.0.1:7545', channel);
    return ledger;
  }
  const identityFile = process.env.DRUNIX_IDENTITIES_FILE;
  const tlsCertPath = process.env.DRUNIX_PEER_TLS_CERT_PATH;
  if (!identityFile || !tlsCertPath) {
    throw new Error('Configure DRUNIX_IDENTITIES_FILE and DRUNIX_PEER_TLS_CERT_PATH for Gateway mode');
  }
  ledger = new GatewayLedgerAdapter({
    channel,
    chaincode: process.env.DRUNIX_CHAINCODE ?? 'trusted-asset',
    peerEndpoint: process.env.DRUNIX_PEER_ENDPOINT ?? 'localhost:7051',
    peerHostAlias: process.env.DRUNIX_PEER_HOST_ALIAS ?? 'peer0.org1.example.com',
    tlsCertPath,
    identities: loadFabricIdentities(identityFile),
    timeouts: { evaluate: 5000, endorse: 15000, submit: 15000, commit: 30000 },
  });
  return ledger;
}

export async function closeGateway(): Promise<void> {
  await ledger?.close();
  ledger = undefined;
}
