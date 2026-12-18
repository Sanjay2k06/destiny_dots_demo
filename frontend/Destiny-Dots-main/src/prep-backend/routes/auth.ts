import { Hono } from 'hono';
import bcrypt from 'bcryptjs';
import { prisma } from '../db/prisma.js';
import { env } from '../config/env.js';
import {
  issueTokenPair,
  requireAuth,
  serializeUser,
  signAccessToken,
  signRefreshToken,
  verifyToken,
} from '../middleware/auth.js';

export const authRoutes = new Hono();

authRoutes.post('/signup/', async (c) => {
  const body = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const username = String(body.username || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const firstName = String(body.first_name || '').trim();
  const lastName = String(body.last_name || '').trim();
  const phone = String(body.phone || '').trim();

  if (!username || !email || !password) {
    return c.json({ detail: 'Username, email, and password are required.' }, 400);
  }
  if (password.length < 6) {
    return c.json({ password: ['Password must be at least 6 characters.'] }, 400);
  }

  const existing = await prisma.user.findFirst({
    where: { OR: [{ username }, { email }] },
  });
  if (existing) {
    if (existing.username === username) {
      return c.json({ username: ['A user with that username already exists.'] }, 400);
    }
    return c.json({ email: ['A user with that email already exists.'] }, 400);
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: {
      username,
      email,
      password: passwordHash,
      firstName,
      lastName,
      phone,
      role: 'student',
      profile: { create: {} },
      subscription: { create: { planName: 'free' } },
    },
  });

  const tokens = await issueTokenPair(user);
  return c.json({ user: serializeUser(user), ...tokens }, 201);
});

authRoutes.post('/login/', async (c) => {
  const body = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const identifier = String(body.username || body.email || '').trim();
  const password = String(body.password || '');

  if (!identifier || !password) {
    return c.json({ detail: 'Username/email and password are required.' }, 400);
  }

  const user = await prisma.user.findFirst({
    where: {
      OR: [{ username: identifier }, { email: identifier.toLowerCase() }],
    },
  });

  if (!user || !(await bcrypt.compare(password, user.password))) {
    return c.json({ detail: 'Invalid credentials.' }, 401);
  }
  if (!user.isActive) {
    return c.json({ detail: 'User account is disabled.' }, 403);
  }

  await prisma.user.update({ where: { id: user.id }, data: { lastLogin: new Date() } });
  const tokens = await issueTokenPair(user);
  return c.json({ user: serializeUser(user), ...tokens });
});

authRoutes.post('/destiny-sso/', async (c) => {
  const secret = c.req.header('X-Destiny-SSO-Secret') || '';
  if (env.DESTINY_SSO_SECRET && secret !== env.DESTINY_SSO_SECRET) {
    return c.json({ detail: 'Invalid SSO secret.' }, 403);
  }

  const body = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const email = String(body.email || '').trim().toLowerCase();
  const name = String(body.name || '').trim();
  const role = body.role === 'admin' ? 'admin' : 'student';

  if (!email) {
    return c.json({ detail: 'Email is required.' }, 400);
  }

  const [firstName, ...rest] = name.split(' ');
  const lastName = rest.join(' ');
  let user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    const baseUsername = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_') || 'user';
    const username = `${baseUsername}_${Math.floor(1000 + Math.random() * 9000)}`;
    const randomPass = await bcrypt.hash(crypto.randomUUID(), 10);
    user = await prisma.user.create({
      data: {
        username,
        email,
        password: randomPass,
        firstName: firstName || '',
        lastName: lastName || '',
        role,
        profile: { create: {} },
        subscription: { create: { planName: 'free' } },
      },
    });
  } else {
    user = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(firstName ? { firstName } : {}),
        ...(lastName ? { lastName } : {}),
        lastLogin: new Date(),
      },
    });
  }

  const tokens = await issueTokenPair(user);
  return c.json({ user: serializeUser(user), ...tokens });
});

authRoutes.post('/logout/', requireAuth, async (c) => {
  const body = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const refresh = String(body.refresh || '').trim();
  if (refresh) {
    await prisma.blacklistedToken
      .upsert({
        where: { token: refresh },
        update: {},
        create: {
          token: refresh,
          expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_SECONDS * 1000),
        },
      })
      .catch(() => {});
  }
  return c.json({ detail: 'Logged out successfully.' });
});

authRoutes.get('/me/', requireAuth, async (c) => {
  const user = c.get('user');
  return c.json(serializeUser(user));
});

authRoutes.post('/token/refresh/', async (c) => {
  const body = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const refresh = String(body.refresh || '').trim();
  if (!refresh) {
    return c.json({ detail: 'Refresh token is required.' }, 400);
  }

  const blacklisted = await prisma.blacklistedToken.findUnique({ where: { token: refresh } });
  if (blacklisted) {
    return c.json({ detail: 'Token is blacklisted.' }, 401);
  }

  try {
    const payload = await verifyToken(refresh);
    if (payload.token_type !== 'refresh') {
      return c.json({ detail: 'Invalid refresh token.' }, 401);
    }
    const user = await prisma.user.findUnique({ where: { id: payload.user_id } });
    if (!user || !user.isActive) {
      return c.json({ detail: 'User not found or inactive.' }, 401);
    }

    // Rotate refresh token
    await prisma.blacklistedToken
      .create({
        data: {
          token: refresh,
          expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_SECONDS * 1000),
        },
      })
      .catch(() => {});

    const [access, newRefresh] = await Promise.all([signAccessToken(user), signRefreshToken(user)]);
    return c.json({ access, refresh: newRefresh });
  } catch {
    return c.json({ detail: 'Token is invalid or expired.' }, 401);
  }
});

authRoutes.post('/forgot-password/', async (c) => {
  const body = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const email = String(body.email || '').trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    return c.json({ detail: 'If the email exists, an OTP has been generated.' });
  }
  const code = String(Math.floor(100000 + Math.random() * 900000));
  await prisma.passwordResetOTP.create({
    data: { userId: user.id, code },
  });
  return c.json({
    detail: 'OTP generated successfully.',
    demo_otp: code,
  });
});

authRoutes.post('/reset-password/', async (c) => {
  const body = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const email = String(body.email || '').trim().toLowerCase();
  const otp = String(body.otp || '').trim();
  const newPassword = String(body.new_password || '');

  if (!email || !otp || newPassword.length < 6) {
    return c.json({ detail: 'Valid email, OTP, and password (min 6 chars) are required.' }, 400);
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    return c.json({ detail: 'Invalid email or OTP.' }, 400);
  }

  const otpRecord = await prisma.passwordResetOTP.findFirst({
    where: { userId: user.id, code: otp, used: false },
    orderBy: { createdAt: 'desc' },
  });

  if (!otpRecord || Date.now() - otpRecord.createdAt.getTime() > 15 * 60 * 1000) {
    return c.json({ detail: 'Invalid or expired OTP.' }, 400);
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { password: passwordHash } }),
    prisma.passwordResetOTP.update({ where: { id: otpRecord.id }, data: { used: true } }),
  ]);

  return c.json({ detail: 'Password reset successfully.' });
});
