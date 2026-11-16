import { Router } from 'express';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';
import * as OperationsController from '../controllers/operations.controller';

const router = Router();

router.use(authenticate);
router.get('/verification', authorize('operations:verification'), OperationsController.getVerificationQueue);
router.get('/settlements', authorize('operations:settlements'), OperationsController.getSettlements);
router.get('/custody', authorize('operations:custody'), OperationsController.getCustody);
router.get('/servicing', authorize('operations:servicing'), OperationsController.getServicing);
router.get('/reconciliation', authorize('operations:reconciliation'), OperationsController.getReconciliation);

export default router;
