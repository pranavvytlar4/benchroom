import { notFound } from "next/navigation";
import { ProjectDetailClient } from "@/components/project-detail-client";
import { WorkspaceShell } from "@/components/workspace-shell";
import {
  canDeleteProjectRecord,
  type MembershipAuthority,
} from "@/lib/rbac";
import {
  canAccessScopedResource,
  scopeProfileFromActiveMembership,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";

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
        const project = await prisma.project.findFirst({
          where: {
            id,
            organizationId: activeMembership.organization.id,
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
            mentor: { select: { name: true } },
            members: {
              orderBy: [{ role: "asc" }, { createdAt: "asc" }],
              include: {
                user: {
                  select: {
                    id: true,
                    name: true,
                    username: true,
                    memberships: {
                      where: {
                        organizationId: activeMembership.organization.id,
                      },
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
          },
        });

        if (!project) notFound();

        const scope = scopeProfileFromActiveMembership(activeMembership);
        const isTeamMember = project.members.some((m) => m.userId === user.id);
        const isStaff =
          project.mentorId === user.id ||
          permissions.includes("APPROVE_CONTENT") ||
          permissions.includes("MANAGE_STRUCTURE");

        if (
          !isTeamMember &&
          !canAccessScopedResource(scope, {
            organizationId: activeMembership.organization.id,
            regulationId: project.section.year.batch.department.regulation.id,
            departmentId: project.section.year.batch.department.id,
            batchId: project.section.year.batch.id,
            yearId: project.section.year.id,
            sectionId: project.sectionId,
          })
        ) {
          notFound();
        }

        if (project.visibility === "TEAM_ONLY" && !isTeamMember && !isStaff) {
          notFound();
        }

        const isMentorOrFaculty =
          project.mentorId === user.id ||
          activeMembership.role.name === "Faculty" ||
          permissions.includes("APPROVE_CONTENT") ||
          permissions.includes("MANAGE_STRUCTURE");

        const memberAuthority: MembershipAuthority = {
          organizationId: activeMembership.organization.id,
          scopeType: activeMembership.scopeType,
          scopeId: activeMembership.scopeId,
          extraSectionIds: activeMembership.memberSections.map(
            (ms) => ms.section.id
          ),
          permissions,
        };
        const canDeleteProject = canDeleteProjectRecord({
          userId: user.id,
          createdById: project.createdById,
          members: project.members,
          authority: memberAuthority,
          target: {
            organizationId: activeMembership.organization.id,
            regulationId: project.section.year.batch.department.regulation.id,
            departmentId: project.section.year.batch.department.id,
            batchId: project.section.year.batch.id,
            yearId: project.section.year.id,
            sectionId: project.sectionId,
          },
        });

        return (
          <ProjectDetailClient
            organizationId={activeMembership.organization.id}
            currentUserId={user.id}
            project={{
              id: project.id,
              title: project.title,
              description: project.description,
              domain: project.domain,
              techStack: project.techStack,
              githubUrl: project.githubUrl,
              demoUrl: project.demoUrl,
              reportUrl: project.reportUrl,
              pptUrl: project.pptUrl,
              status: project.status,
              reviewStatus: project.reviewStatus,
              maxTeamSize: project.maxTeamSize,
              sectionLabel: `${project.section.year.batch.department.regulation.name} → ${project.section.year.batch.department.code} → ${project.section.year.batch.name} → ${project.section.year.label} → ${project.section.name}`,
              mentorName: project.mentor?.name ?? null,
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
            canReview={isMentorOrFaculty}
            canChangeTeamLimit={isMentorOrFaculty}
            canDelete={canDeleteProject}
            allowPublicShareLinks={organizationSettings.allowPublicShareLinks}
            defaultTab={defaultTab}
          />
        );
      }}
    </WorkspaceShell>
  );
}
