import { NextResponse } from "next/server";
import { isPlatformOwnerEmail, OWNER_EMAIL } from "@/lib/rbac";
import {
  buildMembershipScopeWhere,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { handleApiError } from "@/server/errors";
import { requireAuthenticatedUser, requireOrgMember } from "@/server/rbac";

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
    const sectionId = url.searchParams.get("sectionId")?.trim() || undefined;
    const roleId = url.searchParams.get("roleId")?.trim() || undefined;

    const viewerIsOwner = isPlatformOwnerEmail(user.email);
    const prisma = getPrisma();
    const members = await prisma.membership.findMany({
      where: {
        AND: [
          buildMembershipScopeWhere(scope),
          {
            ...(!viewerIsOwner
              ? {
                  role: { name: { not: "Owner" } },
                  user: { email: { not: OWNER_EMAIL, mode: "insensitive" } },
                }
              : {}),
            ...(roleId ? { roleId } : {}),
            ...(sectionId
              ? {
                  OR: [
                    { sectionId },
                    { memberSections: { some: { sectionId } } },
                  ],
                }
              : {}),
            ...(q
              ? {
                  OR: [
                    { rollNumber: { contains: q, mode: "insensitive" } },
                    { employeeId: { contains: q, mode: "insensitive" } },
                    { user: { name: { contains: q, mode: "insensitive" } } },
                    { user: { username: { contains: q, mode: "insensitive" } } },
                    { user: { email: { contains: q, mode: "insensitive" } } },
                  ],
                }
              : {}),
          },
        ],
      },
      orderBy: [{ createdAt: "asc" }],
      include: {
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            email: true,
            photoUrl: true,
          },
        },
        role: {
          select: { id: true, name: true, scopeType: true },
        },
        section: {
          include: {
            year: {
              include: {
                batch: {
                  include: {
                    department: {
                      include: { regulation: true },
                    },
                  },
                },
              },
            },
          },
        },
        memberDepartments: {
          include: {
            department: {
              include: { regulation: true },
            },
            role: {
              select: { id: true, name: true, sortOrder: true },
            },
          },
        },
        memberSections: {
          include: {
            section: {
              include: {
                year: {
                  include: {
                    batch: {
                      include: { department: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    return NextResponse.json({ members });
  } catch (err) {
    return handleApiError(err);
  }
}
