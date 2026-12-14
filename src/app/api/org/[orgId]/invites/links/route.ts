import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import {
  isOrgGovernanceRole,
  isSectionRestrictedStudentRole,
  OWNER_EMAIL,
} from "@/lib/rbac";
import { checkRateLimit } from "@/lib/rate-limit";
import { filterScopedInvites, scopeProfileFromMemberCtx } from "@/lib/scope-filters";
import { generateRandomToken } from "@/lib/tokens";
import { AppError, handleApiError } from "@/server/errors";
import {
  getOrganizationSections,
  getScopedDepartments,
} from "@/server/org-queries";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  requireScopedPermission,
  resolveNodeHierarchy,
  writeAuditLog,
} from "@/server/rbac";

const createInviteLinkSchema = z.object({
  roleId: z.string().min(1),
  scopeType: z.enum(["ORG", "REGULATION", "DEPARTMENT", "BATCH", "YEAR", "SECTION"]),
  scopeId: z.string().nullable().optional(),
  label: z.string().trim().max(100).optional().default(""),
  expiresAt: z.string().datetime().nullable().optional(),
  maxUses: z.coerce.number().int().min(1).max(5000).nullable().optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();
    const memberCtx = await requireOrgMember(user.id, orgId);
    if (!memberCtx.authority.permissions.includes("INVITE_MEMBERS")) {
      throw new AppError(403, "You do not have permission to view invite links.");
    }
    const scope = scopeProfileFromMemberCtx(memberCtx);

    const prisma = getPrisma();
    const [links, departments, sections] = await Promise.all([
      prisma.inviteLink.findMany({
        where: { organizationId: orgId },
        orderBy: { createdAt: "desc" },
        include: {
          role: { select: { id: true, name: true } },
          createdBy: { select: { id: true, name: true, username: true } },
        },
      }),
      scope.scopeType === "ORG"
        ? Promise.resolve([])
        : getScopedDepartments(orgId, scope),
      scope.scopeType === "ORG"
        ? Promise.resolve([])
        : getOrganizationSections(orgId, scope),
    ]);

    return NextResponse.json({
      inviteLinks: filterScopedInvites(links, scope, departments, sections),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();

    const rate = checkRateLimit(`invite-link:${user.id}`, 30, 60_000);
    if (!rate.allowed) {
      throw new AppError(
        429,
        `Too many invite links created. Retry in ${rate.retryAfterSeconds}s.`
      );
    }

    const body = createInviteLinkSchema.parse(await request.json());
    if (body.scopeType !== "ORG" && !body.scopeId?.trim()) {
      throw new AppError(
        400,
        "Select a target Department or Section for this invite link."
      );
    }
    const hierarchy = await resolveNodeHierarchy(
      orgId,
      body.scopeType,
      body.scopeId ?? orgId
    );
    if (body.scopeType === "DEPARTMENT" && !hierarchy.departmentId) {
      throw new AppError(404, "Target department not found.");
    }
    if (body.scopeType === "SECTION" && !hierarchy.sectionId) {
      throw new AppError(404, "Target section not found.");
    }
    const actorCtx = await requireScopedPermission(
      user.id,
      orgId,
      "INVITE_MEMBERS",
      hierarchy
    );

    const prisma = getPrisma();
    const role = await prisma.role.findFirst({
      where: { id: body.roleId, organizationId: orgId },
      include: { permissions: { select: { permissionKey: true } } },
    });
    if (!role) throw new AppError(404, "Selected role not found.");
    if (role.name === "Owner") {
      throw new AppError(
        403,
        `The Owner role is reserved exclusively for ${OWNER_EMAIL} and cannot be granted via invite links.`
      );
    }
    const rolePermissions = role.permissions.map((p) => p.permissionKey);
    if (
      (body.scopeType === "ORG" || body.scopeType === "REGULATION") &&
      !isOrgGovernanceRole(role.name, rolePermissions)
    ) {
      throw new AppError(
        400,
        `${role.name} invite links must target a Department or Section rather than Whole Organization.`
      );
    }
    if (role.scopeType === "ORG" && actorCtx.authority.scopeType !== "ORG") {
      throw new AppError(
        403,
        "Only organization-scoped admins can create organization-level role invites."
      );
    }
    if (
      isSectionRestrictedStudentRole(role.name) &&
      (body.scopeType !== "SECTION" || !body.scopeId?.trim() || !hierarchy.sectionId)
    ) {
      throw new AppError(
        400,
        "Student and CR invite links must target a specific Section."
      );
    }

    const link = await prisma.inviteLink.create({
      data: {
        organizationId: orgId,
        roleId: role.id,
        scopeType: body.scopeType,
        scopeId: body.scopeType === "ORG" ? orgId : (body.scopeId ?? null),
        token: generateRandomToken(18),
        label: body.label || null,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        maxUses: body.maxUses ?? null,
        createdById: user.id,
      },
      include: {
        role: { select: { id: true, name: true } },
      },
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "INVITE_LINK_CREATED",
      targetType: "InviteLink",
      targetId: link.id,
      metadata: {
        roleName: role.name,
        scopeType: link.scopeType,
        maxUses: link.maxUses,
      },
    });

    return NextResponse.json({ inviteLink: link }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
