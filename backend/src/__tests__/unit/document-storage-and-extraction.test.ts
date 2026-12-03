import { randomUUID } from 'node:crypto';
import { extractBond, extractInvoice } from '../../integrations/documents/extractor';
import { computeSha256, PostgresDocumentStore } from '../../integrations/documents/postgres-store';
import { assertValidPdfBytes, MAX_PDF_BYTES } from '../../lib/http/multipart-pdf';
import { buildSampleBondPdf, buildSampleInvoicePdf, buildTextPdf } from '../../lib/pdf/minimal-pdf';
import { DocumentStoreError } from '../../ports/document-store.port';
import { reviewBondDraft, reviewDraft } from '../../validators/submission.validator';

function createMemoryBlobClient() {
  const rows = new Map<string, { id: string; content: Buffer; sizeBytes: bigint; sha256: string }>();
  const client = {
    rows,
    documentBlob: {
      create: async ({ data }: { data: { content: Buffer; sizeBytes: bigint; sha256: string } }) => {
        const id = randomUUID();
        rows.set(id, { id, content: Buffer.from(data.content), sizeBytes: data.sizeBytes, sha256: data.sha256 });
        return { id };
      },
      findUnique: async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null,
    },
  };
  return client;
}

describe('PostgresDocumentStore (BYTEA DocumentStore port)', () => {
  it('stores and retrieves PDF bytes with exact SHA-256 and byte-length integrity', async () => {
    const mock = createMemoryBlobClient();
    const store = new PostgresDocumentStore(mock as any);
    const pdf = buildSampleInvoicePdf();

    const stored = await store.put(pdf);
    expect(stored.sizeBytes).toBe(BigInt(pdf.length));
    expect(stored.sha256).toBe(computeSha256(pdf));

    const roundTrip = await store.get(stored.blobId);
    expect(roundTrip.equals(pdf)).toBe(true);
  });

  it('rejects malformed blob IDs, missing blobs, and corrupted blobs', async () => {
    const mock = createMemoryBlobClient();
    const store = new PostgresDocumentStore(mock as any);

    await expect(store.get('not-a-uuid')).rejects.toMatchObject({
      name: 'DocumentStoreError',
      code: 'INVALID_BLOB_ID',
    } satisfies Partial<DocumentStoreError>);

    await expect(store.get(randomUUID())).rejects.toMatchObject({
      code: 'BLOB_NOT_FOUND',
    });

    const pdf = buildSampleBondPdf();
    const stored = await store.put(pdf);
    const row = mock.rows.get(stored.blobId)!;
    row.content = Buffer.concat([row.content, Buffer.from('tamper')]);

    await expect(store.get(stored.blobId)).rejects.toMatchObject({
      code: 'BLOB_CORRUPTED',
    });
  });
});

describe('PDF upload validation', () => {
  it('accepts valid PDFs and rejects empty, non-PDF, and oversized payloads', () => {
    expect(() => assertValidPdfBytes(buildSampleInvoicePdf())).not.toThrow();
    expect(() => assertValidPdfBytes(Buffer.alloc(0))).toThrow(expect.objectContaining({ status: 400, code: 'FILE_REQUIRED' }));
    expect(() => assertValidPdfBytes(Buffer.from('<html>not a pdf</html>'))).toThrow(expect.objectContaining({ status: 415, code: 'INVALID_PDF' }));
    expect(() => assertValidPdfBytes(Buffer.alloc(MAX_PDF_BYTES + 1, 0x25))).toThrow(expect.objectContaining({ status: 413, code: 'PDF_TOO_LARGE' }));
  });
});

describe('Invoice and Municipal Bond PDF extraction', () => {
  it('extracts all invoice fields from a generated invoice PDF with zero review issues', async () => {
    const pdf = buildSampleInvoicePdf({
      invoiceNumber: 'INV-2026-0999',
      supplierName: 'SteelCo Pvt Ltd',
      payerName: 'Tata Motors Ltd',
      invoiceDate: '2026-11-01',
      dueDate: '2026-12-15',
      amountMinor: '7250000',
    });
    const extracted = await extractInvoice(pdf);
    expect(extracted.issues).toEqual([]);
    expect(extracted.fields).toEqual({
      invoiceNumber: 'INV-2026-0999',
      supplierName: 'SteelCo Pvt Ltd',
      payerName: 'Tata Motors Ltd',
      invoiceDate: '2026-11-01',
      dueDate: '2026-12-15',
      amountMinor: '7250000',
      currency: 'INR',
    });
  });

  it('extracts all municipal bond fields from a generated bond offering PDF with zero review issues', async () => {
    const pdf = buildSampleBondPdf({
      issuanceReference: 'chennai-2026-07',
      issuerName: 'Chennai Municipal Corporation',
      faceValueMinor: '100000000',
      issueDate: '2026-12-03',
      maturityDate: '2027-12-03',
      description: 'Stormwater drainage modernization phase II',
    });
    const extracted = await extractBond(pdf);
    expect(extracted.issues).toEqual([]);
    expect(extracted.fields).toEqual({
      issuanceReference: 'CHENNAI-2026-07',
      issuerName: 'Chennai Municipal Corporation',
      faceValueMinor: '100000000',
      currency: 'INR',
      issueDate: '2026-12-03',
      maturityDate: '2027-12-03',
      description: 'Stormwater drainage modernization phase II',
    });
  });

  it('flags missing fields and invalid date order on partial bond and invoice PDFs', async () => {
    const partialBondPdf = buildTextPdf([
      'MUNICIPAL BOND OFFERING',
      'Issuance Reference: CITY-2026-BAD',
      'Issue Date: 2027-06-01',
      'Maturity Date: 2027-06-01',
    ]);
    const extracted = await extractBond(partialBondPdf);
    expect(extracted.issues).toEqual(expect.arrayContaining([
      'MISSING_ISSUER_NAME',
      'MISSING_FACE_VALUE_MINOR',
      'MISSING_CURRENCY',
      'MATURITY_NOT_AFTER_ISSUE_DATE',
    ]));
    expect(reviewDraft({ invoiceDate: '2026-12-10', dueDate: '2026-12-01' })).toContain('DUE_DATE_BEFORE_INVOICE_DATE');
    expect(reviewBondDraft({ issueDate: '2026-12-10', maturityDate: '2026-12-10' })).toContain('MATURITY_NOT_AFTER_ISSUE_DATE');
  });
});
