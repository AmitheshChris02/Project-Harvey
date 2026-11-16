import { Router } from 'express';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';
import * as GovernanceController from '../controllers/governance.controller';

const router = Router();

router.use(authenticate);
router.get('/network', authorize('governance:network'), GovernanceController.getNetwork);
router.get('/organizations', authorize('governance:organizations'), GovernanceController.getOrganizations);
router.get('/transactions', authorize('governance:transactions'), GovernanceController.getLedgerTransactions);
router.get('/audit', authorize('governance:audit'), GovernanceController.getAudit);
router.get('/compliance', authorize('governance:compliance'), GovernanceController.getCompliance);

export default router;
