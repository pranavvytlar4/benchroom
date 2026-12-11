import { Suspense } from "react";
import { ContentDetailPageShell } from "@/components/content-detail-page";
import { PageSkeleton } from "@/components/page-skeleton";

async function PptWrapper({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ContentDetailPageShell id={id} expectedType="PPT" />;
}

export default function PptDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PptWrapper params={params} />
    </Suspense>
  );
}
