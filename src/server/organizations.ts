import type { Prisma } from "@/generated/prisma/client";
import { DEFAULT_ROLES, isPlatformOwnerEmail } from "@/lib/rbac";
import { slugifyOrgName } from "@/lib/validators";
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
      },
      create: {
        organizationId,
        name: roleDef.name,
        description: roleDef.description,
        scopeType: roleDef.scopeType,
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

export interface CreateOrganizationTreeInput {
  name: string;
  ownerId: string;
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
      ownerId: input.ownerId,
      settings: {
        allowedEmailDomains: input.allowedEmailDomains ?? [],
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
