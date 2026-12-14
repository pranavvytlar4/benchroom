import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { optionalHttpUrlSchema } from "@/lib/validators";
import { ACTIVE_ORG_COOKIE } from "@/server/active-context";
import { AppError, handleApiError } from "@/server/errors";
import { createOrganizationWithInitialTree } from "@/server/organizations";
import { requireAuthenticatedUser } from "@/server/rbac";

const setupOrgSchema = z.object({
  organizationName: z.string().trim().min(3).max(100),
  logoUrl: optionalHttpUrlSchema.max(500).optional(),
  bannerUrl: optionalHttpUrlSchema.max(500).optional(),
  regulationName: z.string().trim().min(2).max(64).optional(),
  departmentName: z.string().trim().min(2).max(80).optional(),
  departmentCode: z.string().trim().min(2).max(16).optional(),
  batchName: z.string().trim().min(2).max(64).optional(),
  yearNumber: z.coerce.number().int().min(1).max(6).optional(),
  yearLabel: z.string().trim().min(1).max(32).optional(),
  sectionName: z.string().trim().min(1).max(32).optional(),
  allowedEmailDomains: z.string().trim().optional().default(""),
});

function sanitizeUsernameBase(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 16);

  return cleaned.length >= 3 ? cleaned : `founder_${cleaned || "user"}`.slice(0, 16);
}

export async function POST(request: Request) {
  try {
    const user = await requireAuthenticatedUser();
    const data = setupOrgSchema.parse(await request.json());

    const allowedEmailDomains = data.allowedEmailDomains
      .split(/[,\s]+/)
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean);

    const prisma = getPrisma();
    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        name: true,
        email: true,
        username: true,
        onboardingCompleted: true,
        memberships: {
          where: { status: "ACTIVE" },
          select: {
            id: true,
            role: {
              select: {
                permissions: { select: { permissionKey: true } },
              },
            },
          },
        },
      },
    });

    if (!dbUser) {
      throw new AppError(401, "Authenticated user record not found.");
    }

    const canCreateOrg =
      dbUser.memberships.length === 0 ||
      dbUser.memberships.some((m) =>
        m.role.permissions.some(
          (p) =>
            p.permissionKey === "MANAGE_ROLES" ||
            p.permissionKey === "MANAGE_STRUCTURE"
        )
      );

    if (!canCreateOrg) {
      throw new AppError(
        403,
        "Members already enrolled inside an organization cannot create a new organization without admin rights."
      );
    }

    const created = await prisma.$transaction(async (tx) => {
      let ensuredUsername = dbUser.username;
      if (!ensuredUsername) {
        const base = sanitizeUsernameBase(
          dbUser.name || dbUser.email.split("@")[0] || "founder"
        );
        for (let attempt = 0; attempt < 25; attempt += 1) {
          const suffix = attempt === 0 ? "" : String(attempt + 1);
          const candidate = `${base.slice(0, 20 - suffix.length)}${suffix}`;
          const clash = await tx.user.findFirst({
            where: { username: candidate, NOT: { id: dbUser.id } },
            select: { id: true },
          });
          if (!clash) {
            ensuredUsername = candidate;
            break;
          }
        }
        if (!ensuredUsername) {
          ensuredUsername = `u_${dbUser.id.slice(-10).toLowerCase()}`;
        }
      }

      if (!dbUser.username || !dbUser.onboardingCompleted) {
        await tx.user.update({
          where: { id: dbUser.id },
          data: {
            username: ensuredUsername,
            onboardingCompleted: true,
          },
        });
      }

      const hasHierarchyInput = Boolean(
        data.regulationName ||
          data.departmentName ||
          data.departmentCode ||
          data.batchName ||
          data.sectionName
      );

      return createOrganizationWithInitialTree(tx, {
        name: data.organizationName,
        ownerId: user.id,
        logoUrl: data.logoUrl?.trim() || null,
        bannerUrl: data.bannerUrl?.trim() || null,
        regulationName: data.regulationName,
        departmentName: data.departmentName,
        departmentCode: data.departmentCode,
        batchName: data.batchName,
        yearNumber: data.yearNumber,
        yearLabel: data.yearLabel,
        sectionName: data.sectionName,
        allowedEmailDomains,
        skipInitialTree: !hasHierarchyInput,
      });
    });

    const cookieStore = await cookies();
    cookieStore.set(ACTIVE_ORG_COOKIE, created.organization.id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });

    return NextResponse.json(
      { organization: created.organization },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
