import { randomUUID } from 'crypto';

export const generateId = () => randomUUID();

export const generateIdempotencyKey = (prefix: string, ...parts: string[]) =>
  `${prefix}:${parts.join(':')}`;

export const toBuffer = (data: unknown) => Buffer.from(JSON.stringify(data));

export const fromBuffer = <T>(buf: Uint8Array): T => JSON.parse(Buffer.from(buf).toString('utf8'));
