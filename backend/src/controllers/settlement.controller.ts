import { Request, Response, NextFunction } from 'express';

export async function listSettlements(req: Request, res: Response, next: NextFunction) {
  try { res.json([]); } catch (e) { next(e); }
}
export async function confirmFunds(req: Request, res: Response, next: NextFunction) {
  try { res.json({ message: 'confirmFunds stub', id: req.params.id }); } catch (e) { next(e); }
}
export async function cancelSettlement(req: Request, res: Response, next: NextFunction) {
  try { res.json({ message: 'cancelSettlement stub', id: req.params.id }); } catch (e) { next(e); }
}
