import { Request, Response, NextFunction } from 'express';
import { ROLE_PERMISSIONS } from '../config/permissions';
import type { AppRole } from '../types';

export function authorize(...permissions: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as any).user;
    const rolePerms = user?.role ? ROLE_PERMISSIONS[user.role as AppRole] ?? [] : [];
    const tokenPerms = user?.permissions ?? [];
    const userPerms = new Set([...rolePerms, ...tokenPerms]);

    const allowed = permissions.length === 0 || permissions.some((p) => userPerms.has(p));
    if (!allowed) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    next();
  };
}
