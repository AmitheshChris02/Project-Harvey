import { Router } from 'express';
import { register, login, me } from '../controllers/auth.controller';
import { authenticate } from '../middleware/authentication';

const router = Router();

router.post('/auth/register', register);
router.post('/auth/login', login);
router.get('/me', authenticate, me);
router.get('/me/workspaces', authenticate, (req, res) => { res.json({ workspaces: (req as any).user?.allowedWorkspaces ?? [] }); });
router.get('/me/permissions', authenticate, (req, res) => { res.json({ permissions: (req as any).user?.permissions ?? [] }); });

export default router;
