import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

const folder = () => path.resolve(process.env.PRIVATE_DOCUMENT_DIR ?? '.private-documents');

function localPath(key: string): string {
  if (!/^[0-9a-f-]{36}\.pdf$/.test(key)) throw new Error('Invalid document key');
  return path.join(folder(), key);
}

export async function saveDocument(bytes: Buffer): Promise<string> {
  await mkdir(folder(), { recursive: true, mode: 0o700 });
  const key = `${randomUUID()}.pdf`;
  await writeFile(localPath(key), bytes, { flag: 'wx', mode: 0o600 });
  return key;
}

export function readDocument(key: string): Promise<Buffer> {
  return readFile(localPath(key));
}

export async function discardDocument(key: string): Promise<void> {
  try {
    await unlink(localPath(key));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}
