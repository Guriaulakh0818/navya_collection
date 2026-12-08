import axios from 'axios';

import { BHARATSHIP_CONFIG } from '@/shared/config/bharatship';

export interface BharatShipAuthResult {
  success: boolean;
  message: string;
  statusCode: number;
  token?: string;
  raw?: Record<string, any>;
}

interface BharatShipTokenCache {
  token: string;
  createdAt: number;
  expiresAt: number;
}

let tokenCache: BharatShipTokenCache | null = null;
let activeAuthPromise: Promise<string> | null = null;

/**
 * Extracts expiration timestamp (ms) if token is a standard JWT with `exp` claim,
 * or if the auth response provides `expires_in` / `expiresIn`.
 */
function resolveTokenExpiryMs(token: string, rawData: any): number {
  const now = Date.now();
  const explicitSeconds = Number(
    rawData?.expires_in || rawData?.expiresIn || rawData?.data?.expires_in || 0,
  );
  if (explicitSeconds > 60) {
    return now + explicitSeconds * 1000;
  }

  const expiresAtStr = rawData?.expires_at || rawData?.data?.expires_at;
  if (typeof expiresAtStr === 'string' && expiresAtStr.trim()) {
    const parsedMs = Date.parse(expiresAtStr.replace(' ', 'T'));
    if (!Number.isNaN(parsedMs) && parsedMs > now) {
      return parsedMs;
    }
  }

  // Try parsing JWT exp claim without external deps
  try {
    const parts = token.split('.');
    if (parts.length === 3) {
      const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
      const payload = JSON.parse(payloadJson);
      if (typeof payload?.exp === 'number' && payload.exp * 1000 > now) {
        return payload.exp * 1000;
      }
    }
  } catch {
    // Not a JWT or invalid base64 payload — fall back to default TTL
  }

  return now + BHARATSHIP_CONFIG.defaultTokenTtlMs;
}

export function getBharatShipCredentials(): { email: string; password: string } {
  const email = (process.env.BHARATSHIP_EMAIL || BHARATSHIP_CONFIG.email || '').trim();
  const password = (process.env.BHARATSHIP_PASSWORD || BHARATSHIP_CONFIG.password || '').trim();

  if (!email || !password) {
    throw new Error(
      'Missing BharatShip credentials. Set BHARATSHIP_EMAIL and BHARATSHIP_PASSWORD in environment variables.',
    );
  }

  return { email, password };
}

/**
 * Authenticates against POST https://app.bharatship.com/api/authToken
 * and caches the returned token safely in server memory.
 */
export async function authenticateBharatShip(): Promise<BharatShipAuthResult> {
  try {
    const { email, password } = getBharatShipCredentials();
    const authUrl = `${BHARATSHIP_CONFIG.baseUrl}${BHARATSHIP_CONFIG.endpoints.AUTH_TOKEN}`;

    const response = await axios.post(
      authUrl,
      { email, password },
      {
        timeout: BHARATSHIP_CONFIG.requestTimeoutMs,
        headers: {
          'Content-Type': 'application/json',
        },
      },
    );

    const payload = response.data || {};
    const token: string | undefined =
      payload.token ||
      payload.authToken ||
      payload.access_token ||
      payload.accessToken ||
      payload.data?.token ||
      payload.data?.authToken ||
      payload.data?.access_token ||
      (typeof payload.data === 'string' ? payload.data : undefined);

    if (!token || typeof token !== 'string') {
      throw new Error('BharatShip /authToken response did not contain a valid token string.');
    }

    const now = Date.now();
    tokenCache = {
      token,
      createdAt: now,
      expiresAt: resolveTokenExpiryMs(token, payload),
    };

    return {
      success: true,
      message: 'Authenticated with BharatShip successfully.',
      statusCode: 200,
      token,
      raw: payload,
    };
  } catch (error: any) {
    const errorMessage =
      error?.response?.data?.message ||
      error?.response?.data?.error ||
      error?.message ||
      'BharatShip authentication failed.';

    console.error('[BHARATSHIP_AUTH_ERROR]', {
      status: error?.response?.status,
      message: errorMessage,
    });

    return {
      success: false,
      message: errorMessage,
      statusCode: error?.response?.status || 500,
    };
  }
}

/**
 * Returns a valid cached BharatShip auth token or refreshes it using single-flight locking.
 */
export async function getBharatShipToken(forceRefresh = false): Promise<string> {
  const SAFETY_BUFFER_MS = 5 * 60 * 1000;

  if (!forceRefresh && tokenCache && tokenCache.expiresAt - SAFETY_BUFFER_MS > Date.now()) {
    return tokenCache.token;
  }

  if (activeAuthPromise) {
    return activeAuthPromise;
  }

  activeAuthPromise = (async () => {
    try {
      const authRes = await authenticateBharatShip();
      if (!authRes.success || !authRes.token) {
        throw new Error(authRes.message || 'Unable to obtain BharatShip authentication token.');
      }
      return authRes.token;
    } finally {
      activeAuthPromise = null;
    }
  })();

  return activeAuthPromise;
}

export function clearBharatShipTokenCache(): void {
  tokenCache = null;
}

export function getBharatShipTokenStatus(): { hasToken: boolean; expiresAt: string | null } {
  return {
    hasToken: Boolean(tokenCache && tokenCache.expiresAt > Date.now()),
    expiresAt: tokenCache ? new Date(tokenCache.expiresAt).toISOString() : null,
  };
}
