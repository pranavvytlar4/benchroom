import { Suspense } from "react";
import type { Metadata } from "next";
import { PageSkeleton } from "@/components/page-skeleton";
import { ShareViewerClient } from "@/components/share-viewer-client";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { BrandHeader } from "@/components/ui/brand-header";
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
      <BrandHeader label="Shared Resource" />

      <main id="main-content" className="flex-1 px-4 py-10 sm:py-14">
        <Suspense fallback={<PageSkeleton />}>
          <SharePageWrapper params={params} />
        </Suspense>
      </main>
    </AuroraBackground>
  );
}
