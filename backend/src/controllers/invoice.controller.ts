import { Request, Response, NextFunction } from 'express';
import {
  CreateInvoiceSchema,
  DisputeInvoiceSchema,
  VerifyInvoiceSchema,
  RequestPurchaseSchema,
  MakeOfferSchema,
  AcceptOfferSchema,
} from '../validators/invoice.validator';
import * as invoiceService from '../services/invoice.service';
import { shapeAsset } from '../utils/asset-shaper';
import prisma from '../config/prisma';
import type { AuthenticatedUser } from '../types';

function getIdempotencyKey(req: Request, res: Response): string | null {
  const key = req.headers['idempotency-key'];
  if (!key || typeof key !== 'string') {
    res.status(400).json({ error: 'Idempotency-Key header is required' });
    return null;
  }
  return key;
}

/** Re-fetch asset and return as frontend shape */
async function fetchShaped(assetId: string) {
  const a = await prisma.asset.findUnique({
    where: { assetId },
    include: { invoiceDetails: true, bondDetails: { include: { holdings: true } }, documents: true },
  });
  if (!a) throw new Error(`Asset not found: ${assetId}`);
  return shapeAsset(a as any);
}

/**
 * Resolve an org to its DB id.
 * Accepts: a real UUID, or an org name string.
 * Never accepts slugs (e.g. "tata-motors") — those are skipped in favour of
 * the name field which is always the human-readable org name.
 */
async function resolveOrgId(nameOrId: string | undefined, fallback: string): Promise<string> {
  if (!nameOrId) return fallback;

  // If it looks like a UUID, try direct lookup
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (uuidRe.test(nameOrId)) {
    const byId = await prisma.organization.findUnique({ where: { id: nameOrId }, select: { id: true } });
    if (byId) return byId.id;
  }

  // Try by name (case-insensitive)
  const byName = await prisma.organization.findFirst({
    where: { name: { equals: nameOrId, mode: 'insensitive' } },
    select: { id: true },
  });
  if (byName) return byName.id;

  // Upsert: create org if genuinely new (e.g. a buyer not yet registered)
  const created = await prisma.organization.upsert({
    where: { name: nameOrId },
    update: {},
    create: { name: nameOrId, mspId: 'MarketParticipantMSP' },
  });
  return created.id;
}

export async function createInvoice(req: Request, res: Response, next: NextFunction) {
  try {
    const idempotencyKey = getIdempotencyKey(req, res);
    if (!idempotencyKey) return;
    const user = (req as any).user as AuthenticatedUser;

    const raw = req.body;

    // Prefer the human-readable name fields over synthesised slug IDs.
    // Priority: explicit buyerId (UUID) > obligor.name > invoice.buyer > obligor.id
    const buyerRaw: string | undefined =
      raw.buyerId ??
      raw.obligor?.name ??
      raw.invoice?.buyer ??
      raw.obligor?.id;

    const buyerId = await resolveOrgId(buyerRaw, user.organizationId);

    const mapped = {
      invoiceNumber: raw.invoiceNumber ?? raw.assetId ?? raw.invoice?.invoiceNumber,
      buyerId,
      supplierId: raw.supplierId ?? user.organizationId,
      deliveryReference: raw.deliveryReference ?? raw.invoice?.deliveryReference ?? 'N/A',
      paymentTerms: raw.paymentTerms ?? raw.invoice?.paymentTerms ?? 90,
      faceValue: raw.faceValue,
      currency: raw.currency ?? 'INR',
      issueDate: raw.issueDate,
      dueDateOrMaturity: raw.dueDateOrMaturity,
    };

    const body = CreateInvoiceSchema.parse(mapped);
    const result = await invoiceService.createInvoice(body, user, idempotencyKey);
    const shaped = await fetchShaped(result.assetId);
    res.status(201).json(shaped);
  } catch (e) { next(e); }
}

export async function acknowledgeInvoice(req: Request, res: Response, next: NextFunction) {
  try {
    const idempotencyKey = getIdempotencyKey(req, res);
    if (!idempotencyKey) return;
    const assetId = req.params.id as string;
    const user = (req as any).user as AuthenticatedUser;
    await invoiceService.acknowledgeInvoice(assetId, user, idempotencyKey);
    res.status(200).json(await fetchShaped(assetId));
  } catch (e) { next(e); }
}

export async function disputeInvoice(req: Request, res: Response, next: NextFunction) {
  try {
    const idempotencyKey = getIdempotencyKey(req, res);
    if (!idempotencyKey) return;
    const body = DisputeInvoiceSchema.parse(req.body);
    const assetId = req.params.id as string;
    const user = (req as any).user as AuthenticatedUser;
    await invoiceService.disputeInvoice(assetId, body, user, idempotencyKey);
    res.status(200).json(await fetchShaped(assetId));
  } catch (e) { next(e); }
}

export async function verifyInvoice(req: Request, res: Response, next: NextFunction) {
  try {
    const idempotencyKey = getIdempotencyKey(req, res);
    if (!idempotencyKey) return;
    const body = VerifyInvoiceSchema.parse(req.body);
    const assetId = req.params.id as string;
    const user = (req as any).user as AuthenticatedUser;
    await invoiceService.verifyInvoice(assetId, body, user, idempotencyKey);
    res.status(200).json(await fetchShaped(assetId));
  } catch (e) { next(e); }
}

export async function requestPurchase(req: Request, res: Response, next: NextFunction) {
  try {
    const idempotencyKey = getIdempotencyKey(req, res);
    if (!idempotencyKey) return;
    const body = RequestPurchaseSchema.parse(req.body);
    const assetId = req.params.id as string;
    const user = (req as any).user as AuthenticatedUser;
    await invoiceService.requestPurchase(assetId, body, user, idempotencyKey);
    res.status(200).json(await fetchShaped(assetId));
  } catch (e) { next(e); }
}

export async function makeOffer(req: Request, res: Response, next: NextFunction) {
  try {
    const idempotencyKey = getIdempotencyKey(req, res);
    if (!idempotencyKey) return;
    const body = MakeOfferSchema.parse(req.body);
    const assetId = req.params.id as string;
    const user = (req as any).user as AuthenticatedUser;
    const result = await invoiceService.makeOffer(assetId, body, user, idempotencyKey);
    res.status(201).json(result);
  } catch (e) { next(e); }
}

export async function acceptOffer(req: Request, res: Response, next: NextFunction) {
  try {
    const idempotencyKey = getIdempotencyKey(req, res);
    if (!idempotencyKey) return;
    const body = AcceptOfferSchema.parse(req.body);
    const assetId = req.params.id as string;
    const user = (req as any).user as AuthenticatedUser;
    await invoiceService.acceptOffer(assetId, body, user, idempotencyKey);
    res.status(200).json(await fetchShaped(assetId));
  } catch (e) { next(e); }
}
