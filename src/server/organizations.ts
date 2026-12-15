import type { Prisma } from "@/generated/prisma/client";
import {
  DEFAULT_ROLES,
  isPlatformOwnerEmail,
  OWNER_EMAIL,
  PERMISSION_KEYS,
} from "@/lib/rbac";
import { normalizeAllowedEmailDomains, slugifyOrgName } from "@/lib/validators";
import { AppError } from "@/server/errors";
import { ensureSemestersForYear } from "@/server/semesters";

type TxClient = Prisma.TransactionClient;

/**
 * Seeds the 8 default college roles and their permission matrix for an organization.
 * Returns a map of role name -> created Role id.
 */
export async function seedDefaultRolesForOrganization(
  tx: TxClient,
  organizationId: string
): Promise<Record<string, string>> {
  for (const [legacyName, replacementName] of [
    ["Class Teacher / Coordinator", "Class Teacher"],
    ["Principal / Dean", "Director"],
  ] as const) {
    const legacyRole = await tx.role.findFirst({
      where: { organizationId, name: legacyName },
      select: { id: true },
    });
    if (legacyRole) {
      const hasReplacement = await tx.role.findFirst({
        where: { organizationId, name: replacementName },
        select: { id: true },
      });
      if (!hasReplacement) {
        await tx.role.update({
          where: { id: legacyRole.id },
          data: { name: replacementName },
        });
      }
    }
  }

  const roleIdByName: Record<string, string> = {};

  for (const roleDef of DEFAULT_ROLES) {
    const role = await tx.role.upsert({
      where: {
        organizationId_name: {
          organizationId,
          name: roleDef.name,
        },
      },
      update: {
        description: roleDef.description,
        scopeType: roleDef.scopeType,
        isDefault: true,
        ...(roleDef.name === "Owner" ? { sortOrder: 0 } : {}),
      },
      create: {
        organizationId,
        name: roleDef.name,
        description: roleDef.description,
        scopeType: roleDef.scopeType,
        sortOrder: roleDef.sortOrder,
        isDefault: true,
      },
    });

    await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
    if (roleDef.permissions.length > 0) {
      await tx.rolePermission.createMany({
        data: roleDef.permissions.map((permissionKey) => ({
          roleId: role.id,
          permissionKey,
        })),
        skipDuplicates: true,
      });
    }

    roleIdByName[roleDef.name] = role.id;
  }

  return roleIdByName;
}

/**
 * Ensures the platform Owner account (vytlapranav@gmail.com) permanently holds
 * an active ORG-scoped Owner membership and intact full-permission Owner role
 * across every organization in the database.
 */
export async function syncPlatformOwnerInTransaction(
  tx: TxClient,
  ownerUserId: string
) {
  const ownerDef = DEFAULT_ROLES.find((r) => r.name === "Owner")!;
  const orgs = await tx.organization.findMany({
    select: { id: true, ownerId: true },
  });

  for (const org of orgs) {
    if (org.ownerId !== ownerUserId) {
      await tx.organization.update({
        where: { id: org.id },
        data: { ownerId: ownerUserId },
      });
    }

    const ownerRole = await tx.role.upsert({
      where: {
        organizationId_name: {
          organizationId: org.id,
          name: "Owner",
        },
      },
      update: {
        description: ownerDef.description,
        scopeType: "ORG",
        isDefault: true,
        sortOrder: 0,
      },
      create: {
        organizationId: org.id,
        name: "Owner",
        description: ownerDef.description,
        scopeType: "ORG",
        isDefault: true,
        sortOrder: 0,
      },
    });

    await tx.rolePermission.createMany({
      data: PERMISSION_KEYS.map((permissionKey) => ({
        roleId: ownerRole.id,
        permissionKey,
      })),
      skipDuplicates: true,
    });

    const membership = await tx.membership.upsert({
      where: {
        userId_organizationId: {
          userId: ownerUserId,
          organizationId: org.id,
        },
      },
      update: {
        roleId: ownerRole.id,
        scopeType: "ORG",
        scopeId: org.id,
        sectionId: null,
        status: "ACTIVE",
      },
      create: {
        userId: ownerUserId,
        organizationId: org.id,
        roleId: ownerRole.id,
        scopeType: "ORG",
        scopeId: org.id,
        sectionId: null,
        status: "ACTIVE",
      },
    });

    await tx.memberSection.deleteMany({
      where: { membershipId: membership.id },
    });
    await tx.memberDepartment.deleteMany({
      where: { membershipId: membership.id },
    });

    await tx.emailInvite.updateMany({
      where: {
        organizationId: org.id,
        email: { equals: OWNER_EMAIL, mode: "insensitive" },
        status: { in: ["PENDING", "FAILED"] },
      },
      data: { status: "ACCEPTED" },
    });
  }
}

