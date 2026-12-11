import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { generateRandomToken } from "@/lib/tokens";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  writeAuditLog,
} from "@/server/rbac";

const updateShareSchema = z.object({
  revoked: z.boolean().optional(),
  regenerate: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ linkId: string }> }
) {
  try {
    const { linkId } = await context.params;
    const user = await requireAuthenticatedUser();
    const prisma = getPrisma();

    const link = await prisma.shareLink.findUnique({ where: { id: linkId } });
    if (!link) throw new AppError(404, "Share link not found.");

    const memberCtx = await requireOrgMember(user.id, link.organizationId);
    const isAdmin = memberCtx.authority.permissions.includes("MANAGE_ROLES");
    if (link.createdById !== user.id && !isAdmin) {
      throw new AppError(403, "Only the link owner or Admin can modify it.");
    }

    const body = updateShareSchema.parse(await request.json());
    const updated = await prisma.shareLink.update({
      where: { id: link.id },
      data: {
        ...(body.revoked !== undefined ? { revoked: body.revoked } : {}),
        ...(body.regenerate
          ? { token: generateRandomToken(18), revoked: false }
          : {}),
      },
    });

    await writeAuditLog({
      organizationId: link.organizationId,
      actorUserId: user.id,
      action: body.regenerate ? "SHARE_LINK_REGENERATED" : "SHARE_LINK_UPDATED",
      targetType: "ShareLink",
      targetId: link.id,
      metadata: body,
    });

    return NextResponse.json({
      shareLink: {
        ...updated,
        hasPassword: Boolean(updated.passwordHash),
        passwordHash: undefined,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
