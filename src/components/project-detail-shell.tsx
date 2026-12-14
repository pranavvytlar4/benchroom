import { notFound } from "next/navigation";
import { ProjectDetailClient } from "@/components/project-detail-client";
import { WorkspaceShell } from "@/components/workspace-shell";
import {
  canDeleteProjectRecord,
  canEditProjectRecord,
  canReportSubmissionRecord,
  isFacultyOrStaffRole,
  type MembershipAuthority,
} from "@/lib/rbac";
import {
  canMemberAccessProjectRecord,
  scopeProfileFromActiveMembership,
} from "@/lib/scope-filters";
import { getGithubZipDownloadUrl } from "@/lib/upload-rules";
import { getPrisma } from "@/lib/prisma";
import { resolveDownloadUrl } from "@/server/storage";

export async function ProjectDetailShell({
  id,
  defaultTab = "overview",
}: {
  id: string;
  defaultTab?: "overview" | "team";
}) {
  return (
    <WorkspaceShell>
      {async ({ user, activeMembership, organizationSettings, permissions }) => {
        const prisma = getPrisma();
        const orgId = activeMembership.organization.id;
        const project = await prisma.project.findFirst({
          where: {
            id,
            organizationId: orgId,
            archivedAt: null,
          },
          include: {
            section: {
              include: {
                year: {
                  include: {
                    batch: {
                      include: {
                        department: { include: { regulation: true } },
                      },
                    },
                  },
                },
              },
            },
            subject: { select: { id: true, name: true } },
            mentor: { select: { id: true, name: true } },
            createdBy: {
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
            members: {
              orderBy: [{ role: "asc" }, { createdAt: "asc" }],
              include: {
                user: {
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
              },
            },
            comments: {
              orderBy: { createdAt: "desc" },
              include: {
                author: { select: { name: true, username: true } },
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

        if (!project) notFound();

        const scope = scopeProfileFromActiveMembership(activeMembership);
        const targetHierarchy = {
          organizationId: orgId,
          regulationId: project.section.year.batch.department.regulation.id,
          departmentId: project.section.year.batch.department.id,
          batchId: project.section.year.batch.id,
          yearId: project.section.year.id,
          sectionId: project.sectionId,
        };
        const isTeamMember =
          project.createdById === user.id ||
          project.members.some((m) => m.userId === user.id);
        const isStaff =
          project.mentorId === user.id ||
          isFacultyOrStaffRole(activeMembership.role.name, permissions);

        if (
          !canMemberAccessProjectRecord({
            scope,
            target: targetHierarchy,
            isTeamMember,
            isFacultyOrMentor: isStaff,
          })
        ) {
          notFound();
        }

        if (project.visibility === "TEAM_ONLY" && !isTeamMember && !isStaff) {
          notFound();
        }

        const memberAuthority: MembershipAuthority = {
          organizationId: orgId,
          scopeType: scope.scopeType,
          scopeId: scope.scopeId,
          extraSectionIds: activeMembership.memberSections.map(
            (ms) => ms.section.id
          ),
          permissions,
        };

        const canReport = canReportSubmissionRecord({
          roleName: activeMembership.role.name,
          authority: memberAuthority,
          target: targetHierarchy,
          isAssignedMentor: project.mentorId === user.id,
        });

        const canEdit = canEditProjectRecord({
          userId: user.id,
          createdById: project.createdById,
          members: project.members,
        });

        const canDeleteProject = canDeleteProjectRecord({
          userId: user.id,
          createdById: project.createdById,
          members: project.members,
          authority: memberAuthority,
          target: targetHierarchy,
        });

        return (
          <ProjectDetailClient
            organizationId={orgId}
            currentUserId={user.id}
            project={{
              id: project.id,
              sectionId: project.sectionId,
              title: project.title,
              description: project.description,
              domain: project.domain,
              techStack: project.techStack,
              githubUrl: project.githubUrl,
              githubZipUrl: getGithubZipDownloadUrl(project.githubUrl),
              demoUrl: project.demoUrl,
              projectFileUrl: project.projectFileUrl,
              projectFileName: project.projectFileName,
              projectFileMimeType: project.projectFileMimeType,
              projectFilePreviewUrl: project.projectFileUrl
                ? resolveDownloadUrl(project.projectFileUrl)
                : null,
              pptUrl: project.pptUrl,
              pptFileName: project.pptFileName,
              pptMimeType: project.pptMimeType,
              pptPreviewUrl: project.pptUrl
                ? resolveDownloadUrl(project.pptUrl)
                : null,
              reportUrl: project.reportUrl,
              reportFileName: project.reportFileName,
              reportMimeType: project.reportMimeType,
              reportPreviewUrl: project.reportUrl
                ? resolveDownloadUrl(project.reportUrl)
                : null,
              downloadCount: project.downloadCount,
              status: project.status,
              reviewStatus: project.reviewStatus,
              visibility: project.visibility,
              maxTeamSize: project.maxTeamSize,
              sectionLabel: `${project.section.year.batch.department.regulation.name} → ${project.section.year.batch.department.code} → ${project.section.year.batch.name} → ${project.section.year.label} → ${project.section.name}`,
              subjectName: project.subject?.name ?? null,
              mentorName: project.mentor?.name ?? null,
              uploaderName: project.createdBy.name,
              uploaderUsername: project.createdBy.username,
              uploaderRollNumber:
                project.createdBy.memberships[0]?.rollNumber ?? null,
              createdAt: project.createdAt.toISOString(),
              updatedAt: project.updatedAt.toISOString(),
            }}
            initialMembers={project.members.map((m) => ({
              id: m.id,
              userId: m.userId,
              name: m.user.name,
              username: m.user.username,
              rollNumber: m.user.memberships[0]?.rollNumber ?? null,
              role: m.role,
              status: m.status,
            }))}
            initialComments={project.comments.map((c) => ({
              id: c.id,
              authorName: c.author.name,
              authorUsername: c.author.username,
              body: c.body,
              reviewAction: c.reviewAction,
              createdAt: c.createdAt.toISOString(),
            }))}
            initialReports={project.reports.map((r) => ({
              id: r.id,
              reason: r.reason,
              details: r.details,
              status: r.status,
              resolutionNote: r.resolutionNote,
              resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
              createdAt: r.createdAt.toISOString(),
              reporter: r.reporter,
              resolvedBy: r.resolvedBy,
            }))}
            canEdit={canEdit}
            isFaculty={isStaff}
            canPublishOrgWide={scope.scopeType === "ORG"}
            canReview={canReport}
            canReport={canReport}
            canChangeTeamLimit={canReport}
            canDelete={canDeleteProject}
            allowPublicShareLinks={organizationSettings.allowPublicShareLinks}
            maxUploadMb={organizationSettings.maxUploadMb}
            defaultTab={defaultTab}
          />
        );
      }}
    </WorkspaceShell>
  );
}
