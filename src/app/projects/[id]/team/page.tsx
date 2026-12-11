import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { ProjectDetailShell } from "@/components/project-detail-shell";

async function Wrapper({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProjectDetailShell id={id} defaultTab="team" />;
}

export default function ProjectTeamPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Wrapper params={params} />
    </Suspense>
  );
}
