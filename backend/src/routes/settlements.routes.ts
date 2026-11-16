import { Router } from 'express';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';
import * as SettlementController from '../controllers/settlement.controller';

const router = Router();

router.use(authenticate);
router.get('/', authorize('settlements:read'), SettlementController.listSettlements);
router.post('/:id/confirm-funds', authorize('settlements:confirm'), SettlementController.confirmFunds);
router.post('/:id/cancel', authorize('settlements:cancel'), SettlementController.cancelSettlement);

export default router;
