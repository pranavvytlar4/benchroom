"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogIn,
  Mail,
  Send,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import {
  signInWithGoogleAction,
  signInWithPasswordAction,
} from "@/app/actions/auth";
import { MagneticHover } from "@/components/ui/tactile-button";

interface AuthLoginPanelProps {
  googleReady: boolean;
  passwordReady: boolean;
  googleRedirectTo?: string;
  passwordRedirectTo?: string;
  initialMode?: "signin" | "register" | "forgot";
}

function GoogleIcon() {
  return (
    <svg className="relative h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
      />
    </svg>
  );
}

function isNextRedirectError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const digest = (err as { digest?: string }).digest;
  return (
    err.message === "NEXT_REDIRECT" ||
    (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT"))
  );
}

export function AuthLoginPanel({
  googleReady,
  passwordReady,
  googleRedirectTo = "/",
  passwordRedirectTo = "/dashboard",
  initialMode = "signin",
}: AuthLoginPanelProps) {
  const [mode, setMode] = useState<"signin" | "register" | "forgot">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [otpSending, setOtpSending] = useState(false);
  const [otpStatus, setOtpStatus] = useState<string | null>(null);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpPurposeSent, setOtpPurposeSent] = useState<
    "REGISTER" | "RESET_PASSWORD" | null
  >(null);
  const otpInputRef = useRef<HTMLInputElement>(null);

  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setOtpCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpCooldown]);

  function switchMode(nextMode: "signin" | "register" | "forgot") {
    setMode(nextMode);
    setError(null);
    setNotice(null);
    setOtp("");
    setOtpStatus(null);
    setOtpPurposeSent(null);
    setPassword("");
    setConfirmPassword("");
  }

  async function handleRequestOtp(purpose: "REGISTER" | "RESET_PASSWORD") {
    if (!passwordReady || otpSending || otpCooldown > 0) return;
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError("Enter your email address first to receive a verification code.");
      return;
    }

    setError(null);
    setNotice(null);
    setOtpStatus(null);
    setOtpSending(true);
    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail, purpose }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not send verification code.");
        return;
      }

      setOtpPurposeSent(purpose);
      setOtpCooldown(Number(data.cooldownSeconds || 45));
      const previewHint = data.devPreviewOtp
        ? ` Dev preview code: ${data.devPreviewOtp}`
        : "";
      setOtpStatus(
        `6-digit verification code sent to ${data.maskedEmail || cleanEmail}. Expires in ${data.expiresInMinutes || 10} minutes.${previewHint}`
      );
      window.requestAnimationFrame(() => otpInputRef.current?.focus());
    } catch {
      setError("Network error while sending verification code.");
    } finally {
      setOtpSending(false);
    }
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    if (!passwordReady || pending) return;
    setError(null);
    setNotice(null);
    setPending(true);

    try {
      const res = await signInWithPasswordAction({
        email,
        password,
        redirectTo: passwordRedirectTo,
      });
      if (res?.error) {
        setError(res.error);
        setPending(false);
      }
    } catch (err) {
      if (isNextRedirectError(err)) {
        throw err;
      }
      setError("Unable to sign in right now. Please try again.");
      setPending(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!passwordReady || pending) return;
    setError(null);
    setNotice(null);

    if (otpPurposeSent !== "REGISTER") {
      if (password !== confirmPassword) {
        setError("Password confirmation does not match.");
        return;
      }
      await handleRequestOtp("REGISTER");
      return;
    }

    if (otp.trim().length !== 6) {
      setError("Enter the 6-digit verification code sent to your email.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Password confirmation does not match.");
      return;
    }

    setPending(true);
    try {
      const registerRes = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          otp: otp.trim(),
          password,
          confirmPassword,
        }),
      });
      const data = await registerRes.json().catch(() => ({}));
      if (!registerRes.ok) {
        setError(data.error || "Unable to create account.");
        setPending(false);
        return;
      }

      const signInRes = await signInWithPasswordAction({
        email,
        password,
        redirectTo: passwordRedirectTo,
      });
      if (signInRes?.error) {
        setError(signInRes.error);
        setPending(false);
      }
    } catch (err) {
      if (isNextRedirectError(err)) {
        throw err;
      }
      setError("Network error while creating your account. Please try again.");
      setPending(false);
    }
  }

  async function handleForgotReset(e: React.FormEvent) {
    e.preventDefault();
    if (!passwordReady || pending) return;
    setError(null);
    setNotice(null);

    if (otpPurposeSent !== "RESET_PASSWORD") {
      await handleRequestOtp("RESET_PASSWORD");
      return;
    }

    if (otp.trim().length !== 6) {
      setError("Enter the 6-digit OTP code sent to your email.");
      return;
    }
    if (password !== confirmPassword) {
      setError("New password confirmation does not match.");
      return;
    }

    setPending(true);
    try {
      const resetRes = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          otp: otp.trim(),
          newPassword: password,
          confirmPassword,
        }),
      });
      const data = await resetRes.json().catch(() => ({}));
      if (!resetRes.ok) {
        setError(data.error || "Could not reset password.");
        setPending(false);
        return;
      }

      const signInRes = await signInWithPasswordAction({
        email,
        password,
        redirectTo: passwordRedirectTo,
      });
      if (signInRes?.error) {
        setNotice("Password updated. You can now sign in with your new password.");
        setPending(false);
      }
    } catch (err) {
      if (isNextRedirectError(err)) {
        throw err;
      }
      setError("Network error while resetting password. Please try again.");
      setPending(false);
    }
  }

  const activeOtpPurpose =
    mode === "forgot" ? "RESET_PASSWORD" : mode === "register" ? "REGISTER" : null;

  return (
    <div className="mx-auto w-full max-w-md space-y-4">
      <div className="flex justify-center">
        <MagneticHover sound="tap" strength={0.14}>
          <form action={signInWithGoogleAction.bind(null, googleRedirectTo)}>
            <button
              type="submit"
              disabled={!googleReady || pending}
              className="group relative inline-flex min-h-[50px] items-center justify-center gap-3 overflow-hidden rounded-full bg-accent px-7 py-3 text-sm font-semibold text-accent-ink shadow-[0_14px_34px_-10px_var(--glow)] transition duration-200 hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 group-hover:translate-x-full"
              />
              <GoogleIcon />
              <span className="relative">Continue with Google</span>
            </button>
          </form>
        </MagneticHover>
      </div>

      <div className="flex items-center gap-3 px-4 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
        <span className="h-px flex-1 bg-line" />
        <span>or email &amp; password</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      <div className="select-text rounded-2xl border border-line bg-bg-elev/90 p-5 text-left shadow-[0_18px_50px_-20px_rgba(0,0,0,0.5)] backdrop-blur-md">
        {mode !== "forgot" ? (
          <div
            role="tablist"
            aria-label="Email and password mode"
            className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-line bg-bg-subtle/80 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signin"}
              onClick={() => switchMode("signin")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                mode === "signin"
                  ? "bg-bg-elev text-ink shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              onClick={() => switchMode("register")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                mode === "register"
                  ? "bg-bg-elev text-ink shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Create Account
            </button>
          </div>
        ) : (
          <div className="mb-4 flex items-center justify-between gap-2 border-b border-line pb-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <ShieldCheck className="h-4 w-4 text-accent" />
              Reset Password with OTP
            </div>
            <button
              type="button"
              onClick={() => switchMode("signin")}
              className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted transition hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Sign In
            </button>
          </div>
        )}

        <p className="mb-3.5 flex items-start gap-2 rounded-xl border border-line/80 bg-bg-subtle/60 px-3 py-2 text-[11px] leading-relaxed text-ink-muted">
          <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
          <span>
            {mode === "signin"
              ? "No Gmail access on this computer or phone? Sign in directly with your email and the password you set."
              : mode === "register"
                ? "Verify your email with a 6-digit OTP to create your password. Have a class invite link? Open that link directly to join."
                : "Enter your account email to receive a 6-digit OTP code, verify it, and set a new login password."}
          </span>
        </p>

        {error && (
          <div
            role="alert"
            className="mb-3.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-300"
          >
            {error}
          </div>
        )}

        {notice && (
          <div className="mb-3.5 flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <form
          onSubmit={
            mode === "signin"
              ? handleSignIn
              : mode === "register"
                ? handleRegister
                : handleForgotReset
          }
          className="space-y-3"
        >
          {mode === "register" && (
            <div>
              <label
                htmlFor="auth-full-name"
                className="mb-1 block text-xs font-medium text-ink"
              >
                Full Name
              </label>
              <input
                id="auth-full-name"
                type="text"
                required
                minLength={2}
                maxLength={80}
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your full name"
                className="h-10 w-full rounded-xl border border-line bg-bg px-3 text-sm text-ink outline-none transition focus:border-accent"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1 block text-xs font-medium text-ink"
            >
              Email Address
            </label>
            <div className="flex gap-2">
              <div className="relative min-w-0 flex-1">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (otpPurposeSent) {
                      setOtpPurposeSent(null);
                      setOtpStatus(null);
                      setOtp("");
                    }
                  }}
                  placeholder="student@college.edu"
                  className="h-10 w-full rounded-xl border border-line bg-bg pl-9 pr-3 text-sm text-ink outline-none transition focus:border-accent"
                />
              </div>

              {activeOtpPurpose && (
                <button
                  type="button"
                  disabled={!passwordReady || otpSending || otpCooldown > 0}
                  onClick={() => void handleRequestOtp(activeOtpPurpose)}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-accent/40 bg-accent/15 px-3 text-xs font-semibold text-ink transition hover:bg-accent/25 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {otpSending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5 text-accent" />
                  )}
                  {otpCooldown > 0
                    ? `Resend (${otpCooldown}s)`
                    : otpPurposeSent === activeOtpPurpose
                      ? "Resend OTP"
                      : "Send OTP"}
                </button>
              )}
            </div>
          </div>

          {activeOtpPurpose && otpStatus && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-300">
              {otpStatus}
            </div>
          )}

          {activeOtpPurpose && otpPurposeSent === activeOtpPurpose && (
            <div>
              <label
                htmlFor="auth-otp-code"
                className="mb-1 block text-xs font-medium text-ink"
              >
                6-Digit Verification Code (OTP)
              </label>
              <input
                ref={otpInputRef}
                id="auth-otp-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                pattern="\d{6}"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D+/g, "").slice(0, 6))}
                placeholder="123456"
                className="h-10 w-full rounded-xl border border-line bg-bg px-3 font-mono text-sm tracking-[0.28em] text-ink outline-none transition focus:border-accent"
              />
            </div>
          )}

          {(mode !== "forgot" || otpPurposeSent === "RESET_PASSWORD") && (
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-ink"
                >
                  {mode === "forgot" ? "New Password" : "Password"}
                </label>
                {mode === "signin" && (
                  <button
                    type="button"
                    onClick={() => switchMode("forgot")}
                    className="text-[11px] font-medium text-accent transition hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete={
                    mode === "signin" ? "current-password" : "new-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    mode === "signin"
                      ? "Enter your password"
                      : "At least 8 characters"
                  }
                  className="h-10 w-full rounded-xl border border-line bg-bg pl-3 pr-10 text-sm text-ink outline-none transition focus:border-accent"
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-muted transition hover:text-ink"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          )}

          {(mode === "register" ||
            (mode === "forgot" && otpPurposeSent === "RESET_PASSWORD")) && (
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="mb-1 block text-xs font-medium text-ink"
              >
                Confirm Password
              </label>
              <div className="relative">
                <input
                  id="auth-confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="h-10 w-full rounded-xl border border-line bg-bg pl-3 pr-10 text-sm text-ink outline-none transition focus:border-accent"
                />
                <button
                  type="button"
                  aria-label={
                    showConfirmPassword
                      ? "Hide confirm password"
                      : "Show confirm password"
                  }
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-muted transition hover:text-ink"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={
              !passwordReady ||
              pending ||
              (activeOtpPurpose !== null &&
                otpPurposeSent !== activeOtpPurpose &&
                (otpSending || otpCooldown > 0))
            }
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-xs font-semibold text-accent-ink shadow-[0_10px_28px_-10px_var(--glow)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending || (activeOtpPurpose !== null && otpPurposeSent !== activeOtpPurpose && otpSending) ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : activeOtpPurpose !== null && otpPurposeSent !== activeOtpPurpose ? (
              <Send className="h-4 w-4" />
            ) : mode === "signin" ? (
              <LogIn className="h-4 w-4" />
            ) : mode === "register" ? (
              <UserPlus className="h-4 w-4" />
            ) : (
              <KeyRound className="h-4 w-4" />
            )}
            {activeOtpPurpose !== null && otpPurposeSent !== activeOtpPurpose
              ? otpSending
                ? "Sending OTP..."
                : "Send Verification OTP"
              : pending
                ? mode === "signin"
                  ? "Signing in..."
                  : mode === "register"
                    ? "Verifying & creating account..."
                    : "Verifying & resetting password..."
                : mode === "signin"
                  ? "Sign In with Email & Password"
                  : mode === "register"
                    ? "Verify OTP & Create Account"
                    : "Verify OTP & Reset Password"}
          </button>
        </form>
      </div>
    </div>
  );
}
