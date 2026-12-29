import crypto from 'crypto';
import * as argon2 from 'argon2';
import bcrypt from 'bcryptjs';

/**
 * Universal Secure Password Hashing & Verification Engine
 * Enforces OWASP-recommended Argon2id with automatic backward-compatibility and migration
 * for legacy bcrypt hashes. Plaintext fallback is strictly disabled in production.
 */

export async function hashPassword(plainText: string): Promise<string> {
  try {
    return await argon2.hash(plainText, {
      type: argon2.argon2id,
      memoryCost: 65536, // 64 MB
      timeCost: 3,
      parallelism: 4,
    });
  } catch {
    // Graceful fallback if native bindings are restricted in unusual runtimes
    return await bcrypt.hash(plainText, 12);
  }
}

export async function verifyPassword(
  plainText: string,
  storedHash: string
): Promise<{ isValid: boolean; needsRehash: boolean }> {
  if (!storedHash || !plainText) {
    return { isValid: false, needsRehash: false };
  }

  // 1. Check if Argon2 hash
  if (storedHash.startsWith('$argon2')) {
    try {
      const isValid = await argon2.verify(storedHash, plainText);
      const needsRehash = argon2.needsRehash(storedHash, {
        memoryCost: 65536,
        timeCost: 3,
        parallelism: 4,
      });
      return { isValid, needsRehash };
    } catch {
      return { isValid: false, needsRehash: false };
    }
  }

  // 2. Check if bcrypt hash ($2a$, $2b$, $2y$)
  if (storedHash.startsWith('$2')) {
    try {
      const isValid = await bcrypt.compare(plainText, storedHash);
      // If valid, flag for immediate re-hashing into Argon2id on next save
      return { isValid, needsRehash: isValid };
    } catch {
      return { isValid: false, needsRehash: false };
    }
  }

  // 3. Plaintext comparison is strictly forbidden in production environments.
  if (process.env.NODE_ENV === 'production' || process.env.ALLOW_PLAINTEXT_TEST_SEED === 'false') {
    return { isValid: false, needsRehash: false };
  }

  const a = Buffer.from(plainText, 'utf8');
  const b = Buffer.from(storedHash, 'utf8');
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
    return { isValid: true, needsRehash: true };
  }

  return { isValid: false, needsRehash: false };
}
