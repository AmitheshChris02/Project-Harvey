import { createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { domainMessage } from '../../lib/crypto/ed25519';

export async function loadDemoSigner(keyId: 'steelco-signing' | 'demo-issuer' | 'tata-signing' | 'citi-custody' | 'citi-valuation') {
  const directory = process.env.HARVEY_DEMO_KEY_DIR;
  if (!directory) throw new Error('Set HARVEY_DEMO_KEY_DIR to the enrolled demo keys');
  const privateKey = createPrivateKey(await readFile(resolve(directory, `${keyId}.pem`)));
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('Expected an Ed25519 demo key');
  const raw = createPublicKey(privateKey).export({ format: 'jwk' }).x;
  if (!raw) throw new Error('The demo key has no public component');
  return {
    publicKeyBase64: Buffer.from(raw, 'base64url').toString('base64'),
    sign: (domain: string, bytes: Uint8Array) => sign(null, domainMessage(domain, bytes), privateKey).toString('base64'),
  };
}
