import { Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import { NotFoundError } from '../utils/errors';
import { createAuditEvent } from '../utils/audit';
import { generateId } from '../utils';
import { buildBusinessTransactionRef } from '../utils/idempotency';
import type { AuthenticatedUser } from '../types';
import type { ListListingsQuery, CreateListingInput, CreateOrderInput } from '../validators/marketplace.validator';

type TxClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

// ---------------------------------------------------------------------------
// Response types
// ---------------------------------------------------------------------------

export interface ListingResponse {
  id: string;
  assetId: string;
  sellerId: string;
  sellerOrgId: string;
  quantity: number;
  remainingQuantity: number;
  price: string;
  currency: string;
  status: string;
  expiresAt: string | null;
  businessTransactionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderResponse {
  id: string;
  listingId: string;
  buyerId: string;
  buyerOrgId: string;
  quantity: number;
  price: string;
  currency: string;
  status: string;
  businessTransactionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListingsResult {
  items: ListingResponse[];
  total: number;
  limit: number;
  offset: number;
}

// ---------------------------------------------------------------------------
// Params
// ---------------------------------------------------------------------------

export interface CreateListingParams {
  input: CreateListingInput;
  user: AuthenticatedUser;
  idempotencyKey: string;
  assetType: string;
}

export interface CreateOrderParams {
  input: CreateOrderInput;
  listing: ListingResponse;
  user: AuthenticatedUser;
  idempotencyKey: string;
  assetType: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildListingResponse(listing: Prisma.MarketplaceListingGetPayload<Record<string, never>>): ListingResponse {
  return {
    id: listing.id,
    assetId: listing.assetId,
    sellerId: listing.sellerId,
    sellerOrgId: listing.sellerOrgId,
    quantity: listing.quantity,
    remainingQuantity: listing.remainingQuantity,
    price: listing.price.toString(),
    currency: listing.currency,
    status: listing.status,
    expiresAt: listing.expiresAt?.toISOString() ?? null,
    businessTransactionId: listing.businessTransactionId ?? null,
    createdAt: listing.createdAt.toISOString(),
    updatedAt: listing.updatedAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// findListings
// Requirements: 17.1–17.3
// ---------------------------------------------------------------------------
export async function findListings(
  filters: Partial<ListListingsQuery>,
  pagination: { limit: number; offset: number },
): Promise<ListingsResult> {
  const where: Prisma.MarketplaceListingWhereInput = { status: 'ACTIVE' };

  if (filters.sellerId) where.sellerId = filters.sellerId;
  if (filters.maxPrice !== undefined) where.price = { ...((where.price as object) ?? {}), lte: filters.maxPrice };
  if (filters.minPrice !== undefined) where.price = { ...((where.price as object) ?? {}), gte: filters.minPrice };

  // assetType filter requires joining through Asset — use a subquery via assetId
  let assetIds: string[] | undefined;
  if (filters.assetType) {
    const assets = await prisma.asset.findMany({
      where: { assetType: filters.assetType },
      select: { assetId: true },
    });
    assetIds = assets.map((a) => a.assetId);
    where.assetId = { in: assetIds };
  }

  const [listings, total] = await prisma.$transaction([
    prisma.marketplaceListing.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: pagination.limit,
      skip: pagination.offset,
    }),
    prisma.marketplaceListing.count({ where }),
  ]);

  return {
    items: listings.map(buildListingResponse),
    total,
    limit: pagination.limit,
    offset: pagination.offset,
  };
}

// ---------------------------------------------------------------------------
// createListingWithTransaction
// Requirements: 18.5, 18.6, 18.7
// ---------------------------------------------------------------------------
export async function createListingWithTransaction(
  params: CreateListingParams,
  tx: TxClient,
): Promise<ListingResponse> {
  const { input, user, idempotencyKey } = params;
  const bizTxRef = buildBusinessTransactionRef();

  const bizTx = await tx.businessTransaction.create({
    data: {
      type: 'MARKETPLACE_LISTING',
      assetId: input.assetId,
      reference: bizTxRef,
      counterparties: [user.organizationId],
      idempotencyKey,
      workflowState: 'COMPLETED',
    },
  });

  const listing = await tx.marketplaceListing.create({
    data: {
      assetId: input.assetId,
      sellerId: user.id,
      sellerOrgId: user.organizationId,
      quantity: input.quantity,
      remainingQuantity: input.quantity,
      price: input.price,
      currency: input.currency,
      status: 'ACTIVE',
      expiresAt: input.expiresAt ?? null,
      idempotencyKey,
      businessTransactionId: bizTx.id,
    },
  });

  await tx.businessTransactionEvent.create({
    data: {
      businessTransactionId: bizTx.id,
      action: 'LISTING_CREATED',
      actor: user.id,
      note: `Listing ${listing.id} created for asset ${input.assetId}`,
    },
  });

  await createAuditEvent(tx, {
    actor: user.id,
    organizationId: user.organizationId,
    action: 'CREATE_LISTING',
    resourceType: 'MarketplaceListing',
    resourceId: listing.id,
    outcome: 'SUCCESS',
  });

  return buildListingResponse(listing);
}

// ---------------------------------------------------------------------------
// findListingById
// Requirements: 19.1, 20.1
// ---------------------------------------------------------------------------
export async function findListingById(listingId: string): Promise<ListingResponse> {
  const listing = await prisma.marketplaceListing.findUnique({ where: { id: listingId } });
  if (!listing) throw new NotFoundError('Listing', listingId);
  return buildListingResponse(listing);
}

// ---------------------------------------------------------------------------
// findActiveListingsForAsset
// Requirements: 18.2, 18.3
// ---------------------------------------------------------------------------
export async function findActiveListingsForAsset(
  assetId: string,
  sellerId: string,
): Promise<ListingResponse[]> {
  const listings = await prisma.marketplaceListing.findMany({
    where: { assetId, sellerOrgId: sellerId, status: 'ACTIVE' },
  });
  return listings.map(buildListingResponse);
}

// ---------------------------------------------------------------------------
// createOrderWithTransaction
// Requirements: 19.4, 19.5, 19.6
// ---------------------------------------------------------------------------
export async function createOrderWithTransaction(
  params: CreateOrderParams,
  tx: TxClient,
): Promise<OrderResponse> {
  const { input, listing, user, idempotencyKey } = params;
  const bizTxRef = buildBusinessTransactionRef();

  const newRemaining = listing.remainingQuantity - input.quantity;
  const newStatus = newRemaining === 0 ? 'SOLD' : 'ACTIVE';

  await tx.marketplaceListing.update({
    where: { id: listing.id },
    data: { remainingQuantity: newRemaining, status: newStatus },
  });

  const bizTx = await tx.businessTransaction.create({
    data: {
      type: 'MARKETPLACE_ORDER',
      assetId: listing.assetId,
      reference: bizTxRef,
      counterparties: [listing.sellerOrgId, user.organizationId],
      idempotencyKey,
      workflowState: 'COMPLETED',
    },
  });

  const order = await tx.marketplaceOrder.create({
    data: {
      listingId: listing.id,
      buyerId: user.id,
      buyerOrgId: user.organizationId,
      quantity: input.quantity,
      price: listing.price,
      currency: listing.currency,
      status: 'FULFILLED',
      idempotencyKey,
      businessTransactionId: bizTx.id,
    },
  });

  await tx.businessTransactionEvent.create({
    data: {
      businessTransactionId: bizTx.id,
      action: 'ORDER_FULFILLED',
      actor: user.id,
      note: `Order ${order.id} fulfilled for listing ${listing.id}`,
    },
  });

  await createAuditEvent(tx, {
    actor: user.id,
    organizationId: user.organizationId,
    action: 'CREATE_ORDER',
    resourceType: 'MarketplaceOrder',
    resourceId: order.id,
    outcome: 'SUCCESS',
  });

  return {
    id: order.id,
    listingId: order.listingId,
    buyerId: order.buyerId,
    buyerOrgId: order.buyerOrgId,
    quantity: order.quantity,
    price: order.price.toString(),
    currency: order.currency,
    status: order.status,
    businessTransactionId: order.businessTransactionId ?? null,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// cancelListing
// Requirements: 20.1, 20.4
// ---------------------------------------------------------------------------
export async function cancelListing(listingId: string, user: AuthenticatedUser, tx: TxClient): Promise<ListingResponse> {
  const listing = await tx.marketplaceListing.update({
    where: { id: listingId },
    data: { status: 'CANCELLED' },
  });

  const bizTx = await tx.businessTransaction.findFirst({
    where: { id: listing.businessTransactionId ?? '' },
  });

  if (bizTx) {
    await tx.businessTransactionEvent.create({
      data: {
        businessTransactionId: bizTx.id,
        action: 'LISTING_CANCELLED',
        actor: user.id,
        note: `Listing ${listingId} cancelled by ${user.email}`,
      },
    });
  }

  await createAuditEvent(tx, {
    actor: user.id,
    organizationId: user.organizationId,
    action: 'CANCEL_LISTING',
    resourceType: 'MarketplaceListing',
    resourceId: listingId,
    outcome: 'SUCCESS',
  });

  return buildListingResponse(listing);
}

// ---------------------------------------------------------------------------
// findBusinessTransactionByKey
// Requirements: 21.1, 21.3
// ---------------------------------------------------------------------------
export async function findBusinessTransactionByKey(
  idempotencyKey: string,
): Promise<{ id: string; cachedResponse: Prisma.JsonValue | null } | null> {
  return prisma.businessTransaction.findUnique({
    where: { idempotencyKey },
    select: { id: true, cachedResponse: true },
  });
}
