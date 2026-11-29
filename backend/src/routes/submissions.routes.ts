import { Router } from 'express';
import { create, detail, editDraft, list } from '../controllers/submission.controller';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';

const router = Router();
router.use(authenticate, authorize('invoices:create'));
router.post('/', create);
router.get('/', list);
router.get('/:id', detail);
router.patch('/:id/draft', editDraft);

export default router;
