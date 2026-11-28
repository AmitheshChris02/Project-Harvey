import { buildInvoicePdf, buildSimplePdf } from '../../lib/pdf/simple-pdf';
import { PdfTextExtractor, financialYearFor, normalizeDate, parseAmount } from '../../integrations/documents/pdf-extractor.adapter';

const extractor = new PdfTextExtractor();

describe('PDF invoice extraction', () => {
  it('extracts every labelled field from a demo invoice', async () => {
    const pdf = buildInvoicePdf({
      documentNumber: 'SC/2026/0143',
      supplierName: 'SteelCo Pvt Ltd',
      buyerName: 'Tata Motors',
      issueDate: '2026-11-01',
      dueDate: '30/01/2027',
      amountRupees: '72,50,000.00',
    });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const result = await extractor.extractInvoice(pdf);
    expect(result.issues).toEqual([]);
    expect(result.fields).toEqual({
      documentNumber: 'SC/2026/0143',
      supplierName: 'SteelCo Pvt Ltd',
      buyerName: 'Tata Motors',
      issueDate: '2026-11-01',
      dueDate: '2027-01-30',
      faceValueMinor: '725000000',
      currency: 'INR',
      financialYear: '2026-27',
    });
  });

  it('reports missing and unreadable fields as review issues', async () => {
    const pdf = buildSimplePdf(['Invoice Number: X-1', 'Invoice Date: 31/02/2026', 'Amount: lots']);
    const result = await extractor.extractInvoice(pdf);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        { field: 'supplierName', code: 'MISSING_FIELD' },
        { field: 'buyerName', code: 'MISSING_FIELD' },
        { field: 'issueDate', code: 'UNREADABLE_DATE' },
        { field: 'dueDate', code: 'MISSING_FIELD' },
        { field: 'faceValueMinor', code: 'UNREADABLE_AMOUNT' },
      ]),
    );
  });

  it('rejects bytes that are not a PDF', async () => {
    await expect(extractor.extractInvoice(Buffer.from('not a pdf'))).rejects.toThrow();
  });

  it('normalizes dates, amounts and financial years', () => {
    expect(normalizeDate('01/11/2026')).toBe('2026-11-01');
    expect(normalizeDate('2026-13-01')).toBeNull();
    expect(parseAmount('₹72,50,000')).toEqual({ currency: 'INR', minor: '725000000' });
    expect(parseAmount('INR 0.00')).toBeNull();
    expect(parseAmount('INR 10.5')).toEqual({ currency: 'INR', minor: '1050' });
    expect(financialYearFor('2027-03-31')).toBe('2026-27');
    expect(financialYearFor('2027-04-01')).toBe('2027-28');
  });
});
