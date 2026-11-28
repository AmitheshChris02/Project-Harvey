// Creates backend/.keys/dev-keys.json with an Ed25519 key pair for every catalog key.
// Existing keys are kept so ledger enrollments stay valid. Delete the file to rotate everything.
import 'dotenv/config';
import * as path from 'path';
import { ensureDevKeys } from '../src/config/dev-keys';

const file = path.resolve(process.env.DEV_KEYS_FILE ?? './.keys/dev-keys.json');
const keys = ensureDevKeys(file);
console.log(`Dev keys ready: ${Object.keys(keys.keys).length} keys in ${file}`);
