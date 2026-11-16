import { z } from 'zod';

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

/**
 * Coupon frequency values stored as strings in BondDetail.couponFrequency.
 * Covers the standard bond payment schedules.
 */
const CouponFrequencyEnum = z.enum([
  'ANNUAL',
  'SEMI_ANNUAL',
  'QUARTERLY',
  'MONTHLY',
]);

// ---------------------------------------------------------------------------
// CreateBondSchema
// Requirements: 13.1, 13.3
// ---------------------------------------------------------------------------

export const CreateBondSchema = z
  .object({
    projectReference: z.string().min(1, 'projectReference is required'),
    totalUnits: z
      .number()
      .int('totalUnits must be an integer')
      .positive('totalUnits must be greater than zero'),
    unitValue: z.number().positive('unitValue must be greater than zero'),
    couponRate: z
      .number()
      .min(0, 'couponRate must be non-negative'),
    couponFrequency: CouponFrequencyEnum,
    maturityDate: z.coerce.date(),
    faceValue: z.number().positive('faceValue must be greater than zero'),
    currency: z.string().min(1, 'currency is required'),
    issueDate: z.coerce.date(),
    obligorId: z.string().min(1, 'obligorId is required'),
  })
  .refine(
    (data) => data.maturityDate >= data.issueDate,
    {
      message: 'maturityDate must be on or after issueDate',
      path: ['maturityDate'],
    },
  );

export type CreateBondInput = z.infer<typeof CreateBondSchema>;

// ---------------------------------------------------------------------------
// IssueBondSchema
// Requirements: 14.1
// Validates only the route param; no request body is required.
// ---------------------------------------------------------------------------

export const IssueBondParamsSchema = z.object({
  assetId: z.string().min(1, 'assetId route parameter is required'),
});

export type IssueBondParams = z.infer<typeof IssueBondParamsSchema>;

// ---------------------------------------------------------------------------
// BuyUnitsSchema
// Requirements: 16.1
// ---------------------------------------------------------------------------

export const BuyUnitsSchema = z.object({
  units: z
    .number()
    .int('units must be an integer')
    .positive('units must be greater than zero'),
});

export type BuyUnitsInput = z.infer<typeof BuyUnitsSchema>;

// ---------------------------------------------------------------------------
// GetBondUnitsQuerySchema
// Requirements: 15.1
// Validates the route param `assetId`.
// ---------------------------------------------------------------------------

export const GetBondUnitsParamsSchema = z.object({
  assetId: z.string().min(1, 'assetId route parameter is required'),
});

export type GetBondUnitsParams = z.infer<typeof GetBondUnitsParamsSchema>;
