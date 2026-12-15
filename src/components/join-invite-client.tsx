"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Loader2,
  Send,
} from "lucide-react";
import {
  signInWithGoogleAction,
  signInWithPasswordAction,
} from "@/app/actions/auth";
import { OrgBanner } from "@/components/ui/org-banner";
import { OrgLogo } from "@/components/ui/org-logo";
import { SpotlightCard } from "@/components/ui/spotlight-card";

interface JoinInviteClientProps {
  token: string;
  callbackPath?: string;
  organizationName: string;
  organizationLogoUrl?: string | null;
  organizationBannerUrl?: string | null;
  roleName: string;
  scopeType: string;
  authenticated?: boolean;
  needsUsername: boolean;
  hasPassword?: boolean;
  initialName: string;
  userEmail: string;
  invitedEmailHint?: string | null;
  staleSession?: boolean;
  googleReady?: boolean;
  allowedEmailDomains?: string[];
}

function isNextRedirectError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const digest = (err as { digest?: string }).digest;
  return (
    err.message === "NEXT_REDIRECT" ||
    (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT"))
  );
}

export function JoinInviteClient({
  token,
  callbackPath = `/join/${token}`,
  organizationName,
  organizationLogoUrl = null,
  organizationBannerUrl = null,
  roleName,
  scopeType,
  authenticated = true,
  needsUsername,
  hasPassword = false,
  initialName,
  userEmail,
  invitedEmailHint = null,
  staleSession = false,
  googleReady = true,
  allowedEmailDomains = [],
}: JoinInviteClientProps) {
  const router = useRouter();
  const [accountMode, setAccountMode] = useState<"new" | "existing">("new");
  const [email, setEmail] = useState(invitedEmailHint ?? userEmail ?? "");
  const [name, setName] = useState(initialName);
  const [username, setUsername] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSending, setOtpSending] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpStatus, setOtpStatus] = useState<string | null>(null);
  const otpInputRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setOtpCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpCooldown]);

  const isStudent =
    roleName.toLowerCase().includes("student") || roleName === "CR";
  const isFaculty = roleName.toLowerCase().includes("faculty");

  async function handleRequestOtp() {
    if (otpSending || otpCooldown > 0) return;
    const targetEmail = (invitedEmailHint || email || userEmail).trim().toLowerCase();
    if (!targetEmail) {
      setError("Enter your email address first to send a verification OTP.");
      return;
    }

    setError(null);
    setOtpStatus(null);
    setOtpSending(true);
    try {
      const res = await fetch(`/api/join/${token}/otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Could not send verification OTP.");
        return;
      }

      setOtpCooldown(Number(json.cooldownSeconds || 45));
      const previewHint = json.devPreviewOtp
        ? ` Dev preview code: ${json.devPreviewOtp}`
        : "";
      setOtpStatus(
        `6-digit OTP sent to ${json.maskedEmail || targetEmail}. Valid for ${json.expiresInMinutes || 10} minutes.${previewHint}`
      );
      window.requestAnimationFrame(() => otpInputRef.current?.focus());
    } catch {
      setError("Network error while sending verification OTP.");
    } finally {
      setOtpSending(false);
    }
  }

  async function handleAccept(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (!authenticated) {
      if (!password) {
        setError("Enter a password to continue.");
        return;
      }
      if (accountMode === "new") {
        if (!otpStatus) {
          if (password !== confirmPassword) {
            setError("Password confirmation does not match.");
            return;
          }
          await handleRequestOtp();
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
      }
    } else if (!hasPassword && password) {
      if (!otpStatus) {
        if (password !== confirmPassword) {
          setError("Backup password confirmation does not match.");
          return;
        }
        await handleRequestOtp();
        return;
      }
      if (otp.trim().length !== 6) {
        setError("Enter the 6-digit email OTP code to set your backup password.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Backup password confirmation does not match.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const targetEmail = (invitedEmailHint || email).trim().toLowerCase();
      const payload: Record<string, string> = {
        rollNumber: isStudent ? rollNumber : "",
        employeeId: isFaculty ? employeeId : "",
      };

      if (!authenticated) {
        payload.email = targetEmail;
        payload.password = password;
        if (accountMode === "new") {
          payload.otp = otp.trim();
          payload.confirmPassword = confirmPassword;
          payload.name = name;
        }
        if (username.trim()) {
          payload.username = username.trim();
        }
      } else {
        if (needsUsername) {
          payload.name = name;
          payload.username = username.trim();
        }
        if (!hasPassword && password) {
          payload.otp = otp.trim();
          payload.password = password;
          payload.confirmPassword = confirmPassword;
        }
      }

      const res = await fetch(`/api/join/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      let json: {
        error?: string;
        redirectTo?: string;
        requiresSignIn?: boolean;
        email?: string;
      } = {};
      try {
        json = (await res.json()) as typeof json;
      } catch {
        json = {};
      }

      if (!res.ok) {
        setError(json.error || "Unable to accept invitation.");
        if (res.status === 401 && authenticated) {
          router.refresh();
        }
        setSubmitting(false);
        return;
      }

      if (json.requiresSignIn) {
        const signInEmail = json.email || targetEmail;
        const signInResult = await signInWithPasswordAction({
          email: signInEmail,
          password,
          redirectTo: json.redirectTo || "/dashboard",
        });
        if (signInResult?.error) {
          setError(
            `${signInResult.error} Your invite was accepted — sign in on the home page with ${signInEmail}.`
          );
          setSubmitting(false);
        }
        return;
      }

      router.push(json.redirectTo || "/dashboard");
      router.refresh();
    } catch (err) {
      if (isNextRedirectError(err)) {
        throw err;
      }
      setError("Network error while accepting invitation. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <SpotlightCard beam className="overflow-hidden">
      {organizationBannerUrl && (
        <OrgBanner
          bannerUrl={organizationBannerUrl}
          organizationName={organizationName}
          className="h-40 sm:h-48"
        />
      )}

      <div className="space-y-4 p-6">
        <div
          className={`flex gap-3.5 ${organizationBannerUrl ? "items-start" : "items-center"}`}
        >
          {organizationLogoUrl ? (
            <OrgLogo
              name={organizationName}
              logoUrl={organizationLogoUrl}
              size={organizationBannerUrl ? "lg" : "md"}
              className={
                organizationBannerUrl
                  ? "relative z-20 -mt-14 border-4 border-bg-elev bg-bg-elev shadow-lg sm:-mt-16"
                  : ""
              }
            />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
          )}
          <div>
            <h1 className="text-lg font-bold text-ink">Join {organizationName}</h1>
            <p className="text-xs text-ink-muted">
              Role: <span className="font-semibold text-ink">{roleName}</span> (
              {scopeType} scope)
              {authenticated ? ` · Signed in as ${userEmail}` : ""}
            </p>
            {allowedEmailDomains.length > 0 && (
              <p className="mt-1 font-mono text-[11px] text-accent">
                Allowed domains: {allowedEmailDomains.map((d) => `@${d}`).join(", ")}
              </p>
            )}
          </div>
        </div>

        {!authenticated && (
          <>
            {staleSession && (
              <p className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-300">
                Your previous session expired. Continue with Google or join with
                your email and a password below.
              </p>
            )}

            {googleReady && (
              <form action={signInWithGoogleAction.bind(null, callbackPath)}>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full border border-line bg-bg-subtle px-5 py-2 text-xs font-semibold text-ink transition hover:border-line-strong hover:bg-bg disabled:opacity-50"
                >
                  Continue with Google
                </button>
              </form>
            )}

            <div className="flex items-center gap-3 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              <span className="h-px flex-1 bg-line" />
              <span>or join with email &amp; password</span>
              <span className="h-px flex-1 bg-line" />
            </div>

            <div
              role="tablist"
              aria-label="Password onboarding mode"
              className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-bg-subtle/70 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={accountMode === "new"}
                onClick={() => {
                  setAccountMode("new");
                  setError(null);
                  setOtpStatus(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  accountMode === "new"
                    ? "bg-bg-elev text-ink shadow-sm"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Create Password
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={accountMode === "existing"}
                onClick={() => {
                  setAccountMode("existing");
                  setError(null);
                  setOtpStatus(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  accountMode === "existing"
                    ? "bg-bg-elev text-ink shadow-sm"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Use Existing Password
              </button>
            </div>
          </>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300"
          >
            {error}
          </p>
        )}

        <form onSubmit={handleAccept} className="space-y-4">
          {!authenticated && (
            <div>
              <label className="block text-xs font-medium text-ink">
                {invitedEmailHint ? "Invited Email Address" : "Email Address *"}
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  type="email"
                  required
                  readOnly={Boolean(invitedEmailHint)}
                  value={invitedEmailHint ?? email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setOtpStatus(null);
                    setOtp("");
                  }}
                  placeholder="student@college.edu"
                  className={`min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 py-2 text-sm text-ink outline-none focus:border-accent ${
                    invitedEmailHint ? "cursor-not-allowed opacity-80" : ""
                  }`}
                />
                {accountMode === "new" && (
                  <button
                    type="button"
                    disabled={otpSending || otpCooldown > 0}
                    onClick={() => void handleRequestOtp()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/15 px-3 py-2 text-xs font-semibold text-ink transition hover:bg-accent/25 disabled:cursor-not-allowed disabled:opacity-50"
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
                )}
              </div>
              {accountMode === "new" && otpStatus && (
                <p className="mt-1.5 text-[11px] text-emerald-300">{otpStatus}</p>
              )}
            </div>
          )}

          {((authenticated && needsUsername) ||
            (!authenticated && accountMode === "new")) && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-ink">
                  Full Name *
                </label>
                <input
                  required
                  minLength={2}
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  className="mt-1 w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink">
                  Username * (3–20 chars)
                </label>
                <input
                  required
                  pattern="[a-zA-Z0-9_]{3,20}"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="student_handle"
                  className="mt-1 w-full rounded-lg border border-line bg-bg px-3 py-2 font-mono text-sm text-ink outline-none focus:border-accent"
                />
              </div>
            </div>
          )}

          {!authenticated && accountMode === "existing" && (
            <div>
              <label className="block text-xs font-medium text-ink">
                Username (required only if not set yet)
              </label>
              <input
                pattern="[a-zA-Z0-9_]{3,20}"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="student_handle (leave blank if already set)"
                className="mt-1 w-full rounded-lg border border-line bg-bg px-3 py-2 font-mono text-sm text-ink outline-none focus:border-accent"
              />
            </div>
          )}

          {isStudent && (
            <div>
              <label className="block text-xs font-medium text-ink">
                Roll Number * (unique inside college, stored uppercase)
              </label>
              <input
                required
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value.toUpperCase())}
                placeholder="25R21A6601"
                className="mt-1 w-full rounded-lg border border-line bg-bg px-3 py-2 font-mono text-sm uppercase text-ink outline-none focus:border-accent"
              />
            </div>
          )}

          {isFaculty && (
            <div>
              <label className="block text-xs font-medium text-ink">
                Employee ID (Optional)
              </label>
              <input
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                placeholder="FAC-1042"
                className="mt-1 w-full rounded-lg border border-line bg-bg px-3 py-2 font-mono text-sm text-ink outline-none focus:border-accent"
              />
            </div>
          )}

          {!authenticated ? (
            <div className="space-y-3 rounded-xl border border-line bg-bg-subtle/40 p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <KeyRound className="h-3.5 w-3.5 text-accent" />
                  {accountMode === "new"
                    ? "Verify OTP & Create Password *"
                    : "Your Existing Login Password *"}
                </span>
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] text-ink-muted hover:text-ink"
                >
                  {showPassword ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>

              {accountMode === "new" && otpStatus && (
                <input
                  ref={otpInputRef}
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  pattern="\d{6}"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D+/g, "").slice(0, 6))}
                  placeholder="6-digit OTP code from email"
                  className="w-full rounded-lg border border-line bg-bg px-3 py-2 font-mono text-sm tracking-[0.22em] text-ink outline-none focus:border-accent"
                />
              )}

              <div
                className={`grid gap-3 ${accountMode === "new" ? "sm:grid-cols-2" : ""}`}
              >
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete={
                    accountMode === "new" ? "new-password" : "current-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    accountMode === "new"
                      ? "At least 8 characters"
                      : "Enter existing password"
                  }
                  className="w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                />
                {accountMode === "new" && (
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm password"
                    className="w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                  />
                )}
              </div>
            </div>
          ) : (
            !hasPassword && (
              <div className="space-y-2.5 rounded-xl border border-dashed border-line-strong bg-bg-subtle/30 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                      <KeyRound className="h-3.5 w-3.5 text-accent" />
                      Set Backup Login Password (Optional)
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      Verify email with OTP if you want to set a password now (or set
                      later from Profile Settings).
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={otpSending || otpCooldown > 0}
                      onClick={() => void handleRequestOtp()}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent/15 px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-accent/25 disabled:opacity-50"
                    >
                      {otpSending ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Send className="h-3 w-3 text-accent" />
                      )}
                      {otpCooldown > 0 ? `${otpCooldown}s` : "Send OTP"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="inline-flex shrink-0 items-center gap-1 text-[11px] text-ink-muted hover:text-ink"
                    >
                      {showPassword ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {otpStatus && (
                  <p className="text-[11px] text-emerald-300">{otpStatus}</p>
                )}

                <div
                  className={`grid gap-3 ${otpStatus ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}
                >
                  {otpStatus && (
                    <input
                      ref={otpInputRef}
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required={Boolean(password)}
                      pattern="\d{6}"
                      maxLength={6}
                      value={otp}
                      onChange={(e) =>
                        setOtp(e.target.value.replace(/\D+/g, "").slice(0, 6))
                      }
                      placeholder="6-digit OTP"
                      className="w-full rounded-lg border border-line bg-bg px-3 py-2 font-mono text-sm tracking-[0.2em] text-ink outline-none focus:border-accent"
                    />
                  )}
                  <input
                    type={showPassword ? "text" : "password"}
                    minLength={password ? 8 : undefined}
                    maxLength={128}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="New password"
                    className="w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                  />
                  <input
                    type={showPassword ? "text" : "password"}
                    minLength={password ? 8 : undefined}
                    maxLength={128}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm password"
                    className="w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                  />
                </div>
              </div>
            )
          )}

          <button
            type="submit"
            disabled={submitting || (!authenticated && accountMode === "new" && !otpStatus && otpSending)}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-accent py-2.5 text-sm font-semibold text-accent-ink shadow-[0_8px_24px_-8px_var(--glow)] transition hover:brightness-110 disabled:opacity-60"
          >
            {submitting || (!authenticated && accountMode === "new" && !otpStatus && otpSending) ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {authenticated
              ? password && !hasPassword && !otpStatus
                ? "Send OTP to Set Password"
                : "Accept Invitation & Join"
              : accountMode === "new"
                ? !otpStatus
                  ? "Send OTP to Continue"
                  : "Verify OTP, Set Password & Join"
                : "Sign In with Password & Join"}
          </button>
        </form>
      </div>
    </SpotlightCard>
  );
}
