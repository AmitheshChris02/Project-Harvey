import { z } from 'zod';
import { PaginationSchema } from './common.validator';

// ---------------------------------------------------------------------------
// ListListingsQuerySchema
// Requirements: 17.1, 17.2
// ---------------------------------------------------------------------------
export const ListListingsQuerySchema = PaginationSchema.extend({
  assetType: z.enum(['INVOICE', 'MUNICIPAL_BOND']).optional(),
  sellerId: z.string().optional(),
  maxPrice: z.coerce.number().positive().optional(),
  minPrice: z.coerce.number().positive().optional(),
});

export type ListListingsQuery = z.infer<typeof ListListingsQuerySchema>;

// ---------------------------------------------------------------------------
// CreateListingSchema
// Requirements: 18.1, 18.5
// ---------------------------------------------------------------------------
export const CreateListingSchema = z.object({
  assetId: z.string().min(1, 'assetId is required'),
  quantity: z.number().int().positive('quantity must be greater than zero'),
  price: z.number().positive('price must be greater than zero'),
  currency: z.string().min(1, 'currency is required'),
  expiresAt: z.coerce.date().optional(),
});

export type CreateListingInput = z.infer<typeof CreateListingSchema>;

// ---------------------------------------------------------------------------
// CreateOrderSchema
// Requirements: 19.1
// ---------------------------------------------------------------------------
export const CreateOrderSchema = z.object({
  listingId: z.string().min(1, 'listingId is required'),
  quantity: z.number().int().positive('quantity must be greater than zero'),
});

export type CreateOrderInput = z.infer<typeof CreateOrderSchema>;

// ---------------------------------------------------------------------------
// CancelListingSchema — route param only
// Requirements: 20.1
// ---------------------------------------------------------------------------
export const CancelListingParamsSchema = z.object({
  id: z.string().min(1, 'listing id is required'),
});
