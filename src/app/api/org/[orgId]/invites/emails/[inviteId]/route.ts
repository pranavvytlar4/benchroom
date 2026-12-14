import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { isPlatformOwnerEmail, OWNER_EMAIL } from "@/lib/rbac";
import { generateRandomToken } from "@/lib/tokens";
import { getAppBaseUrl, sendInviteEmail } from "@/server/email";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireScopedPermission,
  resolveNodeHierarchy,
  writeAuditLog,
} from "@/server/rbac";

const actionSchema = z.object({
  action: z.enum(["RESEND", "CANCEL"]),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ orgId: string; inviteId: string }> }
) {
  try {
    const { orgId, inviteId } = await context.params;
    const user = await requireAuthenticatedUser();
    const prisma = getPrisma();

    const invite = await prisma.emailInvite.findFirst({
      where: { id: inviteId, organizationId: orgId },
      include: {
        role: true,
        organization: { select: { name: true } },
      },
    });
    if (!invite) throw new AppError(404, "Email invite not found.");

    const hierarchy = await resolveNodeHierarchy(
      orgId,
      invite.scopeType,
      invite.scopeId ?? orgId
    );
    const actorCtx = await requireScopedPermission(
      user.id,
      orgId,
      "INVITE_MEMBERS",
      hierarchy
    );

    const { action } = actionSchema.parse(await request.json());

    if (action === "CANCEL") {
      if (invite.status === "ACCEPTED") {
        throw new AppError(400, "Accepted invites cannot be cancelled.");
      }
      const updated = await prisma.emailInvite.update({
        where: { id: invite.id },
        data: { status: "CANCELLED" },
      });
      await writeAuditLog({
        organizationId: orgId,
        actorUserId: user.id,
        action: "EMAIL_INVITE_CANCELLED",
        targetType: "EmailInvite",
        targetId: invite.id,
      });
      return NextResponse.json({ emailInvite: updated });
    }

    if (invite.status === "ACCEPTED") {
      throw new AppError(400, "This invite has already been accepted.");
    }
    if (
      invite.role.name === "Owner" &&
      !isPlatformOwnerEmail(invite.email)
    ) {
      throw new AppError(
        403,
        `The Owner role is reserved exclusively for ${OWNER_EMAIL}.`
      );
    }
    if (
      invite.role.name !== "Owner" &&
      isPlatformOwnerEmail(invite.email)
    ) {
      throw new AppError(
        403,
        `${OWNER_EMAIL} is permanently the Owner and cannot be invited with the "${invite.role.name}" role.`
      );
    }

    const token = generateRandomToken(20);
    const baseUrl = getAppBaseUrl(request);
    const lowerRole = invite.role.name.toLowerCase();
    const joinUrl = lowerRole.includes("faculty")
      ? `${baseUrl}/join/faculty/${token}`
      : lowerRole.includes("student")
        ? `${baseUrl}/join/student/${token}`
        : `${baseUrl}/join/${token}`;

    const delivery = await sendInviteEmail({
      to: invite.email,
      organizationName: invite.organization.name,
      roleName: invite.role.name,
      joinUrl,
      invitedByName: actorCtx.name || actorCtx.email,
    });

    const updated = await prisma.emailInvite.update({
      where: { id: invite.id },
      data: {
        token,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        status: delivery.ok ? "PENDING" : "FAILED",
        errorMessage: delivery.error ?? null,
      },
    });

    return NextResponse.json({ emailInvite: updated, emailDelivery: delivery });
  } catch (err) {
    return handleApiError(err);
  }
}
