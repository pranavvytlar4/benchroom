import { Suspense } from "react";
import { ContentDetailPageShell } from "@/components/content-detail-page";
import { PageSkeleton } from "@/components/page-skeleton";

async function NoteWrapper({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ContentDetailPageShell id={id} expectedType="NOTE" />;
}

export default function NoteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NoteWrapper params={params} />
    </Suspense>
  );
}
