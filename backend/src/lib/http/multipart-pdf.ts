import Busboy from 'busboy';
import path from 'node:path';
import type { Request } from 'express';

export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MiB

export class PdfUploadError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = 'PdfUploadError';
  }
}

export function assertValidPdfBytes(bytes: Buffer): void {
  if (!bytes.length) {
    throw new PdfUploadError(400, 'FILE_REQUIRED', 'A PDF document is required');
  }
  if (bytes.length > MAX_PDF_BYTES) {
    throw new PdfUploadError(413, 'PDF_TOO_LARGE', 'The PDF exceeds 10 MiB');
  }
  if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new PdfUploadError(415, 'INVALID_PDF', 'The upload must be a PDF');
  }
}

export function parseMultipartPdf(req: Request, defaultFileName = 'document.pdf'): Promise<{ fileName: string; bytes: Buffer }> {
  if (!req.is('multipart/form-data')) {
    return Promise.reject(new PdfUploadError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Use multipart/form-data with a file field'));
  }
  return new Promise((resolve, reject) => {
    let parser: ReturnType<typeof Busboy>;
    try {
      parser = Busboy({ headers: req.headers, limits: { files: 2, fields: 0, parts: 2, fileSize: MAX_PDF_BYTES + 1 } });
    } catch {
      reject(new PdfUploadError(400, 'INVALID_MULTIPART', 'The multipart body is malformed'));
      return;
    }

    let fileName = '';
    let problem: PdfUploadError | undefined;
    const chunks: Buffer[] = [];

    parser.on('file', (field, stream, info) => {
      if (field !== 'file' || fileName) {
        problem = new PdfUploadError(400, 'INVALID_FILE_FIELD', 'Send exactly one file in the file field');
        stream.resume();
        return;
      }
      fileName = path.basename(info.filename || defaultFileName).replace(/[\x00-\x1f\x7f]/g, '_').slice(0, 255);
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('limit', () => { problem = new PdfUploadError(413, 'PDF_TOO_LARGE', 'The PDF exceeds 10 MiB'); });
      stream.on('error', reject);
    });
    parser.on('fieldsLimit', () => {
      problem = new PdfUploadError(400, 'INVALID_FILE_FIELD', 'Send only the file field');
    });
    parser.on('filesLimit', () => {
      problem = new PdfUploadError(400, 'INVALID_FILE_FIELD', 'Send exactly one file');
    });
    parser.on('partsLimit', () => {
      problem ??= new PdfUploadError(400, 'INVALID_MULTIPART', 'Send exactly one file part');
    });
    parser.on('error', () => reject(new PdfUploadError(400, 'INVALID_MULTIPART', 'The multipart body is malformed')));
    req.once('aborted', () => parser.destroy(new Error('Upload disconnected')));
    req.once('error', (error) => parser.destroy(error));
    parser.on('close', () => {
      const bytes = Buffer.concat(chunks);
      if (problem) reject(problem);
      else if (bytes.length > MAX_PDF_BYTES) reject(new PdfUploadError(413, 'PDF_TOO_LARGE', 'The PDF exceeds 10 MiB'));
      else if (!fileName || !bytes.length) reject(new PdfUploadError(400, 'FILE_REQUIRED', 'A PDF document is required'));
      else {
        try {
          assertValidPdfBytes(bytes);
          resolve({ fileName, bytes });
        } catch (err) {
          reject(err);
        }
      }
    });
    req.pipe(parser);
  });
}
