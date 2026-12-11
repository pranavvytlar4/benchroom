import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { PageSkeleton } from "@/components/page-skeleton";
import { ShareViewerClient } from "@/components/share-viewer-client";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { BenchroomLogo } from "@/components/ui/benchroom-logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { getEnvStatus } from "@/lib/env";
import {
  findShareLinkWithSummary,
  getShareOpenGraphPreview,
} from "@/server/share";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  if (!getEnvStatus().hasDatabase) {
    return { title: "Shared Item" };
  }

  const { token } = await params;
  const link = await findShareLinkWithSummary(token).catch(() => null);
  if (!link || link.revoked) {
    return { title: "Shared Item" };
  }

  const og = getShareOpenGraphPreview(link);
  return {
    title: og.title,
    description: og.description,
    openGraph: {
      title: og.title,
      description: og.description,
      type: "article",
    },
  };
}

async function SharePageWrapper({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <ShareViewerClient
      token={token}
      signInHref={`/?next=${encodeURIComponent(`/s/${token}`)}`}
    />
  );
}

export default function ShareTokenPage({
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
          <div className="flex items-center gap-3">
            <span className="hidden font-mono text-xs text-ink-muted sm:inline">
              Shared Resource
            </span>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1 px-4 py-10 sm:py-14">
        <Suspense fallback={<PageSkeleton />}>
          <SharePageWrapper params={params} />
        </Suspense>
      </main>
    </AuroraBackground>
  );
}
