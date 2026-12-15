import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBulkEmails } from "@/lib/email-parser";
import { getPrisma } from "@/lib/prisma";
import {
  hasScopedPermission,
  isFacultyOrStaffRole,
  isPlatformOwnerEmail,
  pickPrimaryDepartmentRole,
  type ScopeHierarchy,
} from "@/lib/rbac";
import { generateRandomToken } from "@/lib/tokens";
import { isEmailAllowedForOrg } from "@/lib/validators";
import { parseOrgSettings } from "@/server/active-context";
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
  resolveNodeHierarchy,
  writeAuditLog,
  type ResolvedMemberContext,
} from "@/server/rbac";

const addDepartmentFacultySchema = z.object({
  rawEmails: z
    .string()
    .trim()
    .min(3, "Enter at least one faculty email address.")
    .max(12000),
  roleName: z
    .enum(["Faculty", "HOD", "Class Teacher", "Coordinator"])
    .optional()
    .default("Faculty"),
  extraDepartmentIds: z.array(z.string().min(1)).optional().default([]),
});

const updateDepartmentFacultyRoleSchema = z.object({
  membershipId: z.string().min(1),
  roleName: z.enum(["Faculty", "HOD", "Class Teacher", "Coordinator"]),
});

const removeDepartmentFacultySchema = z
  .object({
    inviteId: z.string().min(1).optional(),
    membershipId: z.string().min(1).optional(),
  })
  .refine((data) => Boolean(data.inviteId || data.membershipId), {
    message: "Specify an inviteId or membershipId to remove.",
  });

const PROTECTED_ORG_ROLES = new Set([
  "Owner",
  "Admin",
  "Director",
  "Dean",
  "Principal / Dean",
]);

function sanitizeUsernameBase(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 16);

  return cleaned.length >= 3 ? cleaned : `faculty_${cleaned || "user"}`.slice(0, 16);
}

