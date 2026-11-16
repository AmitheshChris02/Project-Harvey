import { Request, Response, NextFunction } from 'express';

export async function createBond(req: Request, res: Response, next: NextFunction) {
  try { res.status(201).json({ message: 'createBond stub' }); } catch (e) { next(e); }
}
export async function issueBond(req: Request, res: Response, next: NextFunction) {
  try { res.json({ message: 'issueBond stub', id: req.params.id }); } catch (e) { next(e); }
}
export async function getBondUnits(req: Request, res: Response, next: NextFunction) {
  try { res.json({ id: req.params.id, units: [] }); } catch (e) { next(e); }
}
export async function buyUnits(req: Request, res: Response, next: NextFunction) {
  try { res.json({ message: 'buyUnits stub', id: req.params.id }); } catch (e) { next(e); }
}
