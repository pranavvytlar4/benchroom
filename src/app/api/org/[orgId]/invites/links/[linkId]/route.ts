import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { generateRandomToken } from "@/lib/tokens";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireScopedPermission,
  resolveNodeHierarchy,
  writeAuditLog,
} from "@/server/rbac";

const updateLinkSchema = z.object({
  active: z.boolean().optional(),
  regenerate: z.boolean().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  maxUses: z.coerce.number().int().min(1).max(5000).nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ orgId: string; linkId: string }> }
) {
  try {
    const { orgId, linkId } = await context.params;
    const user = await requireAuthenticatedUser();
    const prisma = getPrisma();

    const link = await prisma.inviteLink.findFirst({
      where: { id: linkId, organizationId: orgId },
    });
    if (!link) throw new AppError(404, "Invite link not found.");

    const hierarchy = await resolveNodeHierarchy(
      orgId,
      link.scopeType,
      link.scopeId ?? orgId
    );
    await requireScopedPermission(user.id, orgId, "INVITE_MEMBERS", hierarchy);

    const body = updateLinkSchema.parse(await request.json());

    const updated = await prisma.inviteLink.update({
      where: { id: link.id },
      data: {
        ...(body.active !== undefined ? { active: body.active } : {}),
        ...(body.regenerate ? { token: generateRandomToken(18) } : {}),
        ...(body.expiresAt !== undefined
          ? { expiresAt: body.expiresAt ? new Date(body.expiresAt) : null }
          : {}),
        ...(body.maxUses !== undefined ? { maxUses: body.maxUses } : {}),
      },
      include: { role: { select: { id: true, name: true } } },
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: body.regenerate ? "INVITE_LINK_REGENERATED" : "INVITE_LINK_UPDATED",
      targetType: "InviteLink",
      targetId: link.id,
      metadata: body,
    });

    return NextResponse.json({ inviteLink: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
