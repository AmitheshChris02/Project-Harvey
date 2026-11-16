import { Router } from 'express';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';
import * as BondController from '../controllers/bond.controller';

const router = Router();

router.use(authenticate);
router.post('/', authorize('bonds:create'), BondController.createBond);
router.post('/:id/issue', authorize('bonds:issue'), BondController.issueBond);
router.get('/:id/units', authorize('bonds:read'), BondController.getBondUnits);
router.post('/:id/buy', authorize('bonds:buy'), BondController.buyUnits);

export default router;
