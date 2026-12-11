import { NextResponse } from "next/server";
import { z } from "zod";
import { hasScopedPermission } from "@/lib/rbac";
import { getPrisma } from "@/lib/prisma";
import { generateRandomToken, hashSharePassword } from "@/lib/tokens";
import { parseOrgSettings } from "@/server/active-context";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  writeAuditLog,
} from "@/server/rbac";

const createShareSchema = z.object({
  targetType: z.enum(["NOTE", "DOCUMENT", "PPT", "SCHEDULE", "PROJECT"]),
  targetId: z.string().min(1),
  audience: z.enum(["ORG_MEMBERS", "ANYONE_WITH_LINK"]).default("ORG_MEMBERS"),
  accessLevel: z
    .enum(["VIEW_ONLY", "VIEW_AND_DOWNLOAD"])
    .default("VIEW_AND_DOWNLOAD"),
  expiresAt: z.string().datetime().nullable().optional(),
  password: z.string().trim().min(4).max(64).nullable().optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();
    await requireOrgMember(user.id, orgId);

    const url = new URL(request.url);
    const targetId = url.searchParams.get("targetId")?.trim();

    const prisma = getPrisma();
    const links = await prisma.shareLink.findMany({
      where: {
        organizationId: orgId,
        createdById: user.id,
        ...(targetId
          ? {
              OR: [
                { contentItemId: targetId },
                { scheduleId: targetId },
                { projectId: targetId },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        targetType: true,
        contentItemId: true,
        scheduleId: true,
        projectId: true,
        token: true,
        audience: true,
        accessLevel: true,
        expiresAt: true,
        revoked: true,
        viewCount: true,
        passwordHash: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      shareLinks: links.map((l) => ({
        ...l,
        hasPassword: Boolean(l.passwordHash),
        passwordHash: undefined,
      })),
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
    const memberCtx = await requireOrgMember(user.id, orgId);
    const body = createShareSchema.parse(await request.json());

    const prisma = getPrisma();
    const org = await prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      select: { settings: true },
    });
    const settings = parseOrgSettings(org.settings);

    if (
      body.audience === "ANYONE_WITH_LINK" &&
      !settings.allowPublicShareLinks
    ) {
      throw new AppError(
        403,
        "Public 'Anyone with the link' sharing is disabled by the organization admin."
      );
    }

    let ownerId = "";
    let hierarchy = { organizationId: orgId } as {
      organizationId: string;
      regulationId?: string | null;
      departmentId?: string | null;
      batchId?: string | null;
      yearId?: string | null;
      sectionId?: string | null;
    };

    if (
      body.targetType === "NOTE" ||
      body.targetType === "DOCUMENT" ||
      body.targetType === "PPT"
    ) {
      const item = await prisma.contentItem.findFirst({
        where: { id: body.targetId, organizationId: orgId, archivedAt: null },
      });
      if (!item) throw new AppError(404, "Content item not found.");
      ownerId = item.uploaderId;
      hierarchy = {
        organizationId: orgId,
        regulationId: item.regulationId,
        departmentId: item.departmentId,
        batchId: item.batchId,
        yearId: item.yearId,
        sectionId: item.sectionId,
      };
    } else if (body.targetType === "SCHEDULE") {
      const schedule = await prisma.schedule.findFirst({
        where: { id: body.targetId, organizationId: orgId, archivedAt: null },
      });
      if (!schedule) throw new AppError(404, "Schedule not found.");
      ownerId = schedule.createdById;
      hierarchy = {
        organizationId: orgId,
        regulationId: schedule.regulationId,
        departmentId: schedule.departmentId,
        batchId: schedule.batchId,
        yearId: schedule.yearId,
        sectionId: schedule.sectionId,
      };
    } else {
      const project = await prisma.project.findFirst({
        where: { id: body.targetId, organizationId: orgId, archivedAt: null },
        include: { members: { where: { status: "ACCEPTED" } } },
      });
      if (!project) throw new AppError(404, "Project not found.");
      const isTeamMember = project.members.some((m) => m.userId === user.id);
      ownerId = isTeamMember ? user.id : project.createdById;
      hierarchy = {
        organizationId: orgId,
        sectionId: project.sectionId,
      };
    }

    const canCreate =
      hasScopedPermission(
        memberCtx.authority,
        "CREATE_SHARE_LINKS",
        hierarchy
      ) &&
      (memberCtx.roleName !== "Student" || ownerId === user.id);

    if (!canCreate) {
      throw new AppError(
        403,
        "Students can create share links only for their own items."
      );
    }

    const link = await prisma.shareLink.create({
      data: {
        organizationId: orgId,
        targetType: body.targetType,
        contentItemId:
          body.targetType === "NOTE" ||
          body.targetType === "DOCUMENT" ||
          body.targetType === "PPT"
            ? body.targetId
            : null,
        scheduleId: body.targetType === "SCHEDULE" ? body.targetId : null,
        projectId: body.targetType === "PROJECT" ? body.targetId : null,
        token: generateRandomToken(18),
        audience: body.audience,
        accessLevel: body.accessLevel,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        passwordHash: body.password ? hashSharePassword(body.password) : null,
        createdById: user.id,
      },
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "SHARE_LINK_CREATED",
      targetType: body.targetType,
      targetId: body.targetId,
      metadata: {
        audience: link.audience,
        accessLevel: link.accessLevel,
      },
    });

    return NextResponse.json(
      {
        shareLink: {
          ...link,
          hasPassword: Boolean(link.passwordHash),
          passwordHash: undefined,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
