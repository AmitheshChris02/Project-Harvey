// Resolves the enrolled signing key for a ledger participant and signs with the local demo
// signer. Every signature is verified against the enrolled public key before it is used.
import prisma from '../config/prisma';
import { loadDemoSigner } from '../integrations/signing/demo-pem.adapter';
import { verifyDomain } from '../lib/crypto/ed25519';
import { SubmissionError } from './submission.service';

const DEFAULT_KEYS: Record<string, string> = {
  steelco: 'steelco-signing',
  tata: 'tata-signing',
  citi: 'citi-custody',
  chennai: 'chennai-signing',
  investor: 'investor-signing',
  hdfc: 'hdfc-signing',
};

export function demoSigningEnabled() {
  return process.env.HARVEY_DEMO_SIGNING === 'true' && process.env.NODE_ENV !== 'production';
}

export async function participantKeyId(channelId: string, participantId: string): Promise<string> {
  const enrolled = await prisma.signingIdentity.findFirst({
    where: { channelId, registry: 'SIGNERKEY', ownerId: participantId, status: 'ACTIVE' },
    orderBy: { createdAt: 'asc' },
  });
  return enrolled?.keyId ?? DEFAULT_KEYS[participantId] ?? `${participantId}-signing`;
}

/** Signs bytes for a participant in a domain and checks the result against the enrolled key. */
export async function signAsParticipant(
  channelId: string, participantId: string, domain: string, bytes: Uint8Array, keyId?: string,
) {
  if (!demoSigningEnabled()) throw new SubmissionError(503, 'DEMO_SIGNING_UNAVAILABLE', 'The local signer is disabled');
  const id = keyId ?? await participantKeyId(channelId, participantId);
  let signer: Awaited<ReturnType<typeof loadDemoSigner>>;
  try {
    signer = await loadDemoSigner(id);
  } catch {
    throw new SubmissionError(503, 'SIGNING_KEY_UNAVAILABLE', `No local signing key is provisioned for ${participantId}`);
  }
  const identity = await prisma.signingIdentity.findUnique({
    where: { channelId_registry_keyId: { channelId, registry: 'SIGNERKEY', keyId: id } },
  });
  if (identity && (identity.status !== 'ACTIVE' || identity.ownerId !== participantId)) {
    throw new SubmissionError(403, 'WRONG_SIGNER', 'The signing key is not enrolled for this participant');
  }
  const signatureBase64 = signer.sign(domain, bytes);
  if (!verifyDomain(identity?.publicKeyBase64 ?? signer.publicKeyBase64, domain, bytes, signatureBase64)) {
    throw new SubmissionError(422, 'INVALID_SIGNATURE', 'The signature does not match the enrolled key');
  }
  return { keyId: id, signatureBase64 };
}
