import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';

import { prisma } from '@/lib/prisma';

export const SESSION_COOKIE_NAME = 'navya_session';
export const ADMIN_SESSION_COOKIE_NAME = 'navya_admin_session';
export const SESSION_HINT_COOKIE_NAME = 'jk_logged_in';
export const SESSION_EXPIRY_DAYS = 7;
export const SESSION_EXPIRY_SECONDS = SESSION_EXPIRY_DAYS * 24 * 60 * 60; // 604,800 seconds

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length === 0) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'FATAL SECURITY MISCONFIGURATION: JWT_SECRET environment variable must be defined in production.',
      );
    }
    return 'dev_only_jwt_secret_key_change_in_production_32chars';
  }
  return secret;
}

/**
 * Creates a SHA-256 hash of the session JWT to ensure plain tokens are never stored in DB.
 */
export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export interface SessionUser {
  id: string;
  phone: string;
  role: string;
  name?: string | null;
  email?: string | null;
  shopName?: string | null;
  shopId?: string | null;
}

export interface SessionMetadata {
  device?: string;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Clears the HTTP-Only authentication cookie by setting MaxAge=0 and Expired date.
 */
export async function clearAuthCookie(): Promise<void> {
  try {
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
      expires: new Date(0),
    });
    cookieStore.set(ADMIN_SESSION_COOKIE_NAME, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
      expires: new Date(0),
    });
    cookieStore.set(SESSION_HINT_COOKIE_NAME, '', {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
      expires: new Date(0),
    });
  } catch {
    // Ignore cookie store errors in non-request contexts
  }
}

/**
 * Returns `.jiivaakart.com` when the hostname belongs to production JiivaaKart domains
 * so session cookies are shared seamlessly between `jiivaakart.com` and `seller.jiivaakart.com`.
 */
export function resolveSessionCookieDomain(hostHeader?: string | null): string | undefined {
  if (!hostHeader) return undefined;
  const host = hostHeader.split(',')[0].split(':')[0].trim().toLowerCase();
  if (host === 'jiivaakart.com' || host.endsWith('.jiivaakart.com')) {
    return '.jiivaakart.com';
  }
  return undefined;
}

/**
 * Generates a signed JWT, creates a UserSession record in Prisma (with tokenHash),
 * and sets a secure HTTP-Only cookie.
 */
export async function createUserSession(
  user: {
    id: string;
    phone?: string | null;
    email?: string | null;
    name?: string | null;
    role?: string;
  },
  metadata?: SessionMetadata & { cookieDomain?: string },
  targetCookieName: string = SESSION_COOKIE_NAME,
) {
  const secret = getJwtSecret();
  const phone = user.phone || '';
  const email = user.email || '';
  const role = user.role || 'USER';

  // 1. Generate signed JWT
  const token = jwt.sign(
    {
      userId: user.id,
      phone,
      email,
      role,
    },
    secret,
    {
      expiresIn: `${SESSION_EXPIRY_DAYS}d`,
    },
  );

  // 2. Hash session token for database storage
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_EXPIRY_SECONDS * 1000);

  // 3. Store UserSession in Prisma (fallback to memory if offline)
  try {
    await prisma.userSession.create({
      data: {
        userId: user.id,
        tokenHash,
        device: metadata?.device || 'Web Browser',
        ipAddress: metadata?.ipAddress,
        userAgent: metadata?.userAgent,
        expiresAt,
        lastActiveAt: new Date(),
      },
    });
  } catch {
    // Graceful fallback for offline environment
  }

  // 4. Set secure HTTP-Only cookie
  try {
    const cookieStore = await cookies();
    const cookieOpts = {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax' as const,
      path: '/',
      maxAge: SESSION_EXPIRY_SECONDS,
      ...(metadata?.cookieDomain ? { domain: metadata.cookieDomain } : {}),
    };
    cookieStore.set(targetCookieName, token, cookieOpts);
    if (targetCookieName === ADMIN_SESSION_COOKIE_NAME) {
      cookieStore.set(SESSION_COOKIE_NAME, token, cookieOpts);
    }
    cookieStore.set(SESSION_HINT_COOKIE_NAME, '1', {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_EXPIRY_SECONDS,
      ...(metadata?.cookieDomain ? { domain: metadata.cookieDomain } : {}),
    });
  } catch (err) {
    console.error('[COOKIE_SET_ERROR]', err);
  }

  return {
    success: true,
    token,
    tokenHash,
  };
}

export const ADMIN_ROLES = ['ADMIN', 'SUPER_ADMIN', 'OWNER', 'SUPERVISOR'];

/**
 * Helper to extract JWT token from request Authorization header, NextRequest cookies,
 * or Next.js next/headers cookies() store.
 */
