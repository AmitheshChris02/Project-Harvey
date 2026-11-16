import { Router } from 'express';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';
import * as TransactionController from '../controllers/transaction.controller';

const router = Router();

router.use(authenticate);
router.get('/', authorize('transactions:read'), TransactionController.listTransactions);
router.get('/:id', authorize('transactions:read'), TransactionController.getTransaction);

export default router;
