import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { UserPublic, UserRole } from './types.js';

export interface AuthTokenPayload {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
  iat: number;
  exp: number;
}

export interface AuthedRequest extends Request {
  user?: UserPublic;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function base64UrlDecode(input: string): Buffer {
  const padLen = (4 - (input.length % 4)) % 4;
  const padded = input.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat(padLen);
  return Buffer.from(padded, 'base64');
}

export function signToken(user: UserPublic, secret: string, ttlSeconds = 60 * 60 * 24 * 7): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload: AuthTokenPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    iat: now,
    exp: now + ttlSeconds,
  };
  const body = base64UrlEncode(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const sig = base64UrlEncode(crypto.createHmac('sha256', secret).update(data).digest());
  return `${data}.${sig}`;
}

export function verifyToken(token: string, secret: string): AuthTokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    if (!header || !body || !sig) return null;

    const data = `${header}.${body}`;
    const expectedSig = base64UrlEncode(crypto.createHmac('sha256', secret).update(data).digest());
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const parsed = JSON.parse(base64UrlDecode(body).toString('utf8')) as AuthTokenPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!parsed.sub || !parsed.role || typeof parsed.exp !== 'number' || parsed.exp < now) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth) return null;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match ? match[1].trim() : null;
}

export function createAuthMiddleware(
  secret: string,
  lookupUser: (id: string) => Promise<UserPublic | null>,
) {
  const attachUser = async (req: AuthedRequest): Promise<UserPublic | null> => {
    const token = extractBearerToken(req);
    if (!token) return null;
    const payload = verifyToken(token, secret);
    if (!payload) return null;
    const user = await lookupUser(payload.sub);
    if (!user) return null;
    req.user = user;
    return user;
  };

  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction): void => {
    void attachUser(req)
      .then((user) => {
        if (!user) {
          res.status(401).json({ error: 'Authentication required. Provide a valid Bearer token.' });
          return;
        }
        next();
      })
      .catch(next);
  };

  const optionalAuth = (req: AuthedRequest, _res: Response, next: NextFunction): void => {
    void attachUser(req)
      .then(() => next())
      .catch(next);
  };

  const requireAdmin = (req: AuthedRequest, res: Response, next: NextFunction): void => {
    void attachUser(req)
      .then((user) => {
        if (!user) {
          res.status(401).json({ error: 'Authentication required.' });
          return;
        }
        if (user.role !== 'admin') {
          res.status(403).json({ error: 'Admin role required for this action.' });
          return;
        }
        next();
      })
      .catch(next);
  };

  return { requireAuth, optionalAuth, requireAdmin };
}
