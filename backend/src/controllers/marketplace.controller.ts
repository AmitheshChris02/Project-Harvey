import { Request, Response, NextFunction } from 'express';

export async function getListings(req: Request, res: Response, next: NextFunction) {
  try { res.json([]); } catch (e) { next(e); }
}
export async function createListing(req: Request, res: Response, next: NextFunction) {
  try { res.status(201).json({ message: 'createListing stub' }); } catch (e) { next(e); }
}
export async function createOrder(req: Request, res: Response, next: NextFunction) {
  try { res.status(201).json({ message: 'createOrder stub', id: req.params.id }); } catch (e) { next(e); }
}
export async function cancelListing(req: Request, res: Response, next: NextFunction) {
  try { res.json({ message: 'cancelListing stub', id: req.params.id }); } catch (e) { next(e); }
}
