import { Request, Response, NextFunction } from 'express';

export async function listTransactions(req: Request, res: Response, next: NextFunction) {
  try { res.json([]); } catch (e) { next(e); }
}
export async function getTransaction(req: Request, res: Response, next: NextFunction) {
  try { res.json({ id: req.params.id }); } catch (e) { next(e); }
}
