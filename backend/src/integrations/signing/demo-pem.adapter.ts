import { createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { domainMessage } from '../../lib/crypto/ed25519';

const KEY_ALIASES: Record<string, string> = {
  'citi-signing': 'citi-custody',
};

/** Loads `<HARVEY_DEMO_KEY_DIR>/<keyId>.pem`. Key IDs are lowercase slugs, for example steelco-signing. */
export async function loadDemoSigner(keyId: string) {
  const directory = process.env.HARVEY_DEMO_KEY_DIR;
  if (!directory) throw new Error('Set HARVEY_DEMO_KEY_DIR to the enrolled demo keys');
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(keyId)) throw new Error('Invalid demo key ID');
  const actualKeyId = KEY_ALIASES[keyId] ?? keyId;
  const privateKey = createPrivateKey(await readFile(resolve(directory, `${actualKeyId}.pem`)));
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('Expected an Ed25519 demo key');
  const raw = createPublicKey(privateKey).export({ format: 'jwk' }).x;
  if (!raw) throw new Error('The demo key has no public component');
  return {
    keyId,
    publicKeyBase64: Buffer.from(raw, 'base64url').toString('base64'),
    sign: (domain: string, bytes: Uint8Array) => sign(null, domainMessage(domain, bytes), privateKey).toString('base64'),
  };
}
