import { notFound } from "next/navigation";
import { ContentDetailView } from "@/components/content-detail-view";
import { WorkspaceShell } from "@/components/workspace-shell";
import {
  canDownloadContentRecord,
  canReportSubmissionRecord,
  isFacultyOrStaffRole,
  type MembershipAuthority,
} from "@/lib/rbac";
import {
  canMemberAccessContentItem,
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
        const orgId = activeMembership.organization.id;
        const item = await prisma.contentItem.findFirst({
          where: {
            id,
            organizationId: orgId,
            archivedAt: null,
          },
          include: {
            uploader: {
              select: {
                id: true,
                name: true,
                username: true,
                memberships: {
                  where: { organizationId: orgId },
                  select: { rollNumber: true },
                },
              },
            },
            subject: { select: { id: true, name: true } },
            semester: { select: { label: true } },
            versions: {
              orderBy: { versionNumber: "desc" },
              include: {
                uploadedBy: { select: { name: true } },
              },
            },
            reports: {
              orderBy: { createdAt: "desc" },
              include: {
                reporter: { select: { id: true, name: true, username: true } },
                resolvedBy: { select: { id: true, name: true, username: true } },
              },
            },
          },
        });

        if (!item) notFound();

        const scope = scopeProfileFromActiveMembership(activeMembership);
        const isFaculty = isFacultyOrStaffRole(
          activeMembership.role.name,
          permissions
        );
        const targetHierarchy = {
          organizationId: item.organizationId,
          regulationId: item.regulationId,
          departmentId: item.departmentId,
          batchId: item.batchId,
          yearId: item.yearId,
          sectionId: item.sectionId,
        };

        if (
          !canMemberAccessContentItem({
            scope,
            target: targetHierarchy,
            userId: user.id,
            uploaderId: item.uploaderId,
            isFacultyOrStaff: isFaculty,
          })
        ) {
          notFound();
        }

        const isOwner = item.uploaderId === user.id;
        const canMod = permissions.includes("DELETE_OTHERS_CONTENT");
        const memberAuthority: MembershipAuthority = {
          organizationId: orgId,
          scopeType: scope.scopeType,
          scopeId: scope.scopeId,
          extraSectionIds: activeMembership.memberSections.map(
            (ms) => ms.section.id
          ),
          permissions,
        };

        const canDownload = canDownloadContentRecord({
          userId: user.id,
          uploaderId: item.uploaderId,
          allowDownload: item.allowDownload,
          roleName: activeMembership.role.name,
          authority: memberAuthority,
          target: targetHierarchy,
        });

        const canReport =
          item.type === "PPT" &&
          canReportSubmissionRecord({
            roleName: activeMembership.role.name,
            authority: memberAuthority,
            target: targetHierarchy,
          });

        return (
          <ContentDetailView
            organizationId={orgId}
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
              visibility: item.visibility,
              version: item.version,
              downloadCount: item.downloadCount,
              allowDownload: item.allowDownload,
              approved: item.approved,
              uploaderName: item.uploader.name,
              uploaderUsername: item.uploader.username,
              uploaderRollNumber: item.uploader.memberships[0]?.rollNumber ?? null,
              sectionId: item.sectionId,
              subjectId: item.subjectId,
              subjectName: item.subject?.name ?? null,
              semesterLabel:
                item.semester?.label ?? formatSemesterLabel(item.semesterNumber),
              previewUrl: resolveDownloadUrl(item.fileUrl),
              createdAt: item.createdAt.toISOString(),
              updatedAt: item.updatedAt.toISOString(),
              versions: item.versions.map((v) => ({
                id: v.id,
                versionNumber: v.versionNumber,
                fileName: v.fileName,
                fileSizeBytes: v.fileSizeBytes,
                uploaderName: v.uploadedBy.name,
                createdAt: v.createdAt.toISOString(),
                previewUrl: resolveDownloadUrl(v.fileUrl),
              })),
              reports: item.reports.map((r) => ({
                id: r.id,
                reason: r.reason,
                details: r.details,
                status: r.status,
                resolutionNote: r.resolutionNote,
                resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
                createdAt: r.createdAt.toISOString(),
                reporter: r.reporter,
                resolvedBy: r.resolvedBy,
              })),
            }}
            isOwner={isOwner}
            isFaculty={isFaculty}
            canPublishOrgWide={scope.scopeType === "ORG"}
            canEdit={isOwner || canMod}
            canDownload={canDownload}
            canReport={canReport}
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
