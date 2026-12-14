import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBulkEmails } from "@/lib/email-parser";
import { getPrisma } from "@/lib/prisma";
import {
  isPlatformOwnerEmail,
  isSectionRestrictedStudentRole,
  OWNER_EMAIL,
} from "@/lib/rbac";
import { checkRateLimit } from "@/lib/rate-limit";
import { generateRandomToken } from "@/lib/tokens";
import {
  getAppBaseUrl,
  sendInviteEmail,
  summarizeEmailDeliveries,
  type EmailSendResult,
} from "@/server/email";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  requireScopedPermission,
  resolveNodeHierarchy,
  writeAuditLog,
} from "@/server/rbac";

const bulkInviteSchema = z.object({
  rawEmails: z.string().min(3),
  roleId: z.string().min(1),
  scopeType: z.enum(["ORG", "REGULATION", "DEPARTMENT", "BATCH", "YEAR", "SECTION"]),
  scopeId: z.string().nullable().optional(),
  customMessage: z.string().trim().max(500).optional(),
  expiresInDays: z.coerce.number().int().min(1).max(60).default(7),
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
    const invites = await prisma.emailInvite.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: "desc" },
      include: {
        role: { select: { id: true, name: true } },
        invitedBy: { select: { id: true, name: true, username: true } },
      },
    });

    const now = Date.now();
    const hydrated = invites.map((inv) => ({
      ...inv,
      effectiveStatus:
        inv.status === "PENDING" && inv.expiresAt.getTime() < now
          ? "EXPIRED"
          : inv.status,
    }));

    return NextResponse.json({ emailInvites: hydrated });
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

    const rate = checkRateLimit(`bulk-email:${user.id}`, 10, 60_000);
    if (!rate.allowed) {
      throw new AppError(
        429,
        `Invite batch rate limit reached. Retry in ${rate.retryAfterSeconds}s.`
      );
    }

    const body = bulkInviteSchema.parse(await request.json());
    if (body.scopeType !== "ORG" && !body.scopeId?.trim()) {
      throw new AppError(
        400,
        "Select a target section or switch Scope to Whole Organization."
      );
    }

    const hierarchy = await resolveNodeHierarchy(
      orgId,
      body.scopeType,
      body.scopeId ?? orgId
    );
    const actorCtx = await requireScopedPermission(
      user.id,
      orgId,
      "INVITE_MEMBERS",
      hierarchy
    );

    const parsed = parseBulkEmails(body.rawEmails);
    if (parsed.validEmails.length === 0) {
      throw new AppError(400, "No valid email addresses found in input.");
    }

    const prisma = getPrisma();
    const [org, role, sectionInfo, departmentInfo] = await Promise.all([
      prisma.organization.findUniqueOrThrow({
        where: { id: orgId },
        select: { name: true },
      }),
      prisma.role.findFirst({
        where: { id: body.roleId, organizationId: orgId },
      }),
      body.scopeType === "SECTION" && body.scopeId
        ? prisma.section.findFirst({
            where: {
              id: body.scopeId,
              archivedAt: null,
              year: {
                archivedAt: null,
                batch: {
                  archivedAt: null,
                  department: {
                    archivedAt: null,
                    regulation: { archivedAt: null, organizationId: orgId },
                  },
                },
              },
            },
            select: {
              name: true,
              year: {
                select: {
                  label: true,
                  batch: {
                    select: {
                      name: true,
                      department: {
                        select: {
                          code: true,
                          regulation: { select: { name: true } },
                        },
                      },
                    },
                  },
                },
              },
            },
          })
        : Promise.resolve(null),
      body.scopeType === "DEPARTMENT" && body.scopeId
        ? prisma.department.findFirst({
            where: {
              id: body.scopeId,
              archivedAt: null,
              regulation: { archivedAt: null, organizationId: orgId },
            },
            select: {
              code: true,
              regulation: { select: { name: true } },
            },
          })
        : Promise.resolve(null),
    ]);
    if (!role) throw new AppError(404, "Selected role not found.");
    if (body.scopeType === "SECTION" && !sectionInfo) {
      throw new AppError(404, "Target section not found in this organization.");
    }
    if (body.scopeType === "DEPARTMENT" && !departmentInfo) {
      throw new AppError(404, "Target department not found in this organization.");
    }
    if (
      isSectionRestrictedStudentRole(role.name) &&
      (body.scopeType !== "SECTION" || !body.scopeId?.trim() || !sectionInfo)
    ) {
      throw new AppError(
        400,
        "Student and CR email invites must target a specific Section."
      );
    }
    if (
      role.name === "Owner" &&
      parsed.validEmails.some((email) => !isPlatformOwnerEmail(email))
    ) {
      throw new AppError(
        403,
        `The Owner role can only be assigned to ${OWNER_EMAIL}.`
      );
    }

    const scopeSuffix = sectionInfo
      ? ` (${sectionInfo.year.batch.department.regulation.name} → ${sectionInfo.year.batch.department.code} → ${sectionInfo.year.batch.name} → ${sectionInfo.year.label} → ${sectionInfo.name})`
      : departmentInfo
        ? ` (${departmentInfo.regulation.name} → ${departmentInfo.code})`
        : "";
    const emailOrgLabel = `${org.name}${scopeSuffix}`;

    const baseUrl = getAppBaseUrl();
    const expiresAt = new Date(
      Date.now() + body.expiresInDays * 24 * 60 * 60 * 1000
    );

    await prisma.emailInvite.updateMany({
      where: {
        organizationId: orgId,
        email: { in: parsed.validEmails },
        status: { in: ["PENDING", "FAILED"] },
      },
      data: { status: "CANCELLED" },
    });

    const createdInvites = [];
    const deliveries: EmailSendResult[] = [];
    for (const email of parsed.validEmails) {
      const token = generateRandomToken(20);
      const rolePath = role.name.toLowerCase().includes("faculty")
        ? "faculty"
        : role.name.toLowerCase().includes("student")
          ? "student"
          : "invite";
      const joinUrl =
        rolePath === "invite"
          ? `${baseUrl}/join/${token}`
          : `${baseUrl}/join/${rolePath}/${token}`;

      const delivery = await sendInviteEmail({
        to: email,
        organizationName: emailOrgLabel,
        roleName: role.name,
        joinUrl,
        invitedByName: actorCtx.name || actorCtx.email,
        customMessage: body.customMessage,
      });
      deliveries.push(delivery);

      const record = await prisma.emailInvite.create({
        data: {
          organizationId: orgId,
          email,
          roleId: role.id,
          scopeType: body.scopeType,
          scopeId: body.scopeType === "ORG" ? orgId : (body.scopeId ?? null),
          token,
          status: delivery.ok ? "PENDING" : "FAILED",
          expiresAt,
          errorMessage: delivery.error ?? null,
          invitedById: user.id,
        },
        include: { role: { select: { id: true, name: true } } },
      });

      createdInvites.push(record);
    }

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "BULK_EMAIL_INVITES_SENT",
      targetType: "EmailInvite",
      targetId: orgId,
      metadata: {
        count: createdInvites.length,
        duplicateCount: parsed.duplicateCount,
        invalidCount: parsed.invalidEntries.length,
      },
    });

    return NextResponse.json(
      {
        created: createdInvites,
        summary: {
          sentCount: createdInvites.filter((i) => i.status === "PENDING").length,
          failedCount: createdInvites.filter((i) => i.status === "FAILED").length,
          duplicateCount: parsed.duplicateCount,
          invalidEntries: parsed.invalidEntries,
          emailDelivery: summarizeEmailDeliveries(deliveries),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