async function authorizeDepartmentAccess(
  userId: string,
  orgId: string,
  departmentId: string
): Promise<{
  member: ResolvedMemberContext;
  hierarchy: ScopeHierarchy;
  canManageRoles: boolean;
  departmentMeta: {
    id: string;
    code: string;
    name: string;
    pathLabel: string;
    organizationName: string;
    organizationOwnerId: string;
    allowedEmailDomains: string[];
  };
}> {
  const hierarchy = await resolveNodeHierarchy(
    orgId,
    "DEPARTMENT",
    departmentId
  );
  const member = await requireOrgMember(userId, orgId);

  const canManageRoles =
    hasScopedPermission(member.authority, "MANAGE_MEMBERS", hierarchy) ||
    hasScopedPermission(member.authority, "MANAGE_STRUCTURE", hierarchy);
  const canManage =
    canManageRoles ||
    hasScopedPermission(member.authority, "INVITE_MEMBERS", hierarchy);

  if (!canManage) {
    throw new AppError(
      403,
      "You do not have permission to manage faculty in this department."
    );
  }

  const prisma = getPrisma();
  const department = await prisma.department.findFirst({
    where: {
      id: departmentId,
      archivedAt: null,
      regulation: {
        archivedAt: null,
        organizationId: orgId,
      },
    },
    select: {
      id: true,
      code: true,
      name: true,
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
  });

  if (!department) {
    throw new AppError(404, "Department not found or archived.");
  }

  const org = department.regulation.organization;
  const settings = parseOrgSettings(org.settings);
  const pathLabel = `${department.regulation.name} → ${department.code} (${department.name})`;

  return {
    member,
    hierarchy,
    canManageRoles,
    departmentMeta: {
      id: department.id,
      code: department.code,
      name: department.name,
      pathLabel,
      organizationName: org.name,
      organizationOwnerId: org.ownerId,
      allowedEmailDomains: settings.allowedEmailDomains,
    },
  };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ orgId: string; departmentId: string }> }
) {
  try {
    const { orgId, departmentId } = await context.params;
    const authUser = await requireAuthenticatedUser();
    const { canManageRoles, departmentMeta } = await authorizeDepartmentAccess(
      authUser.id,
      orgId,
      departmentId
    );

    const prisma = getPrisma();
    const [pendingInvites, memberships] = await Promise.all([
      prisma.emailInvite.findMany({
        where: {
          organizationId: orgId,
          scopeType: "DEPARTMENT",
          scopeId: departmentId,
          status: { in: ["PENDING", "FAILED"] },
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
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
          OR: [
            { scopeType: "DEPARTMENT", scopeId: departmentId },
            { memberDepartments: { some: { departmentId } } },
            { section: { year: { batch: { departmentId } } } },
            {
              memberSections: {
                some: { section: { year: { batch: { departmentId } } } },
              },
            },
          ],
        },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          scopeType: true,
          employeeId: true,
          createdAt: true,
          role: {
            select: {
              id: true,
              name: true,
              permissions: { select: { permissionKey: true } },
            },
          },
          memberDepartments: {
            where: { departmentId },
            select: {
              departmentId: true,
              roleId: true,
              role: {
                select: {
                  id: true,
                  name: true,
                  permissions: { select: { permissionKey: true } },
                },
              },
            },
          },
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

    const faculty = memberships.filter((m) => {
      const deptEntry = m.memberDepartments.find(
        (md) => md.departmentId === departmentId
      );
      const effectiveRole = deptEntry?.role ?? m.role;
      return (
        isFacultyOrStaffRole(
          m.role.name,
          m.role.permissions.map((p) => p.permissionKey)
        ) ||
        isFacultyOrStaffRole(
          effectiveRole.name,
          effectiveRole.permissions.map((p) => p.permissionKey)
        )
      );
    });

    return NextResponse.json({
      canManageRoles,
      department: {
        id: departmentMeta.id,
        code: departmentMeta.code,
        name: departmentMeta.name,
        pathLabel: departmentMeta.pathLabel,
      },
      pendingInvites: pendingInvites.map((inv) => ({
        id: inv.id,
        email: inv.email,
        status: inv.status,
        expiresAt: inv.expiresAt.toISOString(),
        createdAt: inv.createdAt.toISOString(),
        roleName: inv.role.name,
      })),
      faculty: faculty.map((m) => {
        const deptEntry = m.memberDepartments.find(
          (md) => md.departmentId === departmentId
        );
        const deptRole = deptEntry?.role ?? m.role;
        return {
          membershipId: m.id,
          userId: m.user.id,
          name: m.user.name,
          email: m.user.email,
          username: m.user.username,
          photoUrl: m.user.photoUrl,
          employeeId: m.employeeId,
          roleId: deptRole.id,
          roleName: deptRole.name,
          scopeType: m.scopeType,
          createdAt: m.createdAt.toISOString(),
        };
      }),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ orgId: string; departmentId: string }> }
) {
  try {
    const { orgId, departmentId } = await context.params;
    const authUser = await requireAuthenticatedUser();
    const { member, canManageRoles, departmentMeta } =
      await authorizeDepartmentAccess(authUser.id, orgId, departmentId);

    const body = addDepartmentFacultySchema.parse(await request.json());
    if (body.roleName !== "Faculty" && !canManageRoles) {
      throw new AppError(
        403,
        "Only HOD or Admin can assign HOD, Class Teacher, or Coordinator roles in a department."
      );
    }
    const targetDepartmentIds = Array.from(
      new Set([departmentId, ...(body.extraDepartmentIds ?? [])].filter(Boolean))
    );
    const targetDepartmentsMeta = new Map<
      string,
      { id: string; code: string; name: string; pathLabel: string }
    >([[departmentId, departmentMeta]]);

    for (const extraDeptId of targetDepartmentIds) {
      if (extraDeptId === departmentId) continue;
      const extraCtx = await authorizeDepartmentAccess(
        authUser.id,
        orgId,
        extraDeptId
      );
      if (body.roleName !== "Faculty" && !extraCtx.canManageRoles) {
        throw new AppError(
          403,
          "Only HOD or Admin can assign HOD, Class Teacher, or Coordinator roles across selected departments."
        );
      }
      targetDepartmentsMeta.set(extraDeptId, extraCtx.departmentMeta);
    }

    const parsed = parseBulkEmails(body.rawEmails);
    if (parsed.validEmails.length === 0) {
      throw new AppError(
        400,
        "No valid email addresses found in input. Paste comma, space, or line-separated emails."
      );
    }

    const prisma = getPrisma();
    const targetRole = await prisma.role.findFirst({
      where: { organizationId: orgId, name: body.roleName },
      select: { id: true, name: true, sortOrder: true },
    });
    if (!targetRole) {
      throw new AppError(
        500,
        `${body.roleName} role not found in organization.`
      );
    }

    const appBaseUrl = getAppBaseUrl(request);
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

    const addedImmediately: string[] = [];
    const pendingEmails: string[] = [];
    const alreadyInDepartment: string[] = [];
    const skippedDomain: string[] = [];
    const skippedProtected: string[] = [];
    const deliveryResults: EmailSendResult[] = [];

    for (const email of parsed.validEmails) {
      if (isPlatformOwnerEmail(email)) {
        skippedProtected.push(email);
        continue;
      }
      if (!isEmailAllowedForOrg(email, departmentMeta.allowedEmailDomains)) {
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
            scopeType: true,
            scopeId: true,
            roleId: true,
            role: { select: { id: true, name: true, sortOrder: true } },
            memberDepartments: {
              select: {
                departmentId: true,
                roleId: true,
                role: { select: { id: true, name: true, sortOrder: true } },
              },
            },
          },
        });

        if (
          existingMembership &&
          existingMembership.status === "ACTIVE" &&
          PROTECTED_ORG_ROLES.has(existingMembership.role.name)
        ) {
          skippedProtected.push(email);
          continue;
        }

        const existingDeptRoleMap = new Map<
          string,
          { id: string; name: string; sortOrder: number }
        >();
        if (
          existingMembership?.status === "ACTIVE" &&
          existingMembership.scopeType === "DEPARTMENT"
        ) {
          if (existingMembership.scopeId) {
            existingDeptRoleMap.set(
              existingMembership.scopeId,
              existingMembership.role
            );
          }
          for (const md of existingMembership.memberDepartments) {
            existingDeptRoleMap.set(
              md.departmentId,
              md.role ?? existingMembership.role
            );
          }
        }

        const needsAssignmentOrRoleUpdate = targetDepartmentIds.some((deptId) => {
          const current = existingDeptRoleMap.get(deptId);
          return !current || current.id !== targetRole.id;
        });

        if (
          existingMembership &&
          existingMembership.status === "ACTIVE" &&
          existingMembership.scopeType === "DEPARTMENT" &&
          !needsAssignmentOrRoleUpdate
        ) {
          alreadyInDepartment.push(email);
          continue;
        }

        const keepExistingDeptPrimary = Boolean(
          existingMembership &&
            existingMembership.status === "ACTIVE" &&
            existingMembership.scopeType === "DEPARTMENT" &&
            existingMembership.scopeId
        );
        const primaryDeptId = keepExistingDeptPrimary
          ? existingMembership!.scopeId!
          : departmentId;

        const mergedDeptRoles = new Map(existingDeptRoleMap);
        for (const deptId of targetDepartmentIds) {
          mergedDeptRoles.set(deptId, targetRole);
        }
        const resolvedPrimaryRole = pickPrimaryDepartmentRole(
          Array.from(mergedDeptRoles.values()),
          targetRole
        );

        await prisma.$transaction(async (tx) => {
          const membership = await tx.membership.upsert({
            where: {
              userId_organizationId: {
                userId: existingUser.id,
                organizationId: orgId,
              },
            },
            update: {
              roleId: resolvedPrimaryRole.id,
              scopeType: "DEPARTMENT",
              scopeId: primaryDeptId,
              sectionId: null,
              status: "ACTIVE",
            },
            create: {
              userId: existingUser.id,
              organizationId: orgId,
              roleId: resolvedPrimaryRole.id,
              scopeType: "DEPARTMENT",
              scopeId: primaryDeptId,
              sectionId: null,
              status: "ACTIVE",
            },
          });

          for (const [deptId, deptRole] of mergedDeptRoles.entries()) {
            await tx.memberDepartment.upsert({
              where: {
                membershipId_departmentId: {
                  membershipId: membership.id,
                  departmentId: deptId,
                },
              },
              update: { roleId: deptRole.id },
              create: {
                membershipId: membership.id,
                departmentId: deptId,
                roleId: deptRole.id,
              },
            });
          }

          if (!keepExistingDeptPrimary) {
            await tx.memberSection.deleteMany({
              where: { membershipId: membership.id },
            });
          }

          await tx.emailInvite.updateMany({
            where: {
              organizationId: orgId,
              email: { equals: email, mode: "insensitive" },
              status: { in: ["PENDING", "FAILED"] },
            },
            data: { status: "ACCEPTED" },
          });

          if (!existingUser.username || !existingUser.onboardingCompleted) {
            let username = existingUser.username;
            if (!username) {
              const base = sanitizeUsernameBase(
                existingUser.name || existingUser.email.split("@")[0] || "faculty"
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

        addedImmediately.push(email);
        const delivery = await sendInviteEmail({
          to: existingUser.email,
          organizationName: `${departmentMeta.organizationName} (${departmentMeta.pathLabel})`,
          roleName: targetRole.name,
          joinUrl: `${appBaseUrl}/ppt`,
          invitedByName: member.name || member.email,
        });
        deliveryResults.push(delivery);
        continue;
      }

      for (const targetDeptId of targetDepartmentIds) {
        const targetMeta =
          targetDepartmentsMeta.get(targetDeptId) ?? departmentMeta;
        await prisma.emailInvite.updateMany({
          where: {
            organizationId: orgId,
            email: { equals: email, mode: "insensitive" },
            status: { in: ["PENDING", "FAILED"] },
            OR: [
              { scopeType: { not: "DEPARTMENT" } },
              { scopeType: "DEPARTMENT", scopeId: targetDeptId },
            ],
          },
          data: { status: "CANCELLED" },
        });

        const token = generateRandomToken(20);
        const delivery = await sendInviteEmail({
          to: email,
          organizationName: `${departmentMeta.organizationName} (${targetMeta.pathLabel})`,
          roleName: targetRole.name,
          joinUrl: `${appBaseUrl}/join/faculty/${token}`,
          invitedByName: member.name || member.email,
        });
        deliveryResults.push(delivery);

        await prisma.emailInvite.create({
          data: {
            organizationId: orgId,
            email,
            roleId: targetRole.id,
            scopeType: "DEPARTMENT",
            scopeId: targetDeptId,
            token,
            status: delivery.ok ? "PENDING" : "FAILED",
            expiresAt,
            errorMessage: delivery.error ?? null,
            invitedById: member.userId,
          },
        });
      }

      pendingEmails.push(email);
    }

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: member.userId,
      action: "DEPARTMENT_FACULTY_ADDED",
      targetType: "Department",
      targetId: departmentId,
      metadata: {
        roleName: targetRole.name,
        addedImmediatelyCount: addedImmediately.length,
        pendingEmailsCount: pendingEmails.length,
        alreadyInDepartmentCount: alreadyInDepartment.length,
        skippedDomainCount: skippedDomain.length,
      },
    });

    return NextResponse.json({
      canManageRoles,
      department: {
        id: departmentMeta.id,
        code: departmentMeta.code,
        name: departmentMeta.name,
        pathLabel: departmentMeta.pathLabel,
      },
      summary: {
        addedImmediately,
        pendingEmails,
        alreadyInDepartment,
        invalidEntries: parsed.invalidEntries,
        skippedDomain,
        allowedEmailDomains: departmentMeta.allowedEmailDomains,
        skippedProtected,
        emailDelivery: summarizeEmailDeliveries(deliveryResults),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ orgId: string; departmentId: string }> }
) {
  try {
    const { orgId, departmentId } = await context.params;
    const authUser = await requireAuthenticatedUser();
    const { member, canManageRoles, departmentMeta } =
      await authorizeDepartmentAccess(authUser.id, orgId, departmentId);

    if (!canManageRoles) {
      throw new AppError(
        403,
        "Only HOD or Admin can change faculty roles within a department."
      );
    }

    const body = updateDepartmentFacultyRoleSchema.parse(await request.json());
    const prisma = getPrisma();

    const [targetRole, targetMembership] = await Promise.all([
      prisma.role.findFirst({
        where: { organizationId: orgId, name: body.roleName },
        select: { id: true, name: true, sortOrder: true },
      }),
      prisma.membership.findFirst({
        where: {
          id: body.membershipId,
          organizationId: orgId,
          status: "ACTIVE",
        },
        select: {
          id: true,
          userId: true,
          scopeType: true,
          scopeId: true,
          roleId: true,
          user: { select: { email: true } },
          role: { select: { id: true, name: true, sortOrder: true } },
          memberDepartments: {
            select: {
              departmentId: true,
              roleId: true,
              role: { select: { id: true, name: true, sortOrder: true } },
            },
          },
        },
      }),
    ]);

    if (!targetRole) {
      throw new AppError(404, `${body.roleName} role not found in organization.`);
    }
    if (!targetMembership) {
      throw new AppError(404, "Faculty membership not found.");
    }
    if (
      targetMembership.userId === departmentMeta.organizationOwnerId ||
      isPlatformOwnerEmail(targetMembership.user.email) ||
      PROTECTED_ORG_ROLES.has(targetMembership.role.name)
    ) {
      throw new AppError(
        400,
        "Organization Owner, Admin, Director, and Dean roles cannot be modified here."
      );
    }

    const deptRoleList: Array<{ id: string; name: string; sortOrder: number }> = [];
    for (const md of targetMembership.memberDepartments) {
      if (md.departmentId === departmentId) {
        deptRoleList.push(targetRole);
      } else {
        deptRoleList.push(md.role ?? targetMembership.role);
      }
    }
    if (
      !targetMembership.memberDepartments.some(
        (md) => md.departmentId === departmentId
      )
    ) {
      deptRoleList.push(targetRole);
    }

    const primaryRole = pickPrimaryDepartmentRole(deptRoleList, targetRole);

    await prisma.$transaction(async (tx) => {
      for (const md of targetMembership.memberDepartments) {
        if (md.departmentId !== departmentId && !md.roleId) {
          await tx.memberDepartment.update({
            where: {
              membershipId_departmentId: {
                membershipId: targetMembership.id,
                departmentId: md.departmentId,
              },
            },
            data: { roleId: targetMembership.roleId },
          });
        }
      }

      await tx.memberDepartment.upsert({
        where: {
          membershipId_departmentId: {
            membershipId: targetMembership.id,
            departmentId,
          },
        },
        update: { roleId: targetRole.id },
        create: {
          membershipId: targetMembership.id,
          departmentId,
          roleId: targetRole.id,
        },
      });

      await tx.membership.update({
        where: { id: targetMembership.id },
        data: {
          roleId: primaryRole.id,
          ...(targetMembership.scopeType !== "DEPARTMENT"
            ? {
                scopeType: "DEPARTMENT",
                scopeId: departmentId,
                sectionId: null,
              }
            : !targetMembership.scopeId
              ? { scopeId: departmentId }
              : {}),
        },
      });
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: member.userId,
      action: "DEPARTMENT_FACULTY_ROLE_UPDATED",
      targetType: "Membership",
      targetId: targetMembership.id,
      metadata: {
        departmentId,
        roleId: targetRole.id,
        roleName: targetRole.name,
      },
    });

    return NextResponse.json({
      ok: true,
      membershipId: targetMembership.id,
      departmentId,
      roleId: targetRole.id,
      roleName: targetRole.name,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ orgId: string; departmentId: string }> }
) {
  try {
    const { orgId, departmentId } = await context.params;
    const authUser = await requireAuthenticatedUser();
    const { member, canManageRoles, departmentMeta } =
      await authorizeDepartmentAccess(authUser.id, orgId, departmentId);

    const body = removeDepartmentFacultySchema.parse(await request.json());
    const prisma = getPrisma();

    if (body.inviteId) {
      const invite = await prisma.emailInvite.findFirst({
        where: {
          id: body.inviteId,
          organizationId: orgId,
          scopeType: "DEPARTMENT",
          scopeId: departmentId,
        },
        select: { id: true, email: true },
      });
      if (!invite) {
        throw new AppError(404, "Pending department invite not found.");
      }

      await prisma.emailInvite.update({
        where: { id: invite.id },
        data: { status: "CANCELLED" },
      });

      await writeAuditLog({
        organizationId: orgId,
        actorUserId: member.userId,
        action: "DEPARTMENT_FACULTY_INVITE_CANCELLED",
        targetType: "EmailInvite",
        targetId: invite.id,
        metadata: { departmentId, email: invite.email },
      });

      return NextResponse.json({ ok: true, removedInviteId: invite.id });
    }

    if (body.membershipId) {
      if (!canManageRoles) {
        throw new AppError(
          403,
          "Only HOD or Admin can remove active faculty members from a department."
        );
      }

      const target = await prisma.membership.findFirst({
        where: {
          id: body.membershipId,
          organizationId: orgId,
        },
        select: {
          id: true,
          userId: true,
          scopeType: true,
          scopeId: true,
          user: { select: { email: true } },
          roleId: true,
          role: { select: { id: true, name: true, sortOrder: true } },
          section: {
            select: {
              year: {
                select: {
                  batch: { select: { departmentId: true } },
                },
              },
            },
          },
          memberDepartments: {
            select: {
              departmentId: true,
              role: { select: { id: true, name: true, sortOrder: true } },
            },
          },
          memberSections: {
            where: {
              section: { year: { batch: { departmentId } } },
            },
            select: { id: true },
          },
        },
      });
      if (!target) {
        throw new AppError(404, "Faculty membership not found.");
      }

      const belongsInMemberDepts = target.memberDepartments.some(
        (md) => md.departmentId === departmentId
      );
      const belongsDirectlyToDept =
        (target.scopeType === "DEPARTMENT" && target.scopeId === departmentId) ||
        belongsInMemberDepts ||
        target.section?.year.batch.departmentId === departmentId;
      if (!belongsDirectlyToDept && target.memberSections.length === 0) {
        throw new AppError(
          404,
          "Faculty membership does not belong to this department."
        );
      }

      if (
        target.userId === departmentMeta.organizationOwnerId ||
        isPlatformOwnerEmail(target.user.email) ||
        PROTECTED_ORG_ROLES.has(target.role.name)
      ) {
        throw new AppError(
          400,
          "Organization Owner, Admin, Director, and Dean memberships cannot be removed here."
        );
      }

      const remainingDepartmentIds = target.memberDepartments
        .map((md) => md.departmentId)
        .filter((id) => id !== departmentId);

      await prisma.$transaction(async (tx) => {
        await tx.memberDepartment.deleteMany({
          where: {
            membershipId: target.id,
            departmentId,
          },
        });
        await tx.memberSection.deleteMany({
          where: {
            membershipId: target.id,
            section: { year: { batch: { departmentId } } },
          },
        });

        if (remainingDepartmentIds.length > 0) {
          const remainingEntries = target.memberDepartments.filter(
            (md) => md.departmentId !== departmentId
          );
          const nextPrimaryRole = pickPrimaryDepartmentRole(
            remainingEntries.map((md) => md.role ?? target.role),
            target.role
          );
          const nextPrimaryDeptId =
            target.scopeType === "DEPARTMENT" && target.scopeId === departmentId
              ? remainingDepartmentIds[0]
              : target.scopeId;
          await tx.membership.update({
            where: { id: target.id },
            data: {
              roleId: nextPrimaryRole.id,
              ...(nextPrimaryDeptId ? { scopeId: nextPrimaryDeptId } : {}),
            },
          });
        } else if (belongsDirectlyToDept) {
          await tx.membership.update({
            where: { id: target.id },
            data: {
              scopeType: "DEPARTMENT",
              scopeId: null,
              sectionId: null,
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
        action: "DEPARTMENT_FACULTY_REMOVED",
        targetType: "Membership",
        targetId: body.membershipId,
        metadata: { departmentId },
      });

      return NextResponse.json({
        ok: true,
        removedMembershipId: body.membershipId,
      });
    }

    throw new AppError(400, "Nothing specified to remove.");
  } catch (err) {
    return handleApiError(err);
  }
}
