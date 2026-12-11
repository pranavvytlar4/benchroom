import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSafeSession } from "@/auth";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { BrandHeader } from "@/components/ui/brand-header";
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
      <BrandHeader />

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
