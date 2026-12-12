import { notFound } from "next/navigation";
import { ContentDetailView } from "@/components/content-detail-view";
import { WorkspaceShell } from "@/components/workspace-shell";
import {
  canAccessScopedResource,
  scopeProfileFromActiveMembership,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { formatSemesterLabel } from "@/server/semesters";
import { resolveDownloadUrl } from "@/server/storage";

export async function ContentDetailPageShell({
  id,
  expectedType,
}: {
  id: string;
  expectedType: "NOTE" | "DOCUMENT" | "PPT";
}) {
  const permanentPrefix =
    expectedType === "NOTE"
      ? "/notes"
      : expectedType === "DOCUMENT"
        ? "/documents"
        : "/ppt";

  return (
    <WorkspaceShell>
      {async ({ user, activeMembership, organizationSettings, permissions }) => {
        const prisma = getPrisma();
        const item = await prisma.contentItem.findFirst({
          where: {
            id,
            organizationId: activeMembership.organization.id,
            archivedAt: null,
          },
          include: {
            uploader: { select: { id: true, name: true, username: true } },
            subject: { select: { id: true, name: true } },
            semester: { select: { label: true } },
            versions: {
              orderBy: { versionNumber: "desc" },
              include: {
                uploadedBy: { select: { name: true } },
              },
            },
          },
        });

        if (!item) notFound();

        const scope = scopeProfileFromActiveMembership(activeMembership);
        if (
          item.uploaderId !== user.id &&
          !canAccessScopedResource(scope, {
            organizationId: item.organizationId,
            regulationId: item.regulationId,
            departmentId: item.departmentId,
            batchId: item.batchId,
            yearId: item.yearId,
            sectionId: item.sectionId,
          })
        ) {
          notFound();
        }

        const isOwner = item.uploaderId === user.id;
        const canMod = permissions.includes("DELETE_OTHERS_CONTENT");

        return (
          <ContentDetailView
            organizationId={activeMembership.organization.id}
            item={{
              id: item.id,
              type: item.type,
              title: item.title,
              description: item.description,
              fileName: item.fileName,
              mimeType: item.mimeType,
              fileSizeBytes: item.fileSizeBytes,
              unitTag: item.unitTag,
              category: item.category,
              tags: item.tags,
              version: item.version,
              downloadCount: item.downloadCount,
              allowDownload: item.allowDownload,
              approved: item.approved,
              uploaderName: item.uploader.name,
              uploaderUsername: item.uploader.username,
              subjectId: item.subjectId,
              subjectName: item.subject?.name ?? null,
              semesterLabel:
                item.semester?.label ?? formatSemesterLabel(item.semesterNumber),
              previewUrl: resolveDownloadUrl(item.fileUrl),
              versions: item.versions.map((v) => ({
                id: v.id,
                versionNumber: v.versionNumber,
                fileName: v.fileName,
                fileSizeBytes: v.fileSizeBytes,
                uploaderName: v.uploadedBy.name,
                createdAt: v.createdAt.toISOString(),
                previewUrl: resolveDownloadUrl(v.fileUrl),
              })),
            }}
            canEdit={isOwner || canMod}
            canApprove={permissions.includes("APPROVE_CONTENT")}
            canDelete={isOwner || canMod}
            allowPublicShareLinks={organizationSettings.allowPublicShareLinks}
            permanentPath={`${permanentPrefix}/${item.id}`}
          />
        );
      }}
    </WorkspaceShell>
  );
}
