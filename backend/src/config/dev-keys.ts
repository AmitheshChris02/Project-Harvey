// Development key store: Ed25519 key pairs for every catalog key, kept in a git-ignored JSON file.
// Production signers hold their own private keys; only public keys enter the database and ledger.
import * as fs from 'fs';
import * as path from 'path';
import { generateEd25519, type Ed25519KeyPair } from '../lib/crypto/ed25519';
import { KEYS } from './ledger-catalog';

export type DevKeyFile = { version: 1; keys: Record<string, Ed25519KeyPair> };

export function readDevKeys(file: string): DevKeyFile | null {
  if (!fs.existsSync(file)) return null;
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as DevKeyFile;
  if (parsed.version !== 1 || typeof parsed.keys !== 'object') throw new Error(`Unsupported dev key file ${file}`);
  return parsed;
}

/** Returns the dev key file, creating keys for any catalog key that is missing. */
export function ensureDevKeys(file: string): DevKeyFile {
  const existing = readDevKeys(file) ?? { version: 1 as const, keys: {} };
  let changed = false;
  for (const entry of KEYS) {
    if (!existing.keys[entry.keyId]) {
      existing.keys[entry.keyId] = generateEd25519();
      changed = true;
    }
  }
  if (changed) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(existing, null, 2), { mode: 0o600 });
  }
  return existing;
}
