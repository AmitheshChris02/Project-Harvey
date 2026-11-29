import { Router } from 'express';
import { streamWorkflow } from '../events/workflow-events';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';

const router = Router();
router.get('/', authenticate, authorize('invoices:create'), streamWorkflow);

export default router;