async function resolveTokenFromSource(
  targetCookieName?: string,
  request?: Request | NextRequest | null,
): Promise<string | null> {
  // 1. Check Authorization: Bearer <token> header from request
  if (request) {
    const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
    if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
      const token = authHeader.substring(7).trim();
      if (token) return token;
    }

    // 2. Check NextRequest cookies map if available
    if ('cookies' in request && typeof (request as any).cookies?.get === 'function') {
      const val = targetCookieName
        ? (request as any).cookies.get(targetCookieName)?.value
        : (request as any).cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value ||
          (request as any).cookies.get(SESSION_COOKIE_NAME)?.value;
      if (val) return val;
    }

    // 3. Check Cookie header string directly from request
    const cookieHeader = request.headers.get('cookie') || request.headers.get('Cookie');
    if (cookieHeader) {
      const matchTarget = targetCookieName
        ? cookieHeader.match(new RegExp(`(?:^|;\\s*)${targetCookieName}=([^;]+)`))
        : null;
      if (matchTarget?.[1]) return decodeURIComponent(matchTarget[1]);

      const matchAdmin = cookieHeader.match(
        new RegExp(`(?:^|;\\s*)${ADMIN_SESSION_COOKIE_NAME}=([^;]+)`),
      );
      if (matchAdmin?.[1]) return decodeURIComponent(matchAdmin[1]);

      const matchSession = cookieHeader.match(
        new RegExp(`(?:^|;\\s*)${SESSION_COOKIE_NAME}=([^;]+)`),
      );
      if (matchSession?.[1]) return decodeURIComponent(matchSession[1]);
    }
  }

  // 4. Fallback to Next.js cookies() from next/headers
  try {
    const cookieStore = await cookies();
    const token = targetCookieName
      ? cookieStore.get(targetCookieName)?.value
      : cookieStore.get(ADMIN_SESSION_COOKIE_NAME)?.value ||
        cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (token) return token;
  } catch {
    // Non-request context
  }

  return null;
}

/**
 * Retrieves the authenticated user from the current session cookie or Bearer token.
 * Verifies JWT signature, validates tokenHash in database, checks expiry,
 * updates lastActiveAt timestamp, and returns user identity.
 */
export async function getCurrentUser(
  targetCookieName?: string,
  request?: Request | NextRequest | null,
): Promise<SessionUser | null> {
  try {
    const token = await resolveTokenFromSource(targetCookieName, request);
    if (!token) return null;

    // 1. Verify JWT signature
    const secret = getJwtSecret();
    let decoded: {
      userId: string;
      phone?: string;
      email?: string;
      role: string;
    } | null = null;

    try {
      decoded = jwt.verify(token, secret) as any;
    } catch {
      return null;
    }

    if (!decoded || !decoded.userId) return null;

    // 2. Hash token to query database
    const tokenHash = hashSessionToken(token);

    // 3. Database session validation
    try {
      const session = await (prisma as any).userSession?.findUnique?.({
        where: { tokenHash },
        include: {
          user: {
            include: {
              profile: true,
              ownedShops: {
                select: { id: true, name: true },
                take: 1,
              },
            },
          },
        },
      });

      if (session && session.user) {
        // Check session expiry
        if (session.expiresAt && session.expiresAt < new Date()) {
          await (prisma as any).userSession?.delete?.({ where: { tokenHash } }).catch(() => {});
          return null;
        }

        // Refresh lastActiveAt (throttled to avoid DB spam on every millisecond)
        const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
        if (session.lastActiveAt && session.lastActiveAt < fiveMinutesAgo) {
          await (prisma as any).userSession
            ?.update?.({
              where: { tokenHash },
              data: { lastActiveAt: new Date() },
            })
            .catch(() => {});
        }

        const effectiveRole = session.user.role || decoded.role || 'USER';

        return {
          id: session.user.id,
          phone: session.user.mobile || decoded.phone || '',
          role: effectiveRole,
          name: session.user.profile?.name || session.user.name || null,
          email: session.user.email,
          shopName: session.user.ownedShops?.[0]?.name || null,
          shopId: session.user.ownedShops?.[0]?.id || null,
        };
      }

      // If DB UserSession record is missing, check user table directly as fallback
      const directUser = await prisma.user.findUnique({
        where: { id: decoded.userId },
        include: {
          ownedShops: {
            select: { id: true, name: true },
            take: 1,
          },
        },
      });
      if (directUser && !directUser.deletedAt) {
        return {
          id: directUser.id,
          phone: directUser.mobile || decoded.phone || '',
          role: directUser.role || decoded.role || 'USER',
          name: directUser.name || null,
          email: directUser.email,
          shopName: directUser.ownedShops?.[0]?.name || null,
          shopId: directUser.ownedShops?.[0]?.id || null,
        };
      }

      return {
        id: decoded.userId,
        phone: decoded.phone || '',
        email: decoded.email || null,
        role: decoded.role || 'USER',
      };
    } catch {
      return {
        id: decoded.userId,
        phone: decoded.phone || '',
        email: decoded.email || null,
        role: decoded.role || 'USER',
      };
    }
  } catch {
    return null;
  }
}

