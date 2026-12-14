/**
 * Runtime environment status helpers so the app gives clear diagnostics
 * when optional or local .env variables have not been configured yet.
 */
export function getEnvStatus() {
  const hasDatabase = Boolean(process.env.DATABASE_URL?.trim());
  const hasAuthSecret = Boolean(process.env.AUTH_SECRET?.trim());
  const hasGoogleOAuth = Boolean(
    process.env.AUTH_GOOGLE_ID?.trim() && process.env.AUTH_GOOGLE_SECRET?.trim()
  );
  const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
  const hasSmtp = Boolean(
    process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()
  );
  const isDev = process.env.NODE_ENV !== "production";

  return {
    hasDatabase,
    hasAuthSecret,
    hasGoogleOAuth,
    hasEmailProvider: hasResend || hasSmtp,
    emailProvider: hasResend ? "resend" : hasSmtp ? "smtp" : "preview",
    isGoogleAuthReady: hasDatabase && (hasAuthSecret || isDev) && hasGoogleOAuth,
    isPasswordAuthReady: hasDatabase && (hasAuthSecret || isDev),
    isAuthReady: hasDatabase && (hasAuthSecret || isDev),
    isFullyConfigured: hasDatabase && hasAuthSecret && hasGoogleOAuth,
  };
}
