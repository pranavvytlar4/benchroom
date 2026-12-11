import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { parseOrgSettings } from "@/server/active-context";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  requireScopedPermission,
  writeAuditLog,
} from "@/server/rbac";

const updateSettingsSchema = z.object({
  name: z.string().trim().min(3).max(100).optional(),
  allowedEmailDomains: z.array(z.string().trim().toLowerCase()).optional(),
  inviteOnly: z.boolean().optional(),
  allowPublicShareLinks: z.boolean().optional(),
  defaultMaxTeamSize: z.coerce.number().int().min(1).max(20).optional(),
  maxUploadMb: z.coerce.number().int().min(1).max(100).optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();
    await requireOrgMember(user.id, orgId);

    const prisma = getPrisma();
    const org = await prisma.organization.findUnique({
      where: { id: orgId },
      select: { id: true, name: true, slug: true, settings: true },
    });
    if (!org) throw new AppError(404, "Organization not found.");

    return NextResponse.json({
      organization: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        settings: parseOrgSettings(org.settings),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();
    await requireScopedPermission(user.id, orgId, "MANAGE_ROLES", {
      organizationId: orgId,
    });

    const body = updateSettingsSchema.parse(await request.json());
    const prisma = getPrisma();
    const org = await prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new AppError(404, "Organization not found.");

    const current = parseOrgSettings(org.settings);
    const nextSettings = {
      allowedEmailDomains:
        body.allowedEmailDomains?.filter(Boolean) ?? current.allowedEmailDomains,
      inviteOnly: body.inviteOnly ?? current.inviteOnly,
      allowPublicShareLinks:
        body.allowPublicShareLinks ?? current.allowPublicShareLinks,
      defaultMaxTeamSize:
        body.defaultMaxTeamSize ?? current.defaultMaxTeamSize,
      maxUploadMb: body.maxUploadMb ?? current.maxUploadMb,
    };

    const updated = await prisma.organization.update({
      where: { id: orgId },
      data: {
        ...(body.name ? { name: body.name } : {}),
        settings: nextSettings,
      },
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "ORG_SETTINGS_UPDATED",
      targetType: "Organization",
      targetId: orgId,
      metadata: nextSettings,
    });

    return NextResponse.json({
      organization: {
        id: updated.id,
        name: updated.name,
        slug: updated.slug,
        settings: nextSettings,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
