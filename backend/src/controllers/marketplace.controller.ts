import { Request, Response, NextFunction } from 'express';
import {
  ListListingsQuerySchema,
  CreateListingSchema,
  CreateOrderSchema,
} from '../validators/marketplace.validator';
import * as marketplaceService from '../services/marketplace.service';
import type { AuthenticatedUser } from '../types';

function getIdempotencyKey(req: Request, res: Response): string | null {
  const key = req.headers['idempotency-key'];
  if (!key || typeof key !== 'string') {
    res.status(400).json({ error: 'Idempotency-Key header is required' });
    return null;
  }
  return key;
}

export async function getListings(req: Request, res: Response, next: NextFunction) {
  try {
    const query = ListListingsQuerySchema.parse(req.query);
    const user = (req as any).user as AuthenticatedUser;
    const result = await marketplaceService.listListings(query, user);
    res.status(200).json(result);
  } catch (e) { next(e); }
}

export async function createListing(req: Request, res: Response, next: NextFunction) {
  try {
    const idempotencyKey = getIdempotencyKey(req, res);
    if (!idempotencyKey) return;
    const body = CreateListingSchema.parse(req.body);
    const user = (req as any).user as AuthenticatedUser;
    const result = await marketplaceService.createListing(body, user, idempotencyKey);
    res.status(201).json(result);
  } catch (e) { next(e); }
}

export async function createOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const idempotencyKey = getIdempotencyKey(req, res);
    if (!idempotencyKey) return;
    // listingId comes from the URL param; merge it into the body for validation
    const body = CreateOrderSchema.parse({
      ...req.body,
      listingId: req.params['id'],
    });
    const user = (req as any).user as AuthenticatedUser;
    const result = await marketplaceService.createOrder(body, user, idempotencyKey);
    res.status(201).json(result);
  } catch (e) { next(e); }
}

export async function cancelListing(req: Request, res: Response, next: NextFunction) {
  try {
    const idempotencyKey = getIdempotencyKey(req, res);
    if (!idempotencyKey) return;
    const listingId = req.params['id'] as string;
    const user = (req as any).user as AuthenticatedUser;
    const result = await marketplaceService.cancelListing(listingId, user, idempotencyKey);
    res.status(200).json(result);
  } catch (e) { next(e); }
}
