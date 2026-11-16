import { Request, Response, NextFunction } from 'express';

export async function getNetwork(req: Request, res: Response, next: NextFunction) {
  try { res.json({}); } catch (e) { next(e); }
}
export async function getOrganizations(req: Request, res: Response, next: NextFunction) {
  try { res.json([]); } catch (e) { next(e); }
}
export async function getLedgerTransactions(req: Request, res: Response, next: NextFunction) {
  try { res.json([]); } catch (e) { next(e); }
}
export async function getAudit(req: Request, res: Response, next: NextFunction) {
  try { res.json([]); } catch (e) { next(e); }
}
export async function getCompliance(req: Request, res: Response, next: NextFunction) {
  try { res.json([]); } catch (e) { next(e); }
}
