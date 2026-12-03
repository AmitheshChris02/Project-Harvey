import { Router } from 'express';
import prisma from '../config/prisma';
import { authenticate } from '../middleware/authentication';

const router = Router();
router.use(authenticate);

router.get('/payer-lookup', async (req, res, next) => {
  try {
    const rows = await prisma.organization.findMany({
      select: { name: true },
      orderBy: { name: 'asc' },
    });
    res.json({ organizations: rows.map((r) => r.name) });
  } catch (err) {
    next(err);
  }
});

export default router;
