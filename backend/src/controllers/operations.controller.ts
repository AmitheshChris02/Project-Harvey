import { Request, Response, NextFunction } from 'express';

export async function getVerificationQueue(req: Request, res: Response, next: NextFunction) {
  try { res.json([]); } catch (e) { next(e); }
}
export async function getSettlements(req: Request, res: Response, next: NextFunction) {
  try { res.json([]); } catch (e) { next(e); }
}
export async function getCustody(req: Request, res: Response, next: NextFunction) {
  try { res.json([]); } catch (e) { next(e); }
}
export async function getServicing(req: Request, res: Response, next: NextFunction) {
  try { res.json([]); } catch (e) { next(e); }
}
export async function getReconciliation(req: Request, res: Response, next: NextFunction) {
  try { res.json([]); } catch (e) { next(e); }
}
