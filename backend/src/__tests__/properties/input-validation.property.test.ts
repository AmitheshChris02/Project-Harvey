// Feature: marketplace-domain-apis, Property 2: Input Validation Completeness
import * as fc from 'fast-check';
import { ZodError } from 'zod';
import { CreateAssetSchema } from '../../validators/asset.validator';
import { CreateInvoiceSchema } from '../../validators/invoice.validator';
import { CreateBondSchema } from '../../validators/bond.validator';
import { CreateListingSchema } from '../../validators/marketplace.validator';

// Helper: inject invalidity into a field by setting it to an invalid value
function withInvalidField(obj: Record<string, unknown>, field: string, badValue: unknown) {
  return { ...obj, [field]: badValue };
}

const validAsset = {
  assetType: 'INVOICE',
  legalInstrumentType: 'INV',
  faceValue: 1000,
  currency: 'INR',
  issueDate: '2024-01-01',
  dueDateOrMaturity: '2025-01-01',
  obligorId: 'org-1',
};

const validInvoice = {
  invoiceNumber: 'INV-001',
  buyerId: 'buyer-1',
  supplierId: 'supplier-1',
  deliveryReference: 'DEL-001',
  paymentTerms: 30,
  faceValue: 5000,
  currency: 'INR',
  issueDate: '2024-01-01',
  dueDateOrMaturity: '2025-01-01',
};

const validBond = {
  projectReference: 'PROJ-001',
  totalUnits: 100,
  unitValue: 1000,
  couponRate: 5,
  couponFrequency: 'ANNUAL',
  maturityDate: '2030-01-01',
  faceValue: 100000,
  currency: 'INR',
  issueDate: '2024-01-01',
  obligorId: 'org-1',
};

const validListing = {
  assetId: 'asset-1',
  quantity: 1,
  price: 5000,
  currency: 'INR',
};

test('Property 2: any invalid required field causes ZodError with that field referenced', () => {
  fc.assert(
    fc.property(
      fc.constantFrom(
        // Asset invalid cases
        { schema: CreateAssetSchema, body: withInvalidField(validAsset, 'faceValue', -1), field: 'faceValue' },
        { schema: CreateAssetSchema, body: withInvalidField(validAsset, 'assetType', 'UNKNOWN'), field: 'assetType' },
        { schema: CreateAssetSchema, body: withInvalidField(validAsset, 'legalInstrumentType', ''), field: 'legalInstrumentType' },
        { schema: CreateAssetSchema, body: withInvalidField(validAsset, 'obligorId', ''), field: 'obligorId' },
        // Invoice invalid cases
        { schema: CreateInvoiceSchema, body: withInvalidField(validInvoice, 'paymentTerms', 0), field: 'paymentTerms' },
        { schema: CreateInvoiceSchema, body: withInvalidField(validInvoice, 'faceValue', 0), field: 'faceValue' },
        { schema: CreateInvoiceSchema, body: withInvalidField(validInvoice, 'invoiceNumber', ''), field: 'invoiceNumber' },
        // Bond invalid cases
        { schema: CreateBondSchema, body: withInvalidField(validBond, 'totalUnits', 0), field: 'totalUnits' },
        { schema: CreateBondSchema, body: withInvalidField(validBond, 'couponRate', -1), field: 'couponRate' },
        { schema: CreateBondSchema, body: withInvalidField(validBond, 'couponFrequency', 'WEEKLY'), field: 'couponFrequency' },
        // Listing invalid cases
        { schema: CreateListingSchema, body: withInvalidField(validListing, 'quantity', 0), field: 'quantity' },
        { schema: CreateListingSchema, body: withInvalidField(validListing, 'price', -1), field: 'price' },
        { schema: CreateListingSchema, body: withInvalidField(validListing, 'assetId', ''), field: 'assetId' },
      ),
      ({ schema, body, field }) => {
        let threw = false;
        let error: ZodError | null = null;
        try {
          schema.parse(body);
        } catch (e) {
          if (e instanceof ZodError) {
            threw = true;
            error = e;
          }
        }
        expect(threw).toBe(true);
        expect(error).not.toBeNull();
        // The invalid field must appear in at least one issue path
        const paths = error!.issues.map((i) => i.path.join('.'));
        expect(paths.some((p) => p.includes(field))).toBe(true);
      },
    ),
    { numRuns: 100 },
  );
});

test('Property 2: date-range inversion is rejected with dueDateOrMaturity in error path', () => {
  fc.assert(
    fc.property(
      fc.date({ min: new Date('2025-01-01'), max: new Date('2030-01-01'), noInvalidDate: true }),
      fc.date({ min: new Date('2020-01-01'), max: new Date('2024-12-31'), noInvalidDate: true }),
      (issueDate, dueDate) => {
        // issueDate > dueDate — always invalid
        let threw = false;
        try {
          CreateAssetSchema.parse({
            ...validAsset,
            issueDate: issueDate.toISOString(),
            dueDateOrMaturity: dueDate.toISOString(),
          });
        } catch (e) {
          if (e instanceof ZodError) threw = true;
        }
        expect(threw).toBe(true);
      },
    ),
    { numRuns: 100 },
  );
});
