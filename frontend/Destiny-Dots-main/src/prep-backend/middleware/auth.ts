import type { Context, Next } from 'hono';
import { SignJWT, jwtVerify } from 'jose';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';

const secretKey = new TextEncoder().encode(env.JWT_SECRET);

export interface JWTPayload {
  user_id: number;
  username: string;
  role: string;
  token_type: 'access' | 'refresh';
  jti?: string;
}

export async function signAccessToken(user: { id: number; username: string; role: string }): Promise<string> {
  return new SignJWT({
    user_id: user.id,
    username: user.username,
    role: user.role,
    token_type: 'access',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(secretKey);
}

export async function signRefreshToken(user: { id: number; username: string; role: string }): Promise<string> {
  const jti = crypto.randomUUID();
  return new SignJWT({
    user_id: user.id,
    username: user.username,
    role: user.role,
    token_type: 'refresh',
    jti,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${env.REFRESH_TOKEN_TTL_SECONDS}s`)
    .sign(secretKey);
}

export async function issueTokenPair(user: { id: number; username: string; role: string }) {
  const [access, refresh] = await Promise.all([signAccessToken(user), signRefreshToken(user)]);
  return { access, refresh };
}

export async function verifyToken(token: string): Promise<JWTPayload> {
  const { payload } = await jwtVerify(token, secretKey);
  return payload as unknown as JWTPayload;
}

export function serializeUser(user: {
  id: number;
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  role: string;
  isActive: boolean;
  isStaff: boolean;
  isSuperuser: boolean;
  dateJoined: Date;
}) {
  const isAdminUser = user.role === 'admin' || user.isStaff || user.isSuperuser;
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    first_name: user.firstName,
    last_name: user.lastName,
    phone: user.phone,
    role: user.role,
    is_admin_user: isAdminUser,
    is_active: user.isActive,
    date_joined: user.dateJoined.toISOString(),
  };
}

export type AuthUser = Awaited<ReturnType<typeof prisma.user.findUnique>> & {};

declare module 'hono' {
  interface ContextVariableMap {
    user: NonNullable<AuthUser>;
  }
}

export async function requireAuth(c: Context, next: Next) {
  const authHeader = c.req.header('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token) {
    return c.json({ detail: 'Authentication credentials were not provided.' }, 401);
  }

  try {
    const payload = await verifyToken(token);
    if (payload.token_type !== 'access') {
      return c.json({ detail: 'Given token not valid for any token type' }, 401);
    }

    const user = await prisma.user.findUnique({ where: { id: payload.user_id } });
    if (!user || !user.isActive) {
      return c.json({ detail: 'User not found or inactive.' }, 401);
    }

    c.set('user', user);
    await next();
  } catch {
    return c.json({ detail: 'Given token not valid for any token type' }, 401);
  }
}

export async function requireAdmin(c: Context, next: Next) {
  const user = c.get('user');
  if (!user || (user.role !== 'admin' && !user.isStaff && !user.isSuperuser)) {
    return c.json({ detail: 'You do not have permission to perform this action.' }, 403);
  }
  await next();
}
