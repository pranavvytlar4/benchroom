import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSafeSession } from "@/auth";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { BenchroomLogo } from "@/components/ui/benchroom-logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { ensureUserProvisioned } from "@/server/auto-provision";

async function OnboardingRedirect() {
  const session = await getSafeSession();
  if (!session?.user?.id || !session.user.email) {
    return redirect("/");
  }

  const result = await ensureUserProvisioned(session.user.id);
  return redirect(result.provisioned ? "/dashboard" : "/");
}

export default function OnboardingPage() {
  return (
    <AuroraBackground subtle className="flex min-h-[100svh] flex-col">
      <header className="mx-auto w-full max-w-5xl px-4 pt-4 sm:px-6">
        <div className="studio-card flex items-center justify-between rounded-full px-5 py-2.5">
          <Link href="/" className="flex items-center gap-2.5 text-sm font-semibold text-ink">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent/15 text-ink ring-1 ring-accent/30">
              <BenchroomLogo className="h-3.5 w-3.5" />
            </span>
            <span>Benchroom</span>
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main id="main-content" className="mx-auto flex w-full max-w-md flex-1 items-center justify-center px-4 py-12">
        <Suspense
          fallback={
            <div className="w-full rounded-2xl border border-line bg-bg-elev/80 p-6 text-center font-mono text-xs text-ink-muted">
              Checking section access...
            </div>
          }
        >
          <OnboardingRedirect />
        </Suspense>
      </main>
    </AuroraBackground>
  );
}
