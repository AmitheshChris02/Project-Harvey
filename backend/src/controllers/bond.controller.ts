import { Request, Response, NextFunction } from 'express';
import { CreateBondSchema, BuyUnitsSchema } from '../validators/bond.validator';
import * as bondService from '../services/bond.service';
import type { AuthenticatedUser } from '../types';

function getIdempotencyKey(req: Request, res: Response): string | null {
  const key = req.headers['idempotency-key'];
  if (!key || typeof key !== 'string') {
    res.status(400).json({ error: 'Idempotency-Key header is required' });
    return null;
  }
  return key;
}

export async function createBond(req: Request, res: Response, next: NextFunction) {
  try {
    const idempotencyKey = getIdempotencyKey(req, res);
    if (!idempotencyKey) return;
    const body = CreateBondSchema.parse(req.body);
    const user = (req as any).user as AuthenticatedUser;
    const result = await bondService.createBond(body, user, idempotencyKey);
    res.status(201).json(result);
  } catch (e) { next(e); }
}

export async function issueBond(req: Request, res: Response, next: NextFunction) {
  try {
    const idempotencyKey = getIdempotencyKey(req, res);
    if (!idempotencyKey) return;
    const assetId = req.params.id as string;
    const user = (req as any).user as AuthenticatedUser;
    const result = await bondService.issueBond(assetId, user, idempotencyKey);
    res.status(200).json(result);
  } catch (e) { next(e); }
}

export async function getBondUnits(req: Request, res: Response, next: NextFunction) {
  try {
    const assetId = req.params.id as string;
    const user = (req as any).user as AuthenticatedUser;
    const result = await bondService.getBondUnits(assetId, user);
    res.status(200).json(result);
  } catch (e) { next(e); }
}

export async function buyUnits(req: Request, res: Response, next: NextFunction) {
  try {
    const idempotencyKey = getIdempotencyKey(req, res);
    if (!idempotencyKey) return;
    const body = BuyUnitsSchema.parse(req.body);
    const assetId = req.params.id as string;
    const user = (req as any).user as AuthenticatedUser;
    const result = await bondService.buyUnits(assetId, body, user, idempotencyKey);
    res.status(200).json(result);
  } catch (e) { next(e); }
}
