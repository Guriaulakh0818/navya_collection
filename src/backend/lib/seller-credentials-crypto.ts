import crypto from 'crypto';

import { prisma } from '@/lib/prisma';

import { ensureSellerComplianceSchema } from './seller-schema-guard';

const ALGO = 'aes-256-gcm';

function getEncryptionKey(): Buffer {
  const rawSecret =
    process.env.SELLER_CREDENTIAL_SECRET ||
    process.env.JWT_SECRET ||
    (process.env.NODE_ENV === 'production' ? '' : 'dev_only_seller_credential_secret_32chars');

  if (!rawSecret) {
    throw new Error('SELLER_CREDENTIAL_SECRET or JWT_SECRET is required in production.');
  }

  return crypto.createHash('sha256').update(rawSecret).digest();
}

/**
 * Encrypts the seller's initial onboarding password with AES-256-GCM so it can be
 * decrypted once when Admin approves the shop, sent in the welcome credentials email,
 * and immediately wiped from the database.
 */
export function encryptOnboardingPassword(plainPassword: string): string {
  const iv = crypto.randomBytes(12);
  const key = getEncryptionKey();
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(plainPassword, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${authTag.toString('base64')}.${encrypted.toString('base64')}`;
}

/**
 * Decrypts a stored AES-256-GCM onboarding password. Returns null if malformed or unreadable.
 */
export function decryptOnboardingPassword(payload?: string | null): string | null {
  if (!payload || typeof payload !== 'string') return null;
  const parts = payload.split('.');
  if (parts.length !== 3) return null;

  try {
    const iv = Buffer.from(parts[0], 'base64');
    const authTag = Buffer.from(parts[1], 'base64');
    const ciphertext = Buffer.from(parts[2], 'base64');
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv(ALGO, key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export async function saveEncryptedOnboardingPassword(
  sellerProfileId: string,
  plainPassword: string,
): Promise<void> {
  if (!sellerProfileId || !plainPassword) return;
  try {
    await ensureSellerComplianceSchema();
    const encrypted = encryptOnboardingPassword(plainPassword);
    await prisma.$executeRawUnsafe(
      `UPDATE "seller_profiles" SET "onboardingEncryptedPassword" = $1 WHERE "id" = $2`,
      encrypted,
      sellerProfileId,
    );
  } catch (err) {
    console.warn('⚠️ Failed to store encrypted onboarding credential:', err);
  }
}

/**
 * Reads & decrypts the temporary onboarding password once, then immediately clears it
 * from PostgreSQL so plaintext credentials are never retained after shop approval.
 */
export async function consumeEncryptedOnboardingPassword(
  sellerProfileId?: string | null,
): Promise<string | null> {
  if (!sellerProfileId) return null;
  try {
    await ensureSellerComplianceSchema();
    const rows = (await prisma.$queryRawUnsafe(
      `SELECT "onboardingEncryptedPassword" FROM "seller_profiles" WHERE "id" = $1 LIMIT 1`,
      sellerProfileId,
    )) as Array<{ onboardingEncryptedPassword?: string | null }>;

    const rawCipher = rows?.[0]?.onboardingEncryptedPassword;
    await clearEncryptedOnboardingPassword(sellerProfileId);
    return decryptOnboardingPassword(rawCipher);
  } catch (err) {
    console.warn('⚠️ Failed to consume onboarding credential:', err);
    return null;
  }
}

export async function clearEncryptedOnboardingPassword(
  sellerProfileId?: string | null,
): Promise<void> {
  if (!sellerProfileId) return;
  try {
    await prisma.$executeRawUnsafe(
      `UPDATE "seller_profiles" SET "onboardingEncryptedPassword" = NULL WHERE "id" = $1`,
      sellerProfileId,
    );
  } catch {
    // Non-fatal cleanup
  }
}
