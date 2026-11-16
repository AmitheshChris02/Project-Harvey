import * as fs from 'fs';
import * as path from 'path';

// Loads the permitted organization identity and signer from secure configuration.
// Never expose private keys to the browser or frontend.

export function loadCertificate(): string {
  const certPath = process.env.DRUNIX_CERT_PATH;
  if (!certPath) throw new Error('DRUNIX_CERT_PATH not set');
  return fs.readFileSync(path.resolve(certPath), 'utf8');
}

export function loadPrivateKey(): string {
  const keyDir = process.env.DRUNIX_KEY_PATH;
  if (!keyDir) throw new Error('DRUNIX_KEY_PATH not set');
  const files = fs.readdirSync(path.resolve(keyDir));
  const keyFile = files.find(f => f.endsWith('_sk') || f.endsWith('.pem'));
  if (!keyFile) throw new Error('No private key file found in DRUNIX_KEY_PATH');
  return fs.readFileSync(path.resolve(keyDir, keyFile), 'utf8');
}

export function getMspId(): string {
  const msp = process.env.DRUNIX_MSP_ID;
  if (!msp) throw new Error('DRUNIX_MSP_ID not set');
  return msp;
}
