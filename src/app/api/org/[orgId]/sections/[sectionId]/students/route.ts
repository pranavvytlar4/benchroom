import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBulkEmails } from "@/lib/email-parser";
import { getPrisma } from "@/lib/prisma";
import {
  hasScopedPermission,
  isPlatformOwnerEmail,
  isSectionRestrictedStudentRole,
  type ScopeHierarchy,
} from "@/lib/rbac";
import { generateRandomToken } from "@/lib/tokens";
import { isEmailAllowedForOrg } from "@/lib/validators";
import { parseOrgSettings } from "@/server/active-context";
import {
  getAppBaseUrl,
  sendInviteEmail,
  sendSectionAddedEmail,
  summarizeEmailDeliveries,
  type EmailSendResult,
} from "@/server/email";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  resolveNodeHierarchy,
  writeAuditLog,
  type ResolvedMemberContext,
} from "@/server/rbac";

const addSectionStudentsSchema = z.object({
  rawEmails: z
    .string()
    .trim()
    .min(3, "Enter at least one student email address.")
    .max(12000),
});

const removeSectionStudentSchema = z
  .object({
    inviteId: z.string().min(1).optional(),
    membershipId: z.string().min(1).optional(),
  })
  .refine((data) => Boolean(data.inviteId || data.membershipId), {
    message: "Specify an inviteId or membershipId to remove.",
  });

function sanitizeUsernameBase(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 16);

  return cleaned.length >= 3 ? cleaned : `student_${cleaned || "user"}`.slice(0, 16);
}

