import { Suspense } from "react";
import { JoinInviteView } from "@/components/join-invite-view";
import { PageSkeleton } from "@/components/page-skeleton";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { BrandHeader } from "@/components/ui/brand-header";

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
      <BrandHeader />
      <main id="main-content" className="flex-1 px-4 py-14">
        <Suspense fallback={<PageSkeleton />}>
          <JoinTokenWrapper params={params} />
        </Suspense>
      </main>
    </AuroraBackground>
  );
}
