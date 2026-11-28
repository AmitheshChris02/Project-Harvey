import * as fs from 'fs/promises';
import * as path from 'path';
import type { StoragePort } from '../../ports/intake.ports';

const SAFE_KEY = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,255}$/;

/** Private document storage on the local filesystem. Writes are atomic (temp file + rename). */
export class LocalStorageAdapter implements StoragePort {
  constructor(private readonly root: string) {}

  private resolve(key: string): string {
    if (!SAFE_KEY.test(key) || key.includes('..')) throw new Error(`Invalid storage key ${key}`);
    return path.join(path.resolve(this.root), key);
  }

  async put(key: string, bytes: Buffer): Promise<void> {
    const target = this.resolve(key);
    if (await this.exists(key)) return;
    await fs.mkdir(path.dirname(target), { recursive: true });
    const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(temp, bytes, { mode: 0o600 });
    await fs.rename(temp, target);
  }

  async get(key: string): Promise<Buffer> {
    return fs.readFile(this.resolve(key));
  }

  async exists(key: string): Promise<boolean> {
    try {
      await fs.access(this.resolve(key));
      return true;
    } catch {
      return false;
    }
  }
}
