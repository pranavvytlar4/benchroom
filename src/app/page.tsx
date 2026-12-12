import { Suspense } from "react";
import Link from "next/link";
import { Building2, LayoutDashboard } from "lucide-react";
import { signInWithGoogleAction, signOutAction } from "@/app/actions/auth";
import { getSafeSession } from "@/auth";
import { LandingShowcase } from "@/components/landing-showcase";
import { MagneticHover } from "@/components/ui/tactile-button";
import { getEnvStatus } from "@/lib/env";
import { ensureUserProvisioned } from "@/server/auto-provision";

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

function GoogleSignInButton({
  disabled,
  variant = "primary",
}: {
  disabled: boolean;
  variant?: "primary" | "secondary";
}) {
  const isPrimary = variant === "primary";
  return (
    <MagneticHover sound="tap" strength={0.14}>
      <form
        action={async () => {
          "use server";
          await signInWithGoogleAction("/dashboard");
        }}
      >
        <button
          type="submit"
          disabled={disabled}
          className={
            isPrimary
              ? "group relative inline-flex min-h-[50px] items-center justify-center gap-3 overflow-hidden rounded-full bg-accent px-7 py-3 text-sm font-semibold text-accent-ink shadow-[0_14px_34px_-10px_var(--glow)] transition duration-200 hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
              : "group relative inline-flex min-h-[50px] items-center justify-center gap-3 overflow-hidden rounded-full border border-line bg-bg-elev/90 px-6 py-3 text-sm font-semibold text-ink shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:bg-bg-subtle active:translate-y-0 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
          }
        >
          {isPrimary && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 group-hover:translate-x-full"
            />
          )}
          <GoogleIcon />
          <span className="relative">Continue with Google</span>
        </button>
      </form>
    </MagneticHover>
  );
}

async function AuthGateAndActions() {
  const session = await getSafeSession();
  const env = getEnvStatus();

  if (session?.user?.id) {
    const result = await ensureUserProvisioned(session.user.id);

    return (
      <div className="flex flex-col items-center gap-3.5">
        <div className="flex flex-wrap items-center justify-center gap-3">
          {result.provisioned ? (
            <MagneticHover sound="tap" strength={0.14}>
              <Link
                href="/dashboard"
                className="group relative inline-flex min-h-[50px] items-center justify-center gap-2.5 overflow-hidden rounded-full bg-accent px-7 py-3 text-sm font-semibold text-accent-ink shadow-[0_14px_34px_-10px_var(--glow)] transition duration-200 hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 group-hover:translate-x-full"
                />
                <LayoutDashboard className="relative h-4 w-4 shrink-0" />
                <span className="relative">Go to Dashboard</span>
              </Link>
            </MagneticHover>
          ) : (
            <GoogleSignInButton disabled={!env.isFullyConfigured} variant="secondary" />
          )}

          <MagneticHover sound="tap" strength={0.14}>
            <Link
              href="/setup"
              className={
                result.provisioned
                  ? "group relative inline-flex min-h-[50px] items-center justify-center gap-2.5 overflow-hidden rounded-full border border-line bg-bg-elev/90 px-6 py-3 text-sm font-semibold text-ink shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:bg-bg-subtle active:translate-y-0 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  : "group relative inline-flex min-h-[50px] items-center justify-center gap-2.5 overflow-hidden rounded-full bg-accent px-7 py-3 text-sm font-semibold text-accent-ink shadow-[0_14px_34px_-10px_var(--glow)] transition duration-200 hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              }
            >
              {!result.provisioned && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 group-hover:translate-x-full"
                />
              )}
              <Building2 className="relative h-4 w-4 shrink-0" />
              <span className="relative">Create Organization</span>
            </Link>
          </MagneticHover>
        </div>

        <div className="inline-flex flex-wrap items-center justify-center gap-2 text-xs text-ink-muted">
          <span>
            Signed in as{" "}
            <span className="font-mono text-ink">{session.user.email}</span>
          </span>
          <span aria-hidden="true">·</span>
          <Link
            href="/settings/profile"
            className="font-medium text-ink underline-offset-4 hover:text-accent hover:underline"
          >
            Edit Profile
          </Link>
          <span aria-hidden="true">·</span>
          <form action={signOutAction}>
            <button
              type="submit"
              className="font-medium text-ink underline-offset-4 hover:text-accent hover:underline"
            >
              Sign out
            </button>
          </form>
        </div>
      </div>
    );
  }

  return <GoogleSignInButton disabled={!env.isFullyConfigured} variant="primary" />;
}

export default function HomePage() {
  return (
    <LandingShowcase
      authSlot={
        <Suspense
          fallback={
            <div className="inline-flex min-h-[50px] w-56 items-center justify-center rounded-full border border-line bg-bg-subtle/80 font-mono text-xs text-ink-muted">
              Loading...
            </div>
          }
        >
          <AuthGateAndActions />
        </Suspense>
      }
    />
  );
}
