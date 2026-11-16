import prisma from '../config/prisma';
import * as marketplaceRepository from '../repositories/marketplace.repository';
import * as assetRepository from '../repositories/asset.repository';
import * as settlementService from './settlement.service';
import * as eligibilityService from './eligibility.service';
import { checkIdempotency } from '../utils/idempotency';
import { ConflictError, ForbiddenError } from '../utils/errors';
import type { ListListingsQuery, CreateListingInput, CreateOrderInput } from '../validators/marketplace.validator';
import type { AuthenticatedUser } from '../types';
import type { ListingsResult, ListingResponse, OrderResponse } from '../repositories/marketplace.repository';

// ---------------------------------------------------------------------------
// listListings
// Requirements: 17.1–17.3
// ---------------------------------------------------------------------------
export async function listListings(
  query: Partial<ListListingsQuery>,
  _user: AuthenticatedUser,
): Promise<ListingsResult> {
  const { limit = 50, offset = 0, ...filters } = query;
  return marketplaceRepository.findListings(filters, { limit, offset });
}

// ---------------------------------------------------------------------------
// createListing
// Requirements: 18.1–18.7
// ---------------------------------------------------------------------------
export async function createListing(
  input: CreateListingInput,
  user: AuthenticatedUser,
  idempotencyKey: string,
): Promise<ListingResponse> {
  const cached = await checkIdempotency(idempotencyKey);
  if (cached !== null) return cached as unknown as ListingResponse;

  const asset = await assetRepository.findAssetById(input.assetId);

  // Ownership check
  if (asset.currentOwnerId !== user.organizationId) {
    throw new ForbiddenError('Seller does not own the listed asset');
  }

  // Lifecycle and pledge checks
  if (asset.lifecycleStatus !== 'ACTIVE' && asset.lifecycleStatus !== 'SETTLED') {
    throw new ConflictError(`Asset lifecycle status is not eligible for listing: ${asset.lifecycleStatus}`);
  }

  if (asset.pledgeStatus !== 'FREE') {
    throw new ConflictError('Asset is pledged and cannot be listed');
  }

  let quantity = input.quantity;

  if (asset.assetType === 'INVOICE') {
    // Invoice: quantity must be 1, no duplicate active listings
    quantity = 1;
    const existing = await marketplaceRepository.findActiveListingsForAsset(input.assetId, user.organizationId);
    if (existing.length > 0) {
      throw new ConflictError('An active listing already exists for this invoice');
    }
  } else {
    // Bond: check seller holds sufficient unencumbered units
    const activeListings = await marketplaceRepository.findActiveListingsForAsset(input.assetId, user.organizationId);
    const encumberedUnits = activeListings.reduce((sum, l) => sum + l.remainingQuantity, 0);

    const holdingRecord = await prisma.bondHolding.findFirst({
      where: { assetId: input.assetId, holderId: user.organizationId },
    });

    const heldUnits = holdingRecord?.units ?? 0;
    if (heldUnits - encumberedUnits < quantity) {
      throw new ForbiddenError('Seller does not hold sufficient bond units for this listing');
    }
  }

  return prisma.$transaction(async (tx) => {
    return marketplaceRepository.createListingWithTransaction(
      { input: { ...input, quantity }, user, idempotencyKey, assetType: asset.assetType },
      tx,
    );
  });
}

// ---------------------------------------------------------------------------
// createOrder
// Requirements: 19.1–19.7
// ---------------------------------------------------------------------------
export async function createOrder(
  input: CreateOrderInput,
  user: AuthenticatedUser,
  idempotencyKey: string,
): Promise<OrderResponse> {
  const cached = await checkIdempotency(idempotencyKey);
  if (cached !== null) return cached as unknown as OrderResponse;

  const listing = await marketplaceRepository.findListingById(input.listingId);

  if (listing.status !== 'ACTIVE') {
    throw new ConflictError(`Listing is not active: ${listing.status}`);
  }

  if (listing.remainingQuantity < input.quantity) {
    throw new ConflictError(`Insufficient quantity. Requested: ${input.quantity}, Available: ${listing.remainingQuantity}`);
  }

  if (listing.sellerOrgId === user.organizationId) {
    throw new ConflictError('Buyer and seller cannot be the same organization');
  }

  if (!eligibilityService.checkBuyerEligibility(user)) {
    throw new ForbiddenError('Buyer is not eligible to place orders');
  }

  const asset = await assetRepository.findAssetById(listing.assetId);

  if (asset.assetType === 'INVOICE' && input.quantity !== 1) {
    throw new ConflictError('Invoice orders must have quantity of 1');
  }

  const amount = Number(listing.price) * input.quantity;

  return prisma.$transaction(async (tx) => {
    await settlementService.simulateMarketplaceTransfer(
      {
        assetId: listing.assetId,
        assetType: asset.assetType,
        buyerOrgId: user.organizationId,
        sellerOrgId: listing.sellerOrgId,
        quantity: input.quantity,
        amount,
        currency: listing.currency,
      },
      tx,
    );

    return marketplaceRepository.createOrderWithTransaction(
      { input, listing, user, idempotencyKey, assetType: asset.assetType },
      tx,
    );
  });
}

// ---------------------------------------------------------------------------
// cancelListing
// Requirements: 20.1–20.4
// ---------------------------------------------------------------------------
export async function cancelListing(
  listingId: string,
  user: AuthenticatedUser,
  idempotencyKey: string,
): Promise<ListingResponse> {
  const cached = await checkIdempotency(idempotencyKey);
  if (cached !== null) return cached as unknown as ListingResponse;

  const listing = await marketplaceRepository.findListingById(listingId);

  if (listing.sellerOrgId !== user.organizationId) {
    throw new ForbiddenError('Only the listing seller can cancel this listing');
  }

  if (listing.status !== 'ACTIVE') {
    throw new ConflictError(`Listing is not active: ${listing.status}`);
  }

  return prisma.$transaction(async (tx) => {
    return marketplaceRepository.cancelListing(listingId, user, tx);
  });
}
