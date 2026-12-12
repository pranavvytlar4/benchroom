import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { ProjectsManager } from "@/components/projects-manager";
import { WorkspaceShell } from "@/components/workspace-shell";
import {
  canDeleteProjectRecord,
  type MembershipAuthority,
} from "@/lib/rbac";
import {
  buildSectionResourceWhere,
  scopeProfileFromActiveMembership,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { getOrganizationSections } from "@/server/org-queries";

async function ProjectsView() {
  return (
    <WorkspaceShell>
      {async ({ user, activeMembership, organizationSettings, permissions }) => {
        const prisma = getPrisma();
        const orgId = activeMembership.organization.id;
        const scope = scopeProfileFromActiveMembership(activeMembership);
        const isLimitedStudent =
          activeMembership.role.name === "Student" ||
          activeMembership.role.name === "CR";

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
              subject: { select: { name: true } },
              mentor: { select: { name: true } },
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
          scopeType: activeMembership.scopeType,
          scopeId: activeMembership.scopeId,
          extraSectionIds: activeMembership.memberSections.map(
            (ms) => ms.section.id
          ),
          permissions,
        };

        return (
          <ProjectsManager
            organizationId={orgId}
            initialProjects={projects.map((p) => {
              const canDelete = canDeleteProjectRecord({
                userId: user.id,
                createdById: p.createdById,
                members: p.members,
                authority: memberAuthority,
                target: {
                  organizationId: orgId,
                  regulationId: p.section.year.batch.department.regulation.id,
                  departmentId: p.section.year.batch.department.id,
                  batchId: p.section.year.batch.id,
                  yearId: p.section.year.id,
                  sectionId: p.sectionId,
                },
              });

              return {
                id: p.id,
                title: p.title,
                description: p.description,
                domain: p.domain,
                techStack: p.techStack,
                githubUrl: p.githubUrl,
                status: p.status,
                reviewStatus: p.reviewStatus,
                maxTeamSize: p.maxTeamSize,
                memberCount: p.members.filter((m) => m.status === "ACCEPTED")
                  .length,
                isMyProject: p.members.some((m) => m.userId === user.id),
                canDelete,
                sectionLabel: `${p.section.year.batch.department.regulation.name} → ${p.section.year.batch.department.code} → ${p.section.year.batch.name} → ${p.section.year.label} → ${p.section.name}`,
                subjectName: p.subject?.name ?? null,
                mentorName: p.mentor?.name ?? null,
              };
            })}
            sections={sections.map((s) => ({ id: s.id, label: s.label }))}
            subjects={subjects}
            mentors={mentors.map((m) => m.user)}
            defaultSectionId={activeMembership.section?.id}
            allowPublicShareLinks={organizationSettings.allowPublicShareLinks}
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
