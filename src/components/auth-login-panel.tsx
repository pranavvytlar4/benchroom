"use client";

import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Send,
  User,
  UserPlus,
  X,
} from "lucide-react";
import {
  signInWithGoogleAction,
  signInWithPasswordAction,
} from "@/app/actions/auth";
import {
  AuthRobotMascot,
  type RobotMascotMood,
} from "@/components/ui/auth-robot-mascot";

interface AuthLoginPanelProps {
  googleReady: boolean;
  passwordReady: boolean;
  googleRedirectTo?: string;
  passwordRedirectTo?: string;
  initialMode?: "signin" | "register" | "forgot";
  onClose?: () => void;
}

function GoogleColorIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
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
  onClose,
}: AuthLoginPanelProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const otpInputRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<"signin" | "register" | "forgot">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  const [focusedField, setFocusedField] = useState<
    "name" | "email" | "password" | "confirm" | "otp" | null
  >(null);
  const [hoverSubmit, setHoverSubmit] = useState(false);

  const [otpSending, setOtpSending] = useState(false);
  const [otpStatus, setOtpStatus] = useState<string | null>(null);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpPurposeSent, setOtpPurposeSent] = useState<
    "REGISTER" | "RESET_PASSWORD" | null
  >(null);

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
    setFocusedField(null);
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
        setNotice("Password updated. You can now log in with your new password.");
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

  const isPasswordFieldActive =
    focusedField === "password" || focusedField === "confirm";
  const isRevealed =
    (focusedField === "password" && showPassword) ||
    (focusedField === "confirm" && showConfirmPassword);

  const mascotMood: RobotMascotMood = error
    ? "error"
    : pending || otpSending
      ? "loading"
      : notice
        ? "success"
        : isPasswordFieldActive
          ? isRevealed
            ? "peeking"
            : "typing-password"
          : hoverSubmit
            ? "hover-submit"
            : focusedField
              ? "typing-text"
              : "idle";

  const pillInputClass =
    "h-11 w-full rounded-full border border-transparent bg-[#e9e9ec] px-4 text-sm text-[#111827] placeholder:text-[#8e8e93] outline-none transition focus:border-[#18181b]/25 focus:bg-[#f4f4f6]";

  return (
    <div
      ref={cardRef}
      className="relative mx-auto grid w-full max-w-[900px] select-text grid-cols-1 overflow-hidden rounded-[24px] border border-black/10 bg-[#ffffff] text-[#111827] shadow-[0_28px_90px_-24px_rgba(0,0,0,0.48)] md:grid-cols-2 dark:border-white/15"
    >
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute right-3.5 top-3.5 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/5 text-[#52525b] transition hover:bg-black/10 hover:text-[#0a0a0a]"
        >
          <X className="h-4 w-4" />
        </button>
      )}
      {/* Left Column: Dark Showcase with Interactive Pointer-Tracking Robot Mascot */}
      <AuthRobotMascot containerRef={cardRef} mood={mascotMood} />

      {/* Right Column: Clean Minimalist Sign In / Sign Up Card */}
      <div className="flex flex-col justify-center bg-[#ffffff] px-7 py-8 text-left sm:px-10 sm:py-10">
        <div className="mx-auto w-full max-w-[340px]">
          <div className="mx-auto mb-3.5 flex h-11 w-11 items-center justify-center rounded-full bg-[#f3f3f6] text-[#9ca3af]">
            {mode === "signin" ? (
              <User className="h-5 w-5" />
            ) : mode === "register" ? (
              <UserPlus className="h-5 w-5" />
            ) : (
              <KeyRound className="h-5 w-5" />
            )}
          </div>

          <h2 className="text-center text-[26px] font-bold tracking-tight text-[#0a0a0a] sm:text-[28px]">
            {mode === "signin"
              ? "Welcome back!"
              : mode === "register"
                ? "Create account"
                : "Reset password"}
          </h2>
          <p className="mt-1 text-center text-xs text-[#71717a]">
            {mode === "signin"
              ? "Enter your login details"
              : mode === "register"
                ? "Verify your email with OTP to set your password"
                : "Enter your email to get a 6-digit verification OTP"}
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              {error}
            </div>
          )}

          {notice && (
            <div className="mt-4 flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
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
            className="mt-6 space-y-3.5"
          >
            {mode === "register" && (
              <div>
                <label
                  htmlFor="auth-full-name"
                  className="mb-1.5 block text-xs font-medium text-[#52525b]"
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
                  onFocus={() => setFocusedField("name")}
                  onBlur={() => setFocusedField(null)}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  className={pillInputClass}
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-xs font-medium text-[#52525b]"
              >
                Email
              </label>
              <div className="relative flex items-center">
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete={rememberMe ? "email" : "off"}
                  value={email}
                  onFocus={() => setFocusedField("email")}
                  onBlur={() => setFocusedField(null)}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (otpPurposeSent) {
                      setOtpPurposeSent(null);
                      setOtpStatus(null);
                      setOtp("");
                    }
                  }}
                  placeholder="student@college.edu"
                  className={`${pillInputClass} ${activeOtpPurpose ? "pr-28" : ""}`}
                />
                {activeOtpPurpose && (
                  <button
                    type="button"
                    disabled={!passwordReady || otpSending || otpCooldown > 0}
                    onClick={() => void handleRequestOtp(activeOtpPurpose)}
                    className="absolute right-1.5 inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-[#0a0a0a] px-3 text-[11px] font-semibold text-white transition hover:bg-[#27272a] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {otpSending ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Send className="h-3 w-3" />
                    )}
                    {otpCooldown > 0
                      ? `${otpCooldown}s`
                      : otpPurposeSent === activeOtpPurpose
                        ? "Resend"
                        : "Send OTP"}
                  </button>
                )}
              </div>
            </div>

            {(mode !== "forgot" || otpPurposeSent === "RESET_PASSWORD") && (
              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1.5 block text-xs font-medium text-[#52525b]"
                >
                  {mode === "forgot" ? "New Password" : "Password"}
                </label>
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
                    onFocus={() => setFocusedField("password")}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === "signin"
                        ? "Enter your password"
                        : "At least 8 characters"
                    }
                    className={`${pillInputClass} pr-11`}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#71717a] transition hover:text-[#111827]"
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
                  className="mb-1.5 block text-xs font-medium text-[#52525b]"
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
                    onFocus={() => setFocusedField("confirm")}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className={`${pillInputClass} pr-11`}
                  />
                  <button
                    type="button"
                    aria-label={
                      showConfirmPassword
                        ? "Hide confirm password"
                        : "Show confirm password"
                    }
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#71717a] transition hover:text-[#111827]"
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

            {activeOtpPurpose && otpStatus && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-[11px] leading-relaxed text-emerald-700">
                {otpStatus}
              </div>
            )}

            {activeOtpPurpose && otpPurposeSent === activeOtpPurpose && (
              <div>
                <label
                  htmlFor="auth-otp-code"
                  className="mb-1.5 block text-xs font-medium text-[#52525b]"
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
                  onFocus={() => setFocusedField("otp")}
                  onBlur={() => setFocusedField(null)}
                  onChange={(e) =>
                    setOtp(e.target.value.replace(/\D+/g, "").slice(0, 6))
                  }
                  placeholder="123456"
                  className={`${pillInputClass} font-mono tracking-[0.28em]`}
                />
              </div>
            )}

            {mode === "signin" && (
              <div className="flex items-center justify-between pt-0.5 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-2 text-[#52525b] select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-[#d4d4d8] accent-[#0a0a0a]"
                  />
                  <span>Remember me</span>
                </label>
                <button
                  type="button"
                  onClick={() => switchMode("forgot")}
                  className="font-medium text-[#3f3f46] transition hover:text-[#0a0a0a] hover:underline"
                >
                  Forgot password?
                </button>
              </div>
            )}

            <div className="pt-1">
              <button
                type="submit"
                onMouseEnter={() => setHoverSubmit(true)}
                onMouseLeave={() => setHoverSubmit(false)}
                disabled={
                  !passwordReady ||
                  pending ||
                  (activeOtpPurpose !== null &&
                    otpPurposeSent !== activeOtpPurpose &&
                    (otpSending || otpCooldown > 0))
                }
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#0a0a0a] px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#27272a] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {(pending ||
                  (activeOtpPurpose !== null &&
                    otpPurposeSent !== activeOtpPurpose &&
                    otpSending)) && <Loader2 className="h-4 w-4 animate-spin" />}
                {activeOtpPurpose !== null && otpPurposeSent !== activeOtpPurpose
                  ? otpSending
                    ? "Sending OTP..."
                    : "Send Verification OTP"
                  : pending
                    ? mode === "signin"
                      ? "Logging in..."
                      : mode === "register"
                        ? "Creating account..."
                        : "Updating password..."
                    : mode === "signin"
                      ? "Log in"
                      : mode === "register"
                        ? "Sign Up"
                        : "Reset Password"}
              </button>
            </div>
          </form>

          <div className="my-4 flex items-center gap-3 text-[11px] font-medium text-[#a1a1aa]">
            <span className="h-px flex-1 bg-[#e4e4e7]" />
            <span>Or</span>
            <span className="h-px flex-1 bg-[#e4e4e7]" />
          </div>

          <form action={signInWithGoogleAction.bind(null, googleRedirectTo)}>
            <button
              type="submit"
              disabled={!googleReady || pending}
              onMouseEnter={() => setHoverSubmit(true)}
              onMouseLeave={() => setHoverSubmit(false)}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-[#e4e4e7] bg-[#ffffff] px-4 text-xs font-semibold text-[#18181b] transition hover:bg-[#fafafa] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <GoogleColorIcon />
              <span>Google</span>
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-[#71717a]">
            {mode === "signin" ? (
              <>
                Don&apos;t have an account?{" "}
                <button
                  type="button"
                  onClick={() => switchMode("register")}
                  className="font-semibold text-[#0a0a0a] transition hover:underline"
                >
                  Sign Up
                </button>
              </>
            ) : (
              <>
                {mode === "register"
                  ? "Already have an account? "
                  : "Remembered your password? "}
                <button
                  type="button"
                  onClick={() => switchMode("signin")}
                  className="font-semibold text-[#0a0a0a] transition hover:underline"
                >
                  Log in
                </button>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
