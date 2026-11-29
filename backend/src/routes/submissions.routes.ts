import { Router } from 'express';
import { attest, challenge, create, detail, editDraft, list, verify } from '../controllers/submission.controller';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';

const router = Router();
router.use(authenticate, authorize('invoices:create'));
router.post('/', create);
router.get('/', list);
router.get('/:id', detail);
router.patch('/:id/draft', editDraft);
router.post('/:id/verify', verify);
router.post('/:id/challenges', challenge);
router.post('/:id/attest', attest);

export default router;
