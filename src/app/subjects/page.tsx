import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { SubjectsManager } from "@/components/subjects-manager";
import { WorkspaceShell } from "@/components/workspace-shell";
import { hasScopedPermission } from "@/lib/rbac";
import {
  buildSectionResourceWhere,
  memberAuthorityFromActiveMembership,
  scopeProfileFromActiveMembership,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { parseSemesterQueryParam } from "@/lib/semesters";
import {
  getOrganizationSections,
  getScopedFacultyOptions,
} from "@/server/org-queries";
import { formatSemesterLabel } from "@/server/semesters";

async function SubjectsView({
  searchParams,
}: {
  searchParams: Promise<{ sectionId?: string; semester?: string }>;
}) {
  const { sectionId, semester } = await searchParams;
  const parsedSemester = parseSemesterQueryParam(semester);
  const defaultSemester = parsedSemester ? String(parsedSemester) : "";

  return (
    <WorkspaceShell>
      {async ({ user, activeMembership, permissions }) => {
        const prisma = getPrisma();
        const orgId = activeMembership.organization.id;
        const scope = scopeProfileFromActiveMembership(activeMembership);

        const sections = await getOrganizationSections(orgId, scope);
        const [subjects, facultyMembers] = await Promise.all([
          prisma.subject.findMany({
            where: {
              AND: [buildSectionResourceWhere(scope), { archivedAt: null }],
            },
            orderBy: [{ semesterNumber: "asc" }, { name: "asc" }],
            include: {
              semester: { select: { label: true } },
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
              faculty: {
                include: {
                  user: { select: { id: true, name: true, username: true } },
                },
              },
              _count: {
                select: {
                  contentItems: true,
                  schedules: true,
                  projects: true,
                },
              },
            },
          }),
          getScopedFacultyOptions(
            orgId,
            scope,
            sections.map((s) => s.departmentId),
            user.email
          ),
        ]);

        const memberAuthority = memberAuthorityFromActiveMembership(
          activeMembership,
          permissions,
          user.email
        );
        const canCreate =
          permissions.includes("MANAGE_STRUCTURE") ||
          (permissions.includes("UPLOAD_CONTENT") &&
            activeMembership.role.name !== "Student" &&
            activeMembership.role.name !== "CR");

        return (
          <SubjectsManager
            organizationId={orgId}
            initialSubjects={subjects.map((s) => {
              const hierarchy = {
                organizationId: orgId,
                regulationId: s.section.year.batch.department.regulation.id,
                departmentId: s.section.year.batch.departmentId,
                batchId: s.section.year.batchId,
                yearId: s.section.yearId,
                sectionId: s.sectionId,
              };
              const canEdit =
                s.createdById === user.id ||
                s.faculty.some((f) => f.user.id === user.id) ||
                hasScopedPermission(
                  memberAuthority,
                  "MANAGE_STRUCTURE",
                  hierarchy
                ) ||
                hasScopedPermission(
                  memberAuthority,
                  "DELETE_OTHERS_CONTENT",
                  hierarchy
                );

              return {
                id: s.id,
                name: s.name,
                code: s.code,
                description: s.description,
                maxTeamSize: s.maxTeamSize,
                regulationId: s.section.year.batch.department.regulation.id,
                departmentId: s.section.year.batch.departmentId,
                batchId: s.section.year.batchId,
                yearId: s.section.yearId,
                sectionId: s.sectionId,
                semesterNumber: s.semesterNumber,
                semesterLabel:
                  s.semester?.label ??
                  formatSemesterLabel(s.semesterNumber) ??
                  "Semester 1",
                sectionLabel: `${s.section.year.batch.department.regulation.name} → ${s.section.year.batch.department.code} → ${s.section.year.batch.name} → ${s.section.year.label} → ${s.section.name}`,
                faculty: s.faculty.map((f) => f.user),
                counts: s._count,
                archivedAt: s.archivedAt ? s.archivedAt.toISOString() : null,
                canEdit,
              };
            })}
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
              regulationId: s.regulationId,
              regulationName: s.regulationName,
            }))}
            facultyOptions={facultyMembers}
            canCreateSubject={canCreate}
            defaultSectionId={
              sectionId && sections.some((s) => s.id === sectionId)
                ? sectionId
                : undefined
            }
            defaultSemester={defaultSemester}
          />
        );
      }}
    </WorkspaceShell>
  );
}

export default function SubjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ sectionId?: string; semester?: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SubjectsView searchParams={searchParams} />
    </Suspense>
  );
}
