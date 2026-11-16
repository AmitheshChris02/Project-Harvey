import { Request, Response, NextFunction } from 'express';

export function authorize(permission: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as any).user;
    if (!user?.permissions?.includes(permission)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    next();
  };
}
