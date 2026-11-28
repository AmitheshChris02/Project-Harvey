// Decision D9: legacy Postgres-only write routes stay available for the existing frontend, but must
// not change an asset that is registered on the ledger, and can be switched off entirely.
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Container } from '../container';

const WRITE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function legacyGuard(container: Container): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!WRITE.has(req.method)) return next();
    const requestId = (req as Request & { requestId?: string }).requestId ?? 'unknown';
    if (!container.config.LEGACY_ROUTES_ENABLED) {
      res.status(404).json({ error: { code: 'LEGACY_ROUTES_DISABLED', message: 'Legacy write routes are disabled', requestId } });
      return;
    }
    const assetId = (req.params?.id ?? req.params?.assetId ?? req.path.split('/').filter(Boolean)[0]) as string | undefined;
    const bodyAssetId = typeof req.body?.assetId === 'string' ? req.body.assetId : undefined;
    for (const candidate of [assetId, bodyAssetId]) {
      if (!candidate) continue;
      const asset = await container.db.asset.findUnique({ where: { assetId: candidate }, select: { ledgerVersion: true } }).catch(() => null);
      if (asset?.ledgerVersion != null) {
        res.status(409).json({
          error: { code: 'LEGACY_ROUTE_DISABLED_FOR_LEDGER_ASSET', message: 'This asset is on the ledger; use the rail endpoints', requestId },
        });
        return;
      }
    }
    next();
  };
}
