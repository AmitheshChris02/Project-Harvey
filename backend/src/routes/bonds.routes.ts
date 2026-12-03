import { Router } from 'express';
import { bondSubmissionHandlers } from '../controllers/submission.controller';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';

const router = Router();

router.use(authenticate, authorize('bonds:issue'));
router.post('/', bondSubmissionHandlers.create);
router.get('/', bondSubmissionHandlers.list);
router.get('/:id', bondSubmissionHandlers.detail);
router.patch('/:id/draft', bondSubmissionHandlers.editDraft);
router.post('/:id/verify', bondSubmissionHandlers.verify);
router.post('/:id/challenges', bondSubmissionHandlers.challenge);
router.post('/:id/attest', bondSubmissionHandlers.attest);

export default router;
