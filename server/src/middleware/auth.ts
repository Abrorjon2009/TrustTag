import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../db';

const DEV_FALLBACK_SECRET = 'trusttag_dev_only_jwt_secret_not_for_production';

function resolveJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (process.env.NODE_ENV === 'production') {
    // Refuse to boot: a missing/weak secret would let anyone forge login tokens.
    throw new Error('JWT_SECRET must be set to a random string of at least 32 characters in production');
  }
  if (secret) console.warn('[auth] JWT_SECRET is shorter than 32 characters');
  return secret || DEV_FALLBACK_SECRET;
}

export const JWT_SECRET = resolveJwtSecret();

/**
 * Verifies an access token and returns its user id. Refresh tokens (type: 'refresh')
 * are rejected so a long-lived refresh token can't be used as a session token.
 * Throws on any invalid token.
 */
export function verifyAccessToken(token: string): string {
  const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  if (
    typeof decoded !== 'object' ||
    decoded === null ||
    typeof decoded.userId !== 'string' ||
    decoded.type === 'refresh'
  ) {
    throw new Error('INVALID_TOKEN');
  }
  return decoded.userId;
}

export interface AuthRequest extends Request {
  userId?: string;
  user?: any;
}

function bearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice('Bearer '.length).trim() || null;
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const token = bearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required', code: 'UNAUTHENTICATED' });
    }

    const userId = verifyAccessToken(token);
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { wallet: true },
    });

    if (!user || user.isBanned) {
      return res.status(401).json({ error: 'User account invalid or suspended', code: 'ACCOUNT_INVALID' });
    }

    req.userId = user.id;
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session token', code: 'INVALID_TOKEN' });
  }
}

export async function optionalAuth(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const token = bearerToken(req);
    if (token) {
      const userId = verifyAccessToken(token);
      const user = await prisma.user.findUnique({
        where: { id: userId },
        include: { wallet: true },
      });
      if (user && !user.isBanned) {
        req.userId = user.id;
        req.user = user;
      }
    }
  } catch (e) {
    // optional, proceed anyway
  }
  next();
}
