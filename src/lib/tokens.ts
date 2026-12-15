import crypto from "node:crypto";

/**
 * Generates an unguessable URL-safe random token (default 16 bytes -> 22 chars).
 */
export function generateRandomToken(byteLength = 16): string {
  return crypto.randomBytes(byteLength).toString("base64url");
}

/**
 * Hashes a user account password using Node's native scrypt with a random 16-byte salt.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

/**
 * Timing-safe verification of a plaintext password against a stored salt:hash value.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(":");
  if (!salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, "hex");
  if (expected.length === 0) return false;
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

/**
 * Hashes a share-link password using Node's native scrypt with random salt.
 */
export function hashSharePassword(password: string): string {
  return hashPassword(password);
}

/**
 * Timing-safe verification of a share-link password against its stored salt:hash.
 */
export function verifySharePassword(password: string, storedHash: string): boolean {
  return verifyPassword(password, storedHash);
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

/**
 * Generates a cryptographically random numeric OTP (default 6 digits).
 */
export function generateNumericOtp(digits = 6): string {
  const min = 10 ** (digits - 1);
  const max = 10 ** digits;
  return crypto.randomInt(min, max).toString();
}

/**
 * Hashes a one-time verification code with a per-code salt and server secret.
 */
export function hashOtpCode(code: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const secret =
    process.env.AUTH_SECRET || "student-hub-local-otp-dev-secret";
  const mac = crypto
    .createHmac("sha256", `${secret}:${salt}`)
    .update(code.trim())
    .digest("hex");
  return `${salt}:${mac}`;
}

/**
 * Timing-safe verification of a submitted OTP code against a stored salt:hmac hash.
 */
export function verifyOtpCode(code: string, storedHash: string): boolean {
  const normalized = code.trim();
  const [salt, expectedHex] = storedHash.split(":");
  if (!normalized || !salt || !expectedHex) return false;
  const secret =
    process.env.AUTH_SECRET || "student-hub-local-otp-dev-secret";
  const expected = Buffer.from(expectedHex, "hex");
  if (expected.length === 0) return false;
  const actual = crypto
    .createHmac("sha256", `${secret}:${salt}`)
    .update(normalized)
    .digest();
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}