export interface CreateOrganizationTreeInput {
  name: string;
  ownerId: string;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  regulationName?: string;
  departmentName?: string;
  departmentCode?: string;
  batchName?: string;
  startYear?: number;
  endYear?: number;
  yearNumber?: number;
  yearLabel?: string;
  sectionName?: string;
  allowedEmailDomains?: string[];
  skipInitialTree?: boolean;
}

/**
 * Creates a new organization, seeds default roles, optionally creates an initial
 * Regulation -> Department -> Batch -> Year -> Section node, and assigns Owner
 * exclusively to vytlapranav@gmail.com or Admin to any other organization creator.
 */
export async function createOrganizationWithInitialTree(
  tx: TxClient,
  input: CreateOrganizationTreeInput
) {
  const creator = await tx.user.findUnique({
    where: { id: input.ownerId },
    select: { email: true },
  });
  if (!creator) {
    throw new AppError(
      401,
      "Authenticated user account not found. Please sign in again."
    );
  }

  const platformOwner = isPlatformOwnerEmail(creator.email)
    ? null
    : await tx.user.findFirst({
        where: { email: { equals: OWNER_EMAIL, mode: "insensitive" } },
        select: { id: true },
      });

  const resolvedOrgOwnerId = platformOwner?.id ?? input.ownerId;

  const baseSlug = slugifyOrgName(input.name) || "college";
  let slug = baseSlug;
  let suffix = 1;
  while (await tx.organization.findUnique({ where: { slug } })) {
    suffix += 1;
    slug = `${baseSlug}-${suffix}`;
  }

  const organization = await tx.organization.create({
    data: {
      name: input.name.trim(),
      slug,
      logoUrl: input.logoUrl ?? null,
      bannerUrl: input.bannerUrl ?? null,
      ownerId: resolvedOrgOwnerId,
      settings: {
        allowedEmailDomains: normalizeAllowedEmailDomains(
          input.allowedEmailDomains
        ),
        inviteOnly: false,
        allowPublicShareLinks: false,
        defaultMaxTeamSize: 4,
        maxUploadMb: 25,
      },
    },
  });

  const roleMap = await seedDefaultRolesForOrganization(tx, organization.id);
  const creatorRoleId = isPlatformOwnerEmail(creator.email)
    ? roleMap["Owner"]
    : roleMap["Admin"];

  let regulation = null;
  let department = null;
  let batch = null;
  let year = null;
  let section = null;

  if (!input.skipInitialTree) {
    regulation = await tx.regulation.create({
      data: {
        organizationId: organization.id,
        name: (input.regulationName ?? "R25 Regulation").trim(),
      },
    });

    department = await tx.department.create({
      data: {
        regulationId: regulation.id,
        name: (input.departmentName ?? "Computer Science & Engineering").trim(),
        code: (input.departmentCode ?? "CSM").trim().toUpperCase(),
      },
    });

    batch = await tx.batch.create({
      data: {
        departmentId: department.id,
        name: (input.batchName ?? "2025 to 2029 batch").trim(),
        startYear: input.startYear ?? 2025,
        endYear: input.endYear ?? 2029,
      },
    });

    const yearNumber = input.yearNumber ?? 1;
    year = await tx.year.create({
      data: {
        batchId: batch.id,
        yearNumber,
        label: input.yearLabel?.trim() || `${yearNumber} year`,
      },
    });

    await ensureSemestersForYear(tx, year.id, yearNumber);

    section = await tx.section.create({
      data: {
        yearId: year.id,
        name: (input.sectionName ?? "CSM-A").trim().toUpperCase(),
      },
    });
  }

  const membership = await tx.membership.create({
    data: {
      userId: input.ownerId,
      organizationId: organization.id,
      roleId: creatorRoleId,
      scopeType: "ORG",
      scopeId: organization.id,
      status: "ACTIVE",
    },
  });

  if (platformOwner && platformOwner.id !== input.ownerId) {
    await tx.membership.upsert({
      where: {
        userId_organizationId: {
          userId: platformOwner.id,
          organizationId: organization.id,
        },
      },
      update: {
        roleId: roleMap["Owner"],
        scopeType: "ORG",
        scopeId: organization.id,
        sectionId: null,
        status: "ACTIVE",
      },
      create: {
        userId: platformOwner.id,
        organizationId: organization.id,
        roleId: roleMap["Owner"],
        scopeType: "ORG",
        scopeId: organization.id,
        sectionId: null,
        status: "ACTIVE",
      },
    });
  }

  await tx.auditLog.create({
    data: {
      organizationId: organization.id,
      actorUserId: input.ownerId,
      action: "ORG_CREATED",
      targetType: "Organization",
      targetId: organization.id,
      metadata: {
        name: organization.name,
        slug: organization.slug,
        ...(section ? { initialSectionId: section.id } : {}),
      },
    },
  });

  return {
    organization,
    regulation,
    department,
    batch,
    year,
    section,
    membership,
  };
}
