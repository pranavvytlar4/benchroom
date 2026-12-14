import { NextResponse } from "next/server";
import { isPlatformOwnerEmail, OWNER_EMAIL } from "@/lib/rbac";
import {
  buildMembershipScopeWhere,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  resolveNodeHierarchy,
} from "@/server/rbac";

export async function GET(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();
    const memberCtx = await requireOrgMember(user.id, orgId);
    const scope = scopeProfileFromMemberCtx(memberCtx);

    const url = new URL(request.url);
    const q = url.searchParams.get("q")?.trim() ?? "";
    const roleFilter = url.searchParams.get("role")?.trim();
    const isFacultySearch = Boolean(
      roleFilter && roleFilter.toLowerCase().includes("faculty")
    );

    let searchScopeWhere = buildMembershipScopeWhere(scope);
    if (isFacultySearch && scope.scopeType === "SECTION" && memberCtx.sectionId) {
      const secHierarchy = await resolveNodeHierarchy(
        orgId,
        "SECTION",
        memberCtx.sectionId
      );
      if (secHierarchy.departmentId) {
        searchScopeWhere = buildMembershipScopeWhere({
          organizationId: orgId,
          scopeType: "DEPARTMENT",
          scopeId: secHierarchy.departmentId,
        });
      }
    }

    const viewerIsOwner = isPlatformOwnerEmail(user.email);
    const prisma = getPrisma();
    const members = await prisma.membership.findMany({
      where: {
        AND: [
          searchScopeWhere,
          {
            status: "ACTIVE",
            ...(!viewerIsOwner
              ? {
                  NOT: {
                    OR: [
                      { role: { name: "Owner" } },
                      { user: { email: { equals: OWNER_EMAIL, mode: "insensitive" } } },
                    ],
                  },
                }
              : {}),
            ...(roleFilter
              ? { role: { name: { contains: roleFilter, mode: "insensitive" } } }
              : {}),
            ...(q
              ? {
                  OR: [
                    { rollNumber: { contains: q, mode: "insensitive" } },
                    { user: { username: { contains: q, mode: "insensitive" } } },
                    { user: { email: { contains: q, mode: "insensitive" } } },
                    { user: { name: { contains: q, mode: "insensitive" } } },
                  ],
                }
              : {}),
          },
        ],
      },
      take: 20,
      orderBy: { user: { name: "asc" } },
      select: {
        id: true,
        rollNumber: true,
        employeeId: true,
        role: { select: { name: true } },
        section: {
          select: {
            name: true,
            year: {
              select: {
                label: true,
                batch: {
                  select: {
                    name: true,
                    department: { select: { code: true } },
                  },
                },
              },
            },
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            email: true,
            photoUrl: true,
          },
        },
      },
    });

    return NextResponse.json({ users: members });
  } catch (err) {
    return handleApiError(err);
  }
}
