import crypto from "node:crypto";

/**
 * Generates an unguessable URL-safe random token (default 16 bytes -> 22 chars).
 */
export function generateRandomToken(byteLength = 16): string {
  return crypto.randomBytes(byteLength).toString("base64url");
}

/**
 * Hashes a share-link password using Node's native scrypt with random salt.
 */
export function hashSharePassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

/**
 * Timing-safe verification of a share-link password against its stored salt:hash.
 */
export function verifySharePassword(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(":");
  if (!salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

/**
 * Computes an HMAC-SHA256 signature for local signed storage URLs.
 */
export function signLocalStoragePayload(payload: string): string {
  const secret =
    process.env.AUTH_SECRET || "student-hub-local-storage-dev-secret";
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

export function verifyLocalStoragePayload(
  payload: string,
  signature: string
): boolean {
  const expected = signLocalStoragePayload(payload);
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
