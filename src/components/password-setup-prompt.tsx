"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Send, X } from "lucide-react";

interface PasswordSetupPromptProps {
  email: string;
}

const DISMISS_SESSION_KEY = "benchroom:dismiss-password-prompt";
const DISMISS_EVENT = "benchroom:password-prompt-dismissed";

function subscribeDismiss(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(DISMISS_EVENT, callback);
  return () => window.removeEventListener(DISMISS_EVENT, callback);
}

function getDismissSnapshot(): boolean {
  try {
    return window.sessionStorage.getItem(DISMISS_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function PasswordSetupPrompt({ email }: PasswordSetupPromptProps) {
  const router = useRouter();
  const dismissed = useSyncExternalStore(
    subscribeDismiss,
    getDismissSnapshot,
    () => false
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [otp, setOtp] = useState("");
  const [otpSending, setOtpSending] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpStatus, setOtpStatus] = useState<string | null>(null);
  const otpInputRef = useRef<HTMLInputElement>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setOtpCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpCooldown]);

  if (dismissed || completed) {
    return null;
  }

  function handleDismiss() {
    try {
      window.sessionStorage.setItem(DISMISS_SESSION_KEY, "1");
      window.dispatchEvent(new Event(DISMISS_EVENT));
    } catch {
      // ignore storage errors
    }
  }

  async function handleSendOtp() {
    if (otpSending || otpCooldown > 0) return;
    setError(null);
    setOtpStatus(null);
    setOtpSending(true);
    try {
      const res = await fetch("/api/profile/password/otp", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not send verification code.");
        return;
      }

      setOtpCooldown(Number(data.cooldownSeconds || 45));
      const previewHint = data.devPreviewOtp
        ? ` Dev preview code: ${data.devPreviewOtp}`
        : "";
      setOtpStatus(
        `6-digit OTP sent to ${data.maskedEmail || email}. Valid for ${data.expiresInMinutes || 10} minutes.${previewHint}`
      );
      window.requestAnimationFrame(() => otpInputRef.current?.focus());
    } catch {
      setError("Network error while sending OTP.");
    } finally {
      setOtpSending(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setError(null);

    if (!otpStatus) {
      if (newPassword !== confirmPassword) {
        setError("Password confirmation does not match.");
        return;
      }
      await handleSendOtp();
      return;
    }

    if (otp.trim().length !== 6) {
      setError("Enter the 6-digit OTP code sent to your email.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Password confirmation does not match.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          otp: otp.trim(),
          newPassword,
          confirmPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not set login password.");
        setSaving(false);
        return;
      }

      setCompleted(true);
      setModalOpen(false);
      router.refresh();
    } catch {
      setError("Network error while saving password. Please try again.");
      setSaving(false);
    }
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-ink shadow-sm">
        <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <KeyRound className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-ink">
              Set a login password for devices without email access
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              Verify <span className="font-mono text-ink">{email}</span> with OTP and
              set a password so you can always open notes even without Gmail signed in.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setModalOpen(true);
            }}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 text-xs font-semibold text-accent-ink shadow-sm transition hover:brightness-110"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Set Password
          </button>
          <Link
            href="/settings/profile#account-password"
            className="inline-flex min-h-[34px] items-center rounded-full border border-line bg-bg-elev px-3 py-1.5 text-[11px] font-medium text-ink-muted transition hover:text-ink"
          >
            Settings
          </Link>
          <button
            type="button"
            aria-label="Remind me later"
            onClick={handleDismiss}
            className="rounded-lg p-1.5 text-ink-muted transition hover:bg-bg-elev hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-set-password-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-line bg-bg-elev p-5 shadow-2xl">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h2
                  id="quick-set-password-title"
                  className="text-base font-semibold text-ink"
                >
                  Set Login Password (OTP Verified)
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Login email: <span className="font-mono text-ink">{email}</span>
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-ink-muted transition hover:bg-bg-subtle hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="quick-new-password"
                  className="mb-1 block text-xs font-medium text-ink"
                >
                  New Password
                </label>
                <div className="relative">
                  <input
                    id="quick-new-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="h-10 w-full rounded-xl border border-line bg-bg pl-3 pr-10 text-sm text-ink outline-none transition focus:border-accent"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-muted hover:text-ink"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="quick-confirm-password"
                  className="mb-1 block text-xs font-medium text-ink"
                >
                  Confirm Password
                </label>
                <input
                  id="quick-confirm-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="h-10 w-full rounded-xl border border-line bg-bg px-3 text-sm text-ink outline-none transition focus:border-accent"
                />
              </div>

              <div className="space-y-2 rounded-xl border border-line bg-bg-subtle/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink">
                    Verify email with OTP
                  </span>
                  <button
                    type="button"
                    disabled={otpSending || otpCooldown > 0}
                    onClick={() => void handleSendOtp()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-accent/15 px-3 py-1 text-xs font-semibold text-ink transition hover:bg-accent/25 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {otpSending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5 text-accent" />
                    )}
                    {otpCooldown > 0
                      ? `Resend (${otpCooldown}s)`
                      : otpStatus
                        ? "Resend OTP"
                        : "Send OTP"}
                  </button>
                </div>
                {otpStatus && (
                  <p className="text-[11px] text-emerald-300">{otpStatus}</p>
                )}
              </div>

              {otpStatus && (
                <div>
                  <label
                    htmlFor="quick-otp-code"
                    className="mb-1 block text-xs font-medium text-ink"
                  >
                    6-Digit Email OTP
                  </label>
                  <input
                    ref={otpInputRef}
                    id="quick-otp-code"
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

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[38px] rounded-full border border-line px-4 py-1.5 text-xs font-medium text-ink-muted transition hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || (!otpStatus && (otpSending || otpCooldown > 0))}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-accent px-5 py-1.5 text-xs font-semibold text-accent-ink shadow-sm transition hover:brightness-110 disabled:opacity-60"
                >
                  {saving || (!otpStatus && otpSending) ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : !otpStatus ? (
                    <Send className="h-3.5 w-3.5" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  {!otpStatus
                    ? otpSending
                      ? "Sending OTP..."
                      : "Send OTP"
                    : saving
                      ? "Verifying..."
                      : "Verify OTP & Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
