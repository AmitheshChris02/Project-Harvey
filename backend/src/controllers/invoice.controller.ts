import { Request, Response, NextFunction } from 'express';

export async function createInvoice(req: Request, res: Response, next: NextFunction) {
  try { res.status(201).json({ message: 'createInvoice stub' }); } catch (e) { next(e); }
}
export async function acknowledgeInvoice(req: Request, res: Response, next: NextFunction) {
  try { res.json({ message: 'acknowledgeInvoice stub', id: req.params.id }); } catch (e) { next(e); }
}
export async function disputeInvoice(req: Request, res: Response, next: NextFunction) {
  try { res.json({ message: 'disputeInvoice stub', id: req.params.id }); } catch (e) { next(e); }
}
export async function verifyInvoice(req: Request, res: Response, next: NextFunction) {
  try { res.json({ message: 'verifyInvoice stub', id: req.params.id }); } catch (e) { next(e); }
}
export async function requestPurchase(req: Request, res: Response, next: NextFunction) {
  try { res.json({ message: 'requestPurchase stub', id: req.params.id }); } catch (e) { next(e); }
}
export async function makeOffer(req: Request, res: Response, next: NextFunction) {
  try { res.json({ message: 'makeOffer stub', id: req.params.id }); } catch (e) { next(e); }
}
export async function acceptOffer(req: Request, res: Response, next: NextFunction) {
  try { res.json({ message: 'acceptOffer stub', id: req.params.id }); } catch (e) { next(e); }
}
