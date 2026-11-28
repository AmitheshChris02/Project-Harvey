// Development-only custodial signer (plan decision D4). Holds seeded users' private keys so demos
// and tests can approve challenges without a browser wallet. Never enabled in production.
import { signDomain } from '../../lib/crypto/ed25519';
import type { DevKeyFile } from '../../config/dev-keys';
import type { WalletPort } from '../../ports/intake.ports';

export class DemoWalletAdapter implements WalletPort {
  constructor(private readonly keys: DevKeyFile) {}

  hasKey(keyId: string): boolean {
    return Boolean(this.keys.keys[keyId]);
  }

  async sign(keyId: string, domain: string, payload: Buffer): Promise<string> {
    const pair = this.keys.keys[keyId];
    if (!pair) throw new Error(`Demo wallet has no key ${keyId}`);
    return signDomain(pair, domain, payload);
  }
}
