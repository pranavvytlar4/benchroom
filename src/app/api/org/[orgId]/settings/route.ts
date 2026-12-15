import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import {
  isValidOrgBrandingUrl,
  resolveOrgBrandingDisplayUrl,
} from "@/lib/org-branding";
import { canDeleteOrganizationRecord } from "@/lib/rbac";
import { normalizeAllowedEmailDomains } from "@/lib/validators";
import { ACTIVE_ORG_COOKIE, parseOrgSettings } from "@/server/active-context";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  requireScopedPermission,
  writeAuditLog,
} from "@/server/rbac";

const updateSettingsSchema = z.object({
  name: z.string().trim().min(3).max(100).optional(),
  logoUrl: z.string().trim().max(500).nullable().optional(),
  bannerUrl: z.string().trim().max(500).nullable().optional(),
  allowedEmailDomains: z
    .union([z.array(z.string()), z.string()])
    .optional(),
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
      select: {
        id: true,
        name: true,
        slug: true,
        logoUrl: true,
        bannerUrl: true,
        settings: true,
      },
    });
    if (!org) throw new AppError(404, "Organization not found.");

    return NextResponse.json({
      organization: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        logoUrl: org.logoUrl,
        bannerUrl: org.bannerUrl,
        logoDisplayUrl: resolveOrgBrandingDisplayUrl(org.id, org.logoUrl, "logo"),
        bannerDisplayUrl: resolveOrgBrandingDisplayUrl(
          org.id,
          org.bannerUrl,
          "banner"
        ),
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
    if (!isValidOrgBrandingUrl(orgId, body.logoUrl)) {
      throw new AppError(
        400,
        "Invalid organization logo URL. Upload an image file or provide an http(s) image URL."
      );
    }
    if (!isValidOrgBrandingUrl(orgId, body.bannerUrl)) {
      throw new AppError(
        400,
        "Invalid organization banner URL. Upload an image file or provide an http(s) image URL."
      );
    }

    const prisma = getPrisma();
    const org = await prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new AppError(404, "Organization not found.");

    const current = parseOrgSettings(org.settings);
    const nextSettings = {
      allowedEmailDomains:
        body.allowedEmailDomains !== undefined
          ? normalizeAllowedEmailDomains(body.allowedEmailDomains)
          : current.allowedEmailDomains,
      inviteOnly: body.inviteOnly ?? current.inviteOnly,
      allowPublicShareLinks:
        body.allowPublicShareLinks ?? current.allowPublicShareLinks,
      defaultMaxTeamSize:
        body.defaultMaxTeamSize ?? current.defaultMaxTeamSize,
      maxUploadMb: body.maxUploadMb ?? current.maxUploadMb,
    };

    const nextLogoUrl =
      body.logoUrl !== undefined ? body.logoUrl?.trim() || null : undefined;
    const nextBannerUrl =
      body.bannerUrl !== undefined ? body.bannerUrl?.trim() || null : undefined;

    const updated = await prisma.organization.update({
      where: { id: orgId },
      data: {
        ...(body.name ? { name: body.name } : {}),
        ...(nextLogoUrl !== undefined ? { logoUrl: nextLogoUrl } : {}),
        ...(nextBannerUrl !== undefined ? { bannerUrl: nextBannerUrl } : {}),
        settings: nextSettings,
      },
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "ORG_SETTINGS_UPDATED",
      targetType: "Organization",
      targetId: orgId,
      metadata: {
        ...nextSettings,
        ...(nextLogoUrl !== undefined ? { logoUpdated: Boolean(nextLogoUrl) } : {}),
        ...(nextBannerUrl !== undefined
          ? { bannerUpdated: Boolean(nextBannerUrl) }
          : {}),
      },
    });

    return NextResponse.json({
      organization: {
        id: updated.id,
        name: updated.name,
        slug: updated.slug,
        logoUrl: updated.logoUrl,
        bannerUrl: updated.bannerUrl,
        logoDisplayUrl: resolveOrgBrandingDisplayUrl(
          updated.id,
          updated.logoUrl,
          "logo"
        ),
        bannerDisplayUrl: resolveOrgBrandingDisplayUrl(
          updated.id,
          updated.bannerUrl,
          "banner"
        ),
        settings: nextSettings,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();
    const memberCtx = await requireOrgMember(user.id, orgId);

    const prisma = getPrisma();
    const org = await prisma.organization.findUnique({
      where: { id: orgId },
      select: { id: true, name: true, ownerId: true },
    });
    if (!org) throw new AppError(404, "Organization not found.");

    if (
      !canDeleteOrganizationRecord({
        userId: user.id,
        orgOwnerId: org.ownerId,
        authority: memberCtx.authority,
      })
    ) {
      throw new AppError(
        403,
        "Only the organization owner or an organization-wide admin can delete this organization."
      );
    }

    const rawBody = (await request.json().catch(() => null)) as {
      confirmName?: unknown;
    } | null;
    if (
      rawBody &&
      typeof rawBody.confirmName === "string" &&
      rawBody.confirmName.trim() !== org.name
    ) {
      throw new AppError(
        400,
        "Confirmation name does not match the organization name."
      );
    }

    // Delete referencing rows bottom-up first because Membership -> Role uses onDelete: Restrict.
    await prisma.$transaction(async (tx) => {
      await tx.submissionReport.deleteMany({ where: { organizationId: orgId } });
      await tx.shareLink.deleteMany({ where: { organizationId: orgId } });
      await tx.projectComment.deleteMany({
        where: { project: { organizationId: orgId } },
      });
      await tx.projectMember.deleteMany({
        where: { project: { organizationId: orgId } },
      });
      await tx.project.deleteMany({ where: { organizationId: orgId } });
      await tx.schedule.deleteMany({ where: { organizationId: orgId } });
      await tx.contentVersion.deleteMany({
        where: { contentItem: { organizationId: orgId } },
      });
      await tx.contentItem.deleteMany({ where: { organizationId: orgId } });
      await tx.subjectFaculty.deleteMany({
        where: { subject: { organizationId: orgId } },
      });
      await tx.subject.deleteMany({ where: { organizationId: orgId } });
      await tx.memberSection.deleteMany({
        where: { membership: { organizationId: orgId } },
      });
      await tx.membership.deleteMany({ where: { organizationId: orgId } });
      await tx.inviteLink.deleteMany({ where: { organizationId: orgId } });
      await tx.emailInvite.deleteMany({ where: { organizationId: orgId } });
      await tx.rolePermission.deleteMany({
        where: { role: { organizationId: orgId } },
      });
      await tx.role.deleteMany({ where: { organizationId: orgId } });
      await tx.notification.deleteMany({ where: { organizationId: orgId } });
      await tx.auditLog.deleteMany({ where: { organizationId: orgId } });
      await tx.organization.delete({ where: { id: orgId } });
    });

    const nextMembership = await prisma.membership.findFirst({
      where: { userId: user.id, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
      select: { organizationId: true },
    });

    const cookieStore = await cookies();
    if (nextMembership) {
      cookieStore.set(ACTIVE_ORG_COOKIE, nextMembership.organizationId, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      });
    } else {
      cookieStore.delete(ACTIVE_ORG_COOKIE);
    }

    return NextResponse.json({
      ok: true,
      nextOrganizationId: nextMembership?.organizationId ?? null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
