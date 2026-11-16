import { Request, Response, NextFunction } from 'express';
import {
  CreateAssetSchema,
  ListAssetsQuerySchema,
  UploadDocumentSchema,
} from '../validators/asset.validator';
import * as assetService from '../services/asset.service';
import { shapeAsset, shapeAssets } from '../utils/asset-shaper';
import prisma from '../config/prisma';
import type { AuthenticatedUser } from '../types';

// ---------------------------------------------------------------------------
// createAsset — POST /assets
// Requirements: 1.1–1.7, 23.1, 23.5, 24.1
// ---------------------------------------------------------------------------
export async function createAsset(req: Request, res: Response, next: NextFunction) {
  try {
    const idempotencyKey = req.headers['idempotency-key'];
    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      res.status(400).json({ error: 'Idempotency-Key header is required' });
      return;
    }
    const body = CreateAssetSchema.parse(req.body);
    const user = (req as any).user as AuthenticatedUser;
    const result = await assetService.createAsset(body, user, idempotencyKey);
    res.status(201).json(result);
  } catch (e) {
    next(e);
  }
}

// ---------------------------------------------------------------------------
// listAssets — GET /assets
// Requirements: 2.1–2.3
// ---------------------------------------------------------------------------
export async function listAssets(req: Request, res: Response, next: NextFunction) {
  try {
    const query = ListAssetsQuerySchema.parse(req.query);
    // Build a simple where clause
    const where: Record<string, unknown> = {};
    if (query.assetType) where.assetType = query.assetType;
    if (query.verificationStatus) where.verificationStatus = query.verificationStatus;
    if (query.lifecycleStatus) where.lifecycleStatus = query.lifecycleStatus;
    if (query.pledgeStatus) where.pledgeStatus = query.pledgeStatus;

    const assets = await prisma.asset.findMany({
      where,
      include: {
        invoiceDetails: true,
        bondDetails: { include: { holdings: true } },
        documents: true,
      },
      orderBy: { createdAt: 'desc' },
      take: query.limit ?? 50,
      skip: query.offset ?? 0,
    });

    const shaped = await shapeAssets(assets as any);
    res.status(200).json(shaped);
  } catch (e) {
    next(e);
  }
}

// ---------------------------------------------------------------------------
// getAsset — GET /assets/:assetId
// Requirements: 3.1–3.2
// ---------------------------------------------------------------------------
export async function getAsset(req: Request, res: Response, next: NextFunction) {
  try {
    const assetId = req.params['assetId'] as string;
    const asset = await prisma.asset.findUnique({
      where: { assetId },
      include: {
        invoiceDetails: true,
        bondDetails: { include: { holdings: true } },
        documents: true,
      },
    });
    if (!asset) {
      res.status(404).json({ error: `Asset not found: ${assetId}` });
      return;
    }
    const shaped = await shapeAsset(asset as any);
    res.status(200).json(shaped);
  } catch (e) {
    next(e);
  }
}

// ---------------------------------------------------------------------------
// getAssetHistory — GET /assets/:assetId/history
// Requirements: 4.1–4.2
// ---------------------------------------------------------------------------
export async function getAssetHistory(req: Request, res: Response, next: NextFunction) {
  try {
    const assetId = req.params.assetId as string;
    const user = (req as any).user as AuthenticatedUser;
    const result = await assetService.getAssetHistory(assetId, user);
    res.status(200).json(result);
  } catch (e) {
    next(e);
  }
}

// ---------------------------------------------------------------------------
// uploadDocument — POST /assets/:assetId/documents
// Requirements: 5.1–5.4
// ---------------------------------------------------------------------------
export async function uploadDocument(req: Request, res: Response, next: NextFunction) {
  try {
    const idempotencyKey = req.headers['idempotency-key'];
    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      res.status(400).json({ error: 'Idempotency-Key header is required' });
      return;
    }
    const body = UploadDocumentSchema.parse({
      ...req.body,
      assetId: req.params.assetId,
    });
    const user = (req as any).user as AuthenticatedUser;
    const result = await assetService.uploadDocument(body, user);
    res.status(201).json(result);
  } catch (e) {
    next(e);
  }
}
