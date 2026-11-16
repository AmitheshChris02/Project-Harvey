import { Request, Response, NextFunction } from 'express';

// TODO: Replace with real OIDC token verification (e.g. jose jwtVerify against Keycloak JWKS)
export async function authenticate(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid Authorization header' });
    return;
  }
  // Stub: attach decoded claims to req.user
  // const token = header.slice(7);
  // (req as any).user = await verifyToken(token);
  next();
}
