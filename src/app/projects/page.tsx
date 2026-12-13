import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import {
  ProjectsManager,
  type ProjectCardItem,
} from "@/components/projects-manager";
import { WorkspaceShell } from "@/components/workspace-shell";
import {
  canDeleteProjectRecord,
  canEditProjectRecord,
  canReportSubmissionRecord,
  isFacultyOrStaffRole,
  type MembershipAuthority,
} from "@/lib/rbac";
import {
  buildSectionResourceWhere,
  scopeProfileFromActiveMembership,
} from "@/lib/scope-filters";
import { getGithubZipDownloadUrl } from "@/lib/upload-rules";
import { getPrisma } from "@/lib/prisma";
import {
  getOrganizationSections,
  getScopedSectionStudents,
} from "@/server/org-queries";

async function ProjectsView() {
  return (
    <WorkspaceShell>
      {async ({ user, activeMembership, organizationSettings, permissions }) => {
        const prisma = getPrisma();
        const orgId = activeMembership.organization.id;
        const scope = scopeProfileFromActiveMembership(activeMembership);
        const roleName = activeMembership.role.name;
        const isFaculty = isFacultyOrStaffRole(roleName, permissions);
        const isLimitedStudent = !isFaculty;

        const [projects, sections, subjects, mentors] = await Promise.all([
          prisma.project.findMany({
            where: {
              AND: [
                buildSectionResourceWhere(scope),
                { archivedAt: null },
                ...(isLimitedStudent
                  ? [
                      {
                        OR: [
                          { visibility: { not: "TEAM_ONLY" as const } },
                          { createdById: user.id },
                          { members: { some: { userId: user.id } } },
                        ],
                      },
                    ]
                  : []),
              ],
            },
            orderBy: { createdAt: "desc" },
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
                    select: {
                      rollNumber: true,
                      role: { select: { name: true } },
                    },
                  },
                },
              },
              reports: {
                orderBy: { createdAt: "desc" },
                include: {
                  reporter: { select: { id: true, name: true, username: true } },
                  resolvedBy: { select: { id: true, name: true, username: true } },
                },
              },
              members: {
                where: { status: { in: ["ACCEPTED", "INVITED"] } },
                select: { userId: true, role: true, status: true },
              },
            },
          }),
          getOrganizationSections(orgId, scope),
          prisma.subject.findMany({
            where: {
              AND: [buildSectionResourceWhere(scope), { archivedAt: null }],
            },
            select: { id: true, name: true, sectionId: true },
          }),
          prisma.membership.findMany({
            where: {
              organizationId: orgId,
              status: "ACTIVE",
              role: {
                name: {
                  in: [
                    "Faculty",
                    "HOD",
                    "Class Teacher / Coordinator",
                    "Admin",
                    "Owner",
                  ],
                },
              },
            },
            include: { user: { select: { id: true, name: true } } },
          }),
        ]);

        const memberAuthority: MembershipAuthority = {
          organizationId: orgId,
          scopeType: scope.scopeType,
          scopeId: scope.scopeId,
          extraSectionIds: activeMembership.memberSections.map(
            (ms) => ms.section.id
          ),
          permissions,
        };

        const sectionStudents = isFaculty
          ? await getScopedSectionStudents(
              orgId,
              sections.map((s) => s.id)
            )
          : [];
        const canSubmit =
          (isFaculty || sections.length > 0) &&
          (permissions.includes("ADD_PROJECT") || isFaculty);

        const mappedProjects: ProjectCardItem[] = projects.map((p) => {
          const teamRolesByUserId: Record<string, "LEAD" | "MEMBER"> = {
            [p.createdById]: "LEAD",
          };
          for (const m of p.members) {
            if (m.status === "ACCEPTED") {
              teamRolesByUserId[m.userId] = m.role;
            }
          }
          const participantUserIds = Object.keys(teamRolesByUserId);
          const targetHierarchy = {
            organizationId: orgId,
            regulationId: p.section.year.batch.department.regulation.id,
            departmentId: p.section.year.batch.department.id,
            batchId: p.section.year.batch.id,
            yearId: p.section.year.id,
            sectionId: p.sectionId,
          };

          const canDelete = canDeleteProjectRecord({
            userId: user.id,
            createdById: p.createdById,
            members: p.members,
            authority: memberAuthority,
            target: targetHierarchy,
          });

          const canEdit = canEditProjectRecord({
            userId: user.id,
            createdById: p.createdById,
            members: p.members,
          });

          const canReport = canReportSubmissionRecord({
            roleName,
            authority: memberAuthority,
            target: targetHierarchy,
            isAssignedMentor: p.mentorId === user.id,
          });

          const uploaderMembership = p.createdBy.memberships[0];

          return {
            id: p.id,
            title: p.title,
            description: p.description,
            domain: p.domain,
            techStack: p.techStack,
            githubUrl: p.githubUrl,
            githubZipUrl: getGithubZipDownloadUrl(p.githubUrl),
            demoUrl: p.demoUrl,
            projectFileUrl: p.projectFileUrl,
            projectFileName: p.projectFileName,
            pptUrl: p.pptUrl,
            pptFileName: p.pptFileName,
            reportUrl: p.reportUrl,
            reportFileName: p.reportFileName,
            downloadCount: p.downloadCount,
            status: p.status,
            reviewStatus: p.reviewStatus,
            visibility: p.visibility,
            maxTeamSize: p.maxTeamSize,
            memberCount: p.members.filter((m) => m.status === "ACCEPTED").length,
            isMyProject:
              p.createdById === user.id ||
              p.members.some((m) => m.userId === user.id),
            canEdit,
            canReport,
            canDelete,
            batchId: p.section.year.batchId,
            yearId: p.section.yearId,
            sectionId: p.sectionId,
            sectionLabel: `${p.section.year.batch.department.regulation.name} → ${p.section.year.batch.department.code} → ${p.section.year.batch.name} → ${p.section.year.label} → ${p.section.name}`,
            subjectId: p.subject?.id ?? null,
            subjectName: p.subject?.name ?? null,
            mentorId: p.mentor?.id ?? null,
            mentorName: p.mentor?.name ?? null,
            uploaderName: p.createdBy.name,
            uploaderUsername: p.createdBy.username,
            uploaderRollNumber: uploaderMembership?.rollNumber ?? null,
            uploaderRole: uploaderMembership?.role.name ?? null,
            participantUserIds,
            teamRolesByUserId,
            reports: p.reports.map((r) => ({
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
            createdAt: p.createdAt.toISOString(),
          };
        });

        return (
          <ProjectsManager
            organizationId={orgId}
            initialProjects={mappedProjects}
            sections={sections.map((s) => ({
              id: s.id,
              name: s.name,
              label: s.label,
              yearId: s.yearId,
              yearNumber: s.yearNumber,
              yearLabel: s.yearLabel,
              batchId: s.batchId,
              batchName: s.batchName,
              departmentCode: s.departmentCode,
              regulationName: s.regulationName,
            }))}
            subjects={subjects}
            mentors={mentors.map((m) => m.user)}
            defaultSectionId={activeMembership.section?.id}
            sectionStudents={sectionStudents}
            canSubmit={canSubmit}
            isFaculty={isFaculty}
            allowPublicShareLinks={organizationSettings.allowPublicShareLinks}
            maxUploadMb={organizationSettings.maxUploadMb}
          />
        );
      }}
    </WorkspaceShell>
  );
}

export default function ProjectsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProjectsView />
    </Suspense>
  );
}