async function authorizeSectionAccess(
  userId: string,
  orgId: string,
  sectionId: string,
  mode: "read" | "write"
): Promise<{
  member: ResolvedMemberContext;
  hierarchy: ScopeHierarchy;
  sectionMeta: {
    id: string;
    name: string;
    pathLabel: string;
    organizationName: string;
    organizationOwnerId: string;
    allowedEmailDomains: string[];
  };
}> {
  const hierarchy = await resolveNodeHierarchy(orgId, "SECTION", sectionId);
  const member = await requireOrgMember(userId, orgId);

  const canWrite =
    hasScopedPermission(member.authority, "INVITE_MEMBERS", hierarchy) ||
    hasScopedPermission(member.authority, "MANAGE_MEMBERS", hierarchy) ||
    hasScopedPermission(member.authority, "MANAGE_STRUCTURE", hierarchy);

  if (mode === "write" && !canWrite) {
    throw new AppError(
      403,
      "You do not have permission to manage allowed student emails for this section."
    );
  }

  if (mode === "read" && !canWrite) {
    throw new AppError(
      403,
      "You do not have permission to view this section's email allowlist."
    );
  }

  const prisma = getPrisma();
  const section = await prisma.section.findFirst({
    where: {
      id: sectionId,
      archivedAt: null,
      year: {
        archivedAt: null,
        batch: {
          archivedAt: null,
          department: {
            archivedAt: null,
            regulation: {
              archivedAt: null,
              organizationId: orgId,
            },
          },
        },
      },
    },
    select: {
      id: true,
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
                  regulation: {
                    select: {
                      name: true,
                      organization: {
                        select: {
                          name: true,
                          ownerId: true,
                          settings: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!section) {
    throw new AppError(404, "Section not found or archived.");
  }

  const org = section.year.batch.department.regulation.organization;
  const settings = parseOrgSettings(org.settings);
  const pathLabel = `${section.year.batch.department.regulation.name} → ${section.year.batch.department.code} → ${section.year.batch.name} → ${section.year.label} → ${section.name}`;

  return {
    member,
    hierarchy,
    sectionMeta: {
      id: section.id,
      name: section.name,
      pathLabel,
      organizationName: org.name,
      organizationOwnerId: org.ownerId,
      allowedEmailDomains: settings.allowedEmailDomains,
    },
  };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ orgId: string; sectionId: string }> }
) {
  try {
    const { orgId, sectionId } = await context.params;
    const authUser = await requireAuthenticatedUser();
    const { sectionMeta } = await authorizeSectionAccess(
      authUser.id,
      orgId,
      sectionId,
      "read"
    );

    const prisma = getPrisma();
    const [pendingInvites, studentMemberships] = await Promise.all([
      prisma.emailInvite.findMany({
        where: {
          organizationId: orgId,
          scopeType: "SECTION",
          scopeId: sectionId,
          status: { in: ["PENDING", "FAILED"] },
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          token: true,
          email: true,
          status: true,
          expiresAt: true,
          createdAt: true,
          role: { select: { name: true } },
        },
      }),
      prisma.membership.findMany({
        where: {
          organizationId: orgId,
          status: "ACTIVE",
          role: { name: { in: ["Student", "CR"] } },
          OR: [
            { sectionId },
            { memberSections: { some: { sectionId } } },
          ],
        },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          rollNumber: true,
          createdAt: true,
          role: { select: { name: true } },
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              username: true,
              photoUrl: true,
            },
          },
        },
      }),
    ]);

    return NextResponse.json({
      section: {
        id: sectionMeta.id,
        name: sectionMeta.name,
        pathLabel: sectionMeta.pathLabel,
      },
      pendingInvites: pendingInvites.map((inv) => ({
        id: inv.id,
        email: inv.email,
        status: inv.status,
        expiresAt: inv.expiresAt,
        createdAt: inv.createdAt,
        roleName: inv.role.name,
        joinPath: `/join/student/${inv.token}`,
      })),
      students: studentMemberships.map((m) => ({
        membershipId: m.id,
        userId: m.user.id,
        name: m.user.name,
        email: m.user.email,
        username: m.user.username,
        photoUrl: m.user.photoUrl,
        rollNumber: m.rollNumber,
        roleName: m.role.name,
        createdAt: m.createdAt,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ orgId: string; sectionId: string }> }
) {
  try {
    const { orgId, sectionId } = await context.params;
    const authUser = await requireAuthenticatedUser();
    const { member, sectionMeta } = await authorizeSectionAccess(
      authUser.id,
      orgId,
      sectionId,
      "write"
    );

    const json = await request.json();
    const { rawEmails } = addSectionStudentsSchema.parse(json);
    const parsed = parseBulkEmails(rawEmails);

    if (parsed.validEmails.length === 0) {
      throw new AppError(
        400,
        parsed.invalidEntries.length > 0
          ? `No valid emails found (${parsed.invalidEntries.slice(0, 3).join(", ")}).`
          : "Enter at least one valid email address."
      );
    }

    if (parsed.validEmails.length > 100) {
      throw new AppError(400, "Add at most 100 student emails at a time.");
    }

    const prisma = getPrisma();
    const studentRole = await prisma.role.findFirst({
      where: { organizationId: orgId, name: "Student" },
      select: { id: true, name: true },
    });

    if (!studentRole) {
      throw new AppError(404, "Student role not found for this organization.");
    }

    const skippedDomain: string[] = [];
    const skippedStaff: string[] = [];
    const pendingEmails: string[] = [];
    const enrolledImmediately: string[] = [];
    const alreadyInSection: string[] = [];
    const deliveryResults: EmailSendResult[] = [];

    const appBaseUrl = getAppBaseUrl(request);
    const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);

    for (const email of parsed.validEmails) {
      if (isPlatformOwnerEmail(email)) {
        skippedStaff.push(email);
        continue;
      }
      if (!isEmailAllowedForOrg(email, sectionMeta.allowedEmailDomains)) {
        skippedDomain.push(email);
        continue;
      }

      const existingUser = await prisma.user.findFirst({
        where: { email: { equals: email, mode: "insensitive" } },
        select: {
          id: true,
          name: true,
          email: true,
          username: true,
          onboardingCompleted: true,
        },
      });

      if (existingUser) {
        const existingMembership = await prisma.membership.findUnique({
          where: {
            userId_organizationId: {
              userId: existingUser.id,
              organizationId: orgId,
            },
          },
          select: {
            id: true,
            status: true,
            sectionId: true,
            role: { select: { name: true } },
            memberSections: { select: { sectionId: true } },
          },
        });

        if (
          existingMembership &&
          existingMembership.status === "ACTIVE" &&
          existingMembership.role.name !== "Student"
        ) {
          skippedStaff.push(email);
          continue;
        }

        const alreadyLinked =
          existingMembership?.status === "ACTIVE" &&
          (existingMembership.sectionId === sectionId ||
            existingMembership.memberSections.some((ms) => ms.sectionId === sectionId));

        if (alreadyLinked) {
          alreadyInSection.push(email);
          continue;
        }

        await prisma.$transaction(async (tx) => {
          const membership = await tx.membership.upsert({
            where: {
              userId_organizationId: {
                userId: existingUser.id,
                organizationId: orgId,
              },
            },
            update: {
              roleId: studentRole.id,
              scopeType: "SECTION",
              scopeId: existingMembership?.sectionId ?? sectionId,
              sectionId: existingMembership?.sectionId ?? sectionId,
              status: "ACTIVE",
            },
            create: {
              userId: existingUser.id,
              organizationId: orgId,
              roleId: studentRole.id,
              scopeType: "SECTION",
              scopeId: sectionId,
              sectionId,
              status: "ACTIVE",
            },
          });

          await tx.memberSection.upsert({
            where: {
              membershipId_sectionId: {
                membershipId: membership.id,
                sectionId,
              },
            },
            update: {},
            create: {
              membershipId: membership.id,
              sectionId,
            },
          });

          await tx.emailInvite.updateMany({
            where: {
              organizationId: orgId,
              email: { equals: email, mode: "insensitive" },
              scopeType: "SECTION",
              scopeId: sectionId,
              status: { in: ["PENDING", "FAILED"] },
            },
            data: { status: "ACCEPTED" },
          });

          if (!existingUser.username || !existingUser.onboardingCompleted) {
            let username = existingUser.username;
            if (!username) {
              const base = sanitizeUsernameBase(
                existingUser.name || existingUser.email.split("@")[0] || "student"
              );
              for (let i = 0; i < 25; i += 1) {
                const suffix = i === 0 ? "" : String(i + 1);
                const candidate = `${base.slice(0, 20 - suffix.length)}${suffix}`;
                const clash = await tx.user.findFirst({
                  where: { username: candidate, NOT: { id: existingUser.id } },
                  select: { id: true },
                });
                if (!clash) {
                  username = candidate;
                  break;
                }
              }
              if (!username) {
                username = `u_${existingUser.id.slice(-10).toLowerCase()}`;
              }
            }

            await tx.user.update({
              where: { id: existingUser.id },
              data: {
                username,
                onboardingCompleted: true,
              },
            });
          }
        });

        enrolledImmediately.push(email);
        const addedDelivery = await sendSectionAddedEmail({
          to: existingUser.email,
          studentName: existingUser.name,
          organizationName: sectionMeta.organizationName,
          sectionPath: sectionMeta.pathLabel,
          openUrl: `${appBaseUrl}/subjects?sectionId=${sectionId}`,
          addedByName: member.name || member.email,
        });
        deliveryResults.push(addedDelivery);
        continue;
      }

      // User has not logged in yet: record/refresh a section-scoped allowlist invite.
      await prisma.emailInvite.updateMany({
        where: {
          organizationId: orgId,
          email: { equals: email, mode: "insensitive" },
          scopeType: "SECTION",
          scopeId: sectionId,
          status: { in: ["PENDING", "FAILED"] },
        },
        data: { status: "CANCELLED" },
      });

      const token = generateRandomToken(20);
      const delivery = await sendInviteEmail({
        to: email,
        organizationName: `${sectionMeta.organizationName} (${sectionMeta.pathLabel})`,
        roleName: studentRole.name,
        joinUrl: `${appBaseUrl}/join/${token}`,
        invitedByName: member.name || member.email,
      });
      deliveryResults.push(delivery);

      await prisma.emailInvite.create({
        data: {
          organizationId: orgId,
          email,
          roleId: studentRole.id,
          scopeType: "SECTION",
          scopeId: sectionId,
          token,
          status: delivery.ok ? "PENDING" : "FAILED",
          expiresAt,
          errorMessage: delivery.error ?? null,
          invitedById: member.userId,
        },
      });

      pendingEmails.push(email);
    }

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: member.userId,
      action: "SECTION_STUDENT_EMAILS_ADDED",
      targetType: "Section",
      targetId: sectionId,
      metadata: {
        sectionPath: sectionMeta.pathLabel,
        enrolledImmediatelyCount: enrolledImmediately.length,
        pendingCount: pendingEmails.length,
        alreadyInSectionCount: alreadyInSection.length,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        enrolledImmediately,
        pendingEmails,
        alreadyInSection,
        invalidEntries: parsed.invalidEntries,
        skippedDomain,
        allowedEmailDomains: sectionMeta.allowedEmailDomains,
        skippedStaff,
        emailDelivery: summarizeEmailDeliveries(deliveryResults),
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ orgId: string; sectionId: string }> }
) {
  try {
    const { orgId, sectionId } = await context.params;
    const authUser = await requireAuthenticatedUser();
    const { member, sectionMeta } = await authorizeSectionAccess(
      authUser.id,
      orgId,
      sectionId,
      "write"
    );

    const json = await request.json();
    const { inviteId, membershipId } = removeSectionStudentSchema.parse(json);
    const prisma = getPrisma();

    if (inviteId) {
      const updated = await prisma.emailInvite.updateMany({
        where: {
          id: inviteId,
          organizationId: orgId,
          scopeType: "SECTION",
          scopeId: sectionId,
          status: { in: ["PENDING", "FAILED"] },
        },
        data: { status: "CANCELLED" },
      });

      if (updated.count === 0) {
        throw new AppError(404, "Allowed student email invite not found.");
      }

      await writeAuditLog({
        organizationId: orgId,
        actorUserId: member.userId,
        action: "SECTION_STUDENT_INVITE_REMOVED",
        targetType: "EmailInvite",
        targetId: inviteId,
        metadata: { sectionId },
      });

      return NextResponse.json({ ok: true, removedInviteId: inviteId });
    }

    if (membershipId) {
      const target = await prisma.membership.findFirst({
        where: {
          id: membershipId,
          organizationId: orgId,
        },
        select: {
          id: true,
          userId: true,
          sectionId: true,
          user: { select: { email: true } },
          role: { select: { name: true } },
        },
      });

      if (!target) {
        throw new AppError(404, "Student membership not found.");
      }
      if (
        target.userId === sectionMeta.organizationOwnerId ||
        isPlatformOwnerEmail(target.user.email) ||
        !isSectionRestrictedStudentRole(target.role.name)
      ) {
        throw new AppError(400, "Only Student and CR memberships can be removed here.");
      }

      await prisma.$transaction(async (tx) => {
        await tx.memberSection.deleteMany({
          where: {
            membershipId: target.id,
            sectionId,
          },
        });

        const remainingSections = await tx.memberSection.findMany({
          where: { membershipId: target.id },
          select: { sectionId: true },
          orderBy: { sectionId: "asc" },
        });

        if (remainingSections.length > 0) {
          const nextSectionId =
            target.sectionId && target.sectionId !== sectionId
              ? target.sectionId
              : remainingSections[0].sectionId;

          await tx.membership.update({
            where: { id: target.id },
            data: {
              sectionId: nextSectionId,
              scopeType: "SECTION",
              scopeId: nextSectionId,
            },
          });
        } else {
          await tx.membership.update({
            where: { id: target.id },
            data: {
              sectionId: null,
              scopeId: null,
              status: "SUSPENDED",
            },
          });

          const otherActiveCount = await tx.membership.count({
            where: {
              userId: target.userId,
              status: "ACTIVE",
              NOT: { id: target.id },
            },
          });

          if (otherActiveCount === 0) {
            await tx.user.update({
              where: { id: target.userId },
              data: { onboardingCompleted: false },
            });
          }
        }
      });

      await writeAuditLog({
        organizationId: orgId,
        actorUserId: member.userId,
        action: "SECTION_STUDENT_REMOVED",
        targetType: "Membership",
        targetId: membershipId,
        metadata: { sectionId },
      });

      return NextResponse.json({ ok: true, removedMembershipId: membershipId });
    }

    throw new AppError(400, "Nothing specified to remove.");
  } catch (err) {
    return handleApiError(err);
  }
}
