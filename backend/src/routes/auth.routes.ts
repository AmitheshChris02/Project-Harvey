import { Router } from 'express';
import { authenticate } from '../middleware/authentication';

const router = Router();

router.get('/me', authenticate, (req, res) => { res.json((req as any).user); });
router.get('/me/workspaces', authenticate, (req, res) => { res.json({ workspaces: (req as any).user?.allowedWorkspaces ?? [] }); });
router.get('/me/permissions', authenticate, (req, res) => { res.json({ permissions: (req as any).user?.permissions ?? [] }); });

export default router;
