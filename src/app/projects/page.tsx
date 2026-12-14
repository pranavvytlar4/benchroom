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
} from "@/lib/rbac";
import {
  buildSectionResourceWhere,
  memberAuthorityFromActiveMembership,
  scopeProfileFromActiveMembership,
} from "@/lib/scope-filters";
import { getGithubZipDownloadUrl } from "@/lib/upload-rules";
import { getPrisma } from "@/lib/prisma";
import {
  getOrganizationSections,
  getScopedFacultyOptions,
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

        const [projects, sections, subjects] = await Promise.all([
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
                select: {
                  userId: true,
                  role: true,
                  status: true,
                  user: {
                    select: {
                      id: true,
                      name: true,
                      memberships: {
                        where: { organizationId: orgId },
                        select: { rollNumber: true },
                      },
                    },
                  },
                },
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
        ]);

        const [mentors, sectionStudents] = await Promise.all([
          getScopedFacultyOptions(
            orgId,
            scope,
            sections.map((s) => s.departmentId),
            user.email
          ),
          isFaculty
            ? getScopedSectionStudents(
                orgId,
                sections.map((s) => s.id)
              )
            : Promise.resolve([]),
        ]);

        const memberAuthority = memberAuthorityFromActiveMembership(
          activeMembership,
          permissions,
          user.email
        );
        const canSubmit =
          (isFaculty || sections.length > 0) &&
          (permissions.includes("ADD_PROJECT") || isFaculty);

        const mappedProjects: ProjectCardItem[] = projects.map((p) => {
          const teamRolesByUserId: Record<string, "LEAD" | "MEMBER"> = {
            [p.createdById]: "LEAD",
          };
          const uploaderMembership = p.createdBy.memberships[0];
          const teamMemberEntries = new Map<
            string,
            { name: string; rollNumber: string | null; role: "LEAD" | "MEMBER" }
          >();
          teamMemberEntries.set(p.createdById, {
            name: p.createdBy.name,
            rollNumber: uploaderMembership?.rollNumber ?? null,
            role: "LEAD",
          });
          for (const m of p.members) {
            if (m.status === "ACCEPTED") {
              teamRolesByUserId[m.userId] = m.role;
              teamMemberEntries.set(m.userId, {
                name: m.user.name,
                rollNumber: m.user.memberships[0]?.rollNumber ?? null,
                role: m.role,
              });
            }
          }
          const orderedTeamMembers = Array.from(teamMemberEntries.values()).sort(
            (a, b) => (a.role === b.role ? 0 : a.role === "LEAD" ? -1 : 1)
          );
          const teamMembersLabel = orderedTeamMembers
            .map((m) => (m.rollNumber ? `${m.name} (${m.rollNumber})` : m.name))
            .join(", ");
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
            teamMembersLabel,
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
            updatedAt: p.updatedAt.toISOString(),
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
              departmentId: s.departmentId,
              departmentCode: s.departmentCode,
              regulationName: s.regulationName,
            }))}
            subjects={subjects}
            mentors={mentors}
            defaultSectionId={activeMembership.section?.id}
            sectionStudents={sectionStudents}
            canSubmit={canSubmit}
            isFaculty={isFaculty}
            canPublishOrgWide={scope.scopeType === "ORG"}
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