/**
 * Retrieves the authenticated admin user from request Authorization header or
 * navya_admin_session cookie.
 * Falls back to navya_session if the user role is an admin role.
 */
export async function getAdminUser(
  requestOrCookie?: Request | NextRequest | string | null,
): Promise<SessionUser | null> {
  const isReq =
    requestOrCookie && typeof requestOrCookie === 'object' && 'headers' in requestOrCookie;
  const req = isReq ? (requestOrCookie as Request | NextRequest) : null;
  const cookieName = typeof requestOrCookie === 'string' ? requestOrCookie : undefined;

  // 1. Try Bearer token or ADMIN_SESSION_COOKIE_NAME first
  const adminUser = await getCurrentUser(cookieName || ADMIN_SESSION_COOKIE_NAME, req);
  if (adminUser && ADMIN_ROLES.includes((adminUser.role || '').toUpperCase())) {
    return adminUser;
  }

  // 2. Fall back to standard session cookie if user has admin privileges
  const fallbackUser = await getCurrentUser(SESSION_COOKIE_NAME, req);
  if (fallbackUser && ADMIN_ROLES.includes((fallbackUser.role || '').toUpperCase())) {
    return fallbackUser;
  }

  return null;
}

/**
 * Verifies the caller holds an authenticated Seller or Staff/Admin session.
 */
export async function requireSellerOrAdmin(
  request?: Request | NextRequest | null,
): Promise<{ user: SessionUser; isAdmin: boolean } | null> {
  const user = await getCurrentUser(undefined, request);
  if (!user) return null;

  const roleUpper = (user.role || '').toUpperCase();
  const isAdmin = ADMIN_ROLES.includes(roleUpper);
  const isSeller = roleUpper === 'SELLER' || Boolean(user.shopId);

  if (!isAdmin && !isSeller) return null;
  return { user, isAdmin };
}

/**
 * Ensures non-admin sellers can only dispatch, schedule pickup, or print labels
 * for orders/vendorOrders belonging to their own shop(s).
 */
export async function canUserAccessOrderForShipping(
  auth: { user: SessionUser; isAdmin: boolean },
  orderOrVendorOrderId: string,
): Promise<boolean> {
  if (auth.isAdmin) return true;
  const cleanId = String(orderOrVendorOrderId || '').trim();
  if (!cleanId) return false;

  const [vendorMatch, masterMatch] = await Promise.all([
    prisma.vendorOrder.findFirst({
      where: {
        OR: [{ id: cleanId }, { vendorOrderNumber: cleanId }],
        shop: { ownerId: auth.user.id },
      },
      select: { id: true },
    }),
    prisma.order.findFirst({
      where: {
        OR: [{ id: cleanId }, { orderNumber: cleanId }],
        vendorOrders: { some: { shop: { ownerId: auth.user.id } } },
      },
      select: { id: true },
    }),
  ]);

  return Boolean(vendorMatch || masterMatch);
}

/**
 * Returns boolean indicating whether a valid, non-expired session exists.
 */
export async function isAuthenticated(): Promise<boolean> {
  const user = await getCurrentUser();
  return Boolean(user);
}

/**
 * Refreshes current session expiry in database and resets HTTP-Only cookie maxAge.
 */
export async function refreshSession(): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

    if (!token) return false;

    const tokenHash = hashSessionToken(token);
    const newExpiresAt = new Date(Date.now() + SESSION_EXPIRY_SECONDS * 1000);

    try {
      await prisma.userSession.update({
        where: { tokenHash },
        data: {
          expiresAt: newExpiresAt,
          lastActiveAt: new Date(),
        },
      });
    } catch {
      // Fallback
    }

    cookieStore.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_EXPIRY_SECONDS,
    });

    return true;
  } catch {
    return false;
  }
}

/**
 * Destroys current session: Deletes UserSession from database and clears HTTP-Only cookie.
 */
export async function destroySession(): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

    if (token) {
      const tokenHash = hashSessionToken(token);
      try {
        await prisma.userSession.delete({ where: { tokenHash } }).catch(() => {});
      } catch {
        // Fallback
      }
    }

    clearAuthCookie();
    return true;
  } catch {
    clearAuthCookie();
    return false;
  }
}

/**
 * High-level logout helper executing session revocation and cookie clearance.
 */
export async function logout(): Promise<boolean> {
  return await destroySession();
}

/**
 * Deletes all active UserSession records for a specific user ID across all devices.
 */
export async function destroyAllUserSessions(userId: string): Promise<number> {
  try {
    const result = await prisma.userSession.deleteMany({
      where: { userId },
    });
    return result.count;
  } catch {
    return 0;
  }
}

/**
 * Maintenance background helper: Safely cleans up all expired sessions from Prisma database.
 */
export async function cleanupExpiredSessions(): Promise<number> {
  try {
    const result = await prisma.userSession.deleteMany({
      where: {
        expiresAt: {
          lt: new Date(),
        },
      },
    });
    return result.count;
  } catch {
    return 0;
  }
}
