// All rail routes (plan section 8). Each phase adds its router here.
import { Router } from 'express';
import type { Container } from '../container';
import { authenticate } from '../middleware/authentication';
import { asyncHandler } from '../lib/http/async-handler';
import { actorFrom } from '../lib/http/actor';
import { notFound } from '../lib/http/errors';
import { toHttp } from '../lib/db';
import { submissionRoutes } from './submissions.routes';
import { assetActionRoutes } from './asset-actions.routes';
import { purchaseRoutes } from './purchases.routes';
import { servicingRoutes } from './servicing.routes';
import { platformRoutes } from './platform.routes';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function railRoutes(container: Container): Router {
  const router = Router();
  router.use(submissionRoutes(container));
  router.use(assetActionRoutes(container));
  router.use(purchaseRoutes(container));
  router.use(servicingRoutes(container));
  router.use(platformRoutes(container));

  // GET /operations/:id — status of one tracked ledger operation. Non-UUID paths fall through to
  // the legacy operations workspace routes (/operations/verification, ...).
  router.get(
    '/operations/:operationId',
    authenticate,
    asyncHandler(async (req, res, next) => {
      const operationId = String(req.params.operationId);
      if (!UUID.test(operationId)) return next();
      const actor = await actorFrom(req, container.db);
      const op = await container.db.ledgerOperation.findUnique({ where: { id: operationId } });
      const context = (op?.context ?? {}) as { actorUserId?: string; visibleTo?: string[] };
      const visible = op && (context.actorUserId === actor.userId || context.visibleTo?.includes(actor.organizationId) || actor.permissions.includes('operations:reconciliation'));
      if (!op || !visible) throw notFound('OPERATION_NOT_FOUND');
      const status = op.status === 'COMMITTED' ? 'COMMITTED' : op.status === 'INVALID' ? 'REJECTED' : 'PENDING';
      res.json(toHttp({ operationId: op.id, status, ledgerStatus: op.status, function: op.functionName, subjectType: op.subjectType, subjectId: op.subjectId, reasonCode: op.errorCode ?? undefined, result: op.resultJson ?? undefined }));
    }),
  );

  return router;
}
