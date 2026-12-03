import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify, type KeyObject } from 'crypto';

/** A dev or simulator key pair. Public key and seed are raw 32-byte values in standard Base64. */
export type Ed25519KeyPair = { publicKeyBase64: string; privateKeyBase64: string };

const b64url = (b64: string) => Buffer.from(b64, 'base64').toString('base64url');

export function generateEd25519(): Ed25519KeyPair {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pub = publicKey.export({ format: 'jwk' }) as { x: string };
  const priv = privateKey.export({ format: 'jwk' }) as { d: string };
  return {
    publicKeyBase64: Buffer.from(pub.x, 'base64url').toString('base64'),
    privateKeyBase64: Buffer.from(priv.d, 'base64url').toString('base64'),
  };
}

function privateKeyObject(pair: Ed25519KeyPair): KeyObject {
  return createPrivateKey({
    key: { kty: 'OKP', crv: 'Ed25519', d: b64url(pair.privateKeyBase64), x: b64url(pair.publicKeyBase64) },
    format: 'jwk',
  });
}

function publicKeyObject(publicKeyBase64: string): KeyObject {
  const raw = Buffer.from(publicKeyBase64, 'base64');
  if (raw.length !== 32) throw new Error('Ed25519 public key must be 32 bytes');
  return createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: raw.toString('base64url') }, format: 'jwk' });
}

/** The exact message the chaincode verifies: UTF-8 domain, a zero byte, then the payload. */
export function domainMessage(domain: string, payload: Uint8Array): Buffer {
  return Buffer.concat([Buffer.from(domain, 'utf8'), Buffer.from([0]), Buffer.from(payload)]);
}

export function signDomain(pair: Ed25519KeyPair, domain: string, payload: Uint8Array): string {
  return sign(null, domainMessage(domain, payload), privateKeyObject(pair)).toString('base64');
}

export function verifyDomain(publicKeyBase64: string, domain: string, payload: Uint8Array, signatureBase64: string): boolean {
  try {
    const signature = Buffer.from(signatureBase64, 'base64');
    if (signature.length !== 64) return false;
    return verify(null, domainMessage(domain, payload), publicKeyObject(publicKeyBase64), signature);
  } catch {
    return false;
  }
}
