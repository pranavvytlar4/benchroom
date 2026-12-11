import { Suspense } from "react";
import { ContentDetailPageShell } from "@/components/content-detail-page";
import { PageSkeleton } from "@/components/page-skeleton";

async function DocumentWrapper({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ContentDetailPageShell id={id} expectedType="DOCUMENT" />;
}

export default function DocumentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DocumentWrapper params={params} />
    </Suspense>
  );
}
