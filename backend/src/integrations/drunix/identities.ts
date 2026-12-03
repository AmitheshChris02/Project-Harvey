// Loads the Fabric client identities the backend submits with (plan decision D3).
// The file maps identity names to MSP ID, certificate path and private key path (file or keystore dir).
import * as fs from 'fs';
import * as path from 'path';
import type { IdentityName } from '../../ports/ledger.port';

export type FabricIdentity = { name: IdentityName; mspId: string; certificatePem: string; privateKeyPem: string };

type IdentityFile = Partial<Record<IdentityName, { mspId: string; certPath: string; keyPath: string }>>;

function readKey(keyPath: string): string {
  const resolved = path.resolve(keyPath);
  if (fs.statSync(resolved).isDirectory()) {
    const file = fs.readdirSync(resolved).find((name) => name.endsWith('_sk') || name.endsWith('.pem'));
    if (!file) throw new Error(`No private key file in ${resolved}`);
    return fs.readFileSync(path.join(resolved, file), 'utf8');
  }
  return fs.readFileSync(resolved, 'utf8');
}

export function loadFabricIdentities(file: string): Record<IdentityName, FabricIdentity> {
  const resolved = path.resolve(file);
  if (!fs.existsSync(resolved)) throw new Error(`Drunix identities file not found: ${resolved}`);
  const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8')) as IdentityFile;
  const baseDir = path.dirname(resolved);
  const out = {} as Record<IdentityName, FabricIdentity>;
  for (const name of ['governance', 'relay', 'checker'] as IdentityName[]) {
    const entry = parsed[name];
    if (!entry) throw new Error(`Drunix identities file is missing "${name}"`);
    out[name] = {
      name,
      mspId: entry.mspId,
      certificatePem: fs.readFileSync(path.resolve(baseDir, entry.certPath), 'utf8'),
      privateKeyPem: readKey(path.resolve(baseDir, entry.keyPath)),
    };
  }
  return out;
}
