import { createHash } from 'crypto';

export const sha256Bytes = (data: Uint8Array | string): Buffer => createHash('sha256').update(data).digest();
export const sha256Hex = (data: Uint8Array | string): string => sha256Bytes(data).toString('hex');
export const hexToBytes = (hex: string): Buffer => Buffer.from(hex, 'hex');
export const bytesToHex = (bytes: Uint8Array): string => Buffer.from(bytes).toString('hex');
