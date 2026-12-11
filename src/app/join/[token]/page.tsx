import { Suspense } from "react";
import Link from "next/link";
import { JoinInviteView } from "@/components/join-invite-view";
import { PageSkeleton } from "@/components/page-skeleton";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { BenchroomLogo } from "@/components/ui/benchroom-logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";

async function JoinTokenWrapper({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <JoinInviteView token={token} callbackPath={`/join/${token}`} />;
}

export default function JoinTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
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
      <main id="main-content" className="flex-1 px-4 py-14">
        <Suspense fallback={<PageSkeleton />}>
          <JoinTokenWrapper params={params} />
        </Suspense>
      </main>
    </AuroraBackground>
  );
}
