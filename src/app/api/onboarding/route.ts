import { NextResponse } from "next/server";
import { getSafeSession } from "@/auth";
import { getEnvStatus } from "@/lib/env";
import { getPrisma } from "@/lib/prisma";
import {
  isPlatformOwnerEmail,
  isSectionRestrictedStudentRole,
} from "@/lib/rbac";
import {
  isEmailAllowedForOrg,
  normalizeDisplayName,
  normalizeRollNumber,
  normalizeUsername,
  onboardingPayloadSchema,
} from "@/lib/validators";
import {
  createOrganizationWithInitialTree,
  syncPlatformOwnerInTransaction,
} from "@/server/organizations";

export async function POST(request: Request) {
  if (!getEnvStatus().hasDatabase) {
    return NextResponse.json(
      { error: "Database is not configured yet." },
      { status: 503 }
    );
  }

  const session = await getSafeSession();
  if (!session?.user?.email || !session.user.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = onboardingPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Validation error",
        issues: parsed.error.issues,
      },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const prisma = getPrisma();
  const normalizedUsername = normalizeUsername(data.username);

  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true },
    });
    if (!dbUser) {
      return NextResponse.json(
        { error: "Your session has expired. Please sign in again." },
        { status: 401 }
      );
    }

    const existingUsername = await prisma.user.findUnique({
      where: { username: normalizedUsername },
      select: { id: true },
    });

    if (existingUsername && existingUsername.id !== session.user.id) {
      return NextResponse.json(
        { error: "That username is already taken. Please pick another." },
        { status: 409 }
      );
    }

    if (data.mode === "create") {
      const allowedDomains = data.allowedEmailDomains
        .split(/[,\s]+/)
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean);

      if (!isEmailAllowedForOrg(session.user.email, allowedDomains)) {
        return NextResponse.json(
          {
            error:
              "Your own Google email domain must match the allowed college email domains you entered.",
          },
          { status: 400 }
        );
      }

      const result = await prisma.$transaction(async (tx) => {
        const updatedUser = await tx.user.update({
          where: { id: session.user.id },
          data: {
            name: normalizeDisplayName(data.name) || data.name,
            username: normalizedUsername,
            bio: data.bio || null,
            githubUrl: data.githubUrl || null,
            linkedinUrl: data.linkedinUrl || null,
            onboardingCompleted: true,
          },
        });

        const orgBundle = await createOrganizationWithInitialTree(tx, {
          name: data.organizationName,
          ownerId: updatedUser.id,
          regulationName: data.regulationName,
          departmentName: data.departmentName,
          departmentCode: data.departmentCode,
          batchName: data.batchName,
          yearNumber: data.yearNumber,
          yearLabel: data.yearLabel,
          sectionName: data.sectionName,
          allowedEmailDomains: allowedDomains,
        });

        return { user: updatedUser, organizationId: orgBundle.organization.id };
      });

      return NextResponse.json({
        ok: true,
        organizationId: result.organizationId,
        redirectTo: "/dashboard",
      });
    }

    // Mode: join existing organization
    const org = await prisma.organization.findUnique({
      where: { id: data.organizationId },
      include: {
        roles: {
          where: { name: { in: ["Student", "Faculty"] } },
        },
      },
    });

    if (!org) {
      return NextResponse.json(
        { error: "Selected organization was not found." },
        { status: 404 }
      );
    }

    const orgSettings = (org.settings ?? {}) as {
      allowedEmailDomains?: string[];
      inviteOnly?: boolean;
    };

    const isOwnerEmail = isPlatformOwnerEmail(session.user.email);

    if (isOwnerEmail) {
      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: session.user.id },
          data: {
            name: normalizeDisplayName(data.name) || data.name,
            username: normalizedUsername,
            bio: data.bio || null,
            githubUrl: data.githubUrl || null,
            linkedinUrl: data.linkedinUrl || null,
            onboardingCompleted: true,
          },
        });
        await syncPlatformOwnerInTransaction(tx, session.user.id);
      });

      return NextResponse.json({
        ok: true,
        organizationId: org.id,
        redirectTo: "/dashboard",
      });
    }

    if (
      !isEmailAllowedForOrg(
        session.user.email,
        orgSettings.allowedEmailDomains ?? []
      )
    ) {
      return NextResponse.json(
        {
          error: `Only institutional email addresses (${(
            orgSettings.allowedEmailDomains ?? []
          ).join(", ")}) can join ${org.name}.`,
        },
        { status: 403 }
      );
    }

    const pendingInvites = await prisma.emailInvite.findMany({
      where: {
        organizationId: org.id,
        email: { equals: session.user.email, mode: "insensitive" },
        status: "PENDING",
        expiresAt: { gt: new Date() },
      },
      include: {
        role: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    if (pendingInvites.length === 0) {
      return NextResponse.json(
        {
          error:
            "Your email must be added to a section allowlist or email invite before joining this organization.",
        },
        { status: 403 }
      );
    }

    let validSectionId: string | null = null;
    let matchedInvite = pendingInvites.find(
      (inv) =>
        !isSectionRestrictedStudentRole(inv.role.name) &&
        inv.scopeType !== "SECTION"
    );

    if (data.sectionId) {
      const section = await prisma.section.findFirst({
        where: {
          id: data.sectionId,
          archivedAt: null,
          year: {
            archivedAt: null,
            batch: {
              archivedAt: null,
              department: {
                archivedAt: null,
                regulation: {
                  archivedAt: null,
                  organizationId: org.id,
                },
              },
            },
          },
        },
        select: {
          id: true,
          yearId: true,
          year: {
            select: {
              batchId: true,
              batch: {
                select: {
                  departmentId: true,
                  department: { select: { regulationId: true } },
                },
              },
            },
          },
        },
      });

      if (!section) {
        return NextResponse.json(
          { error: "Selected section is invalid or archived." },
          { status: 400 }
        );
      }
      validSectionId = section.id;

      matchedInvite =
        pendingInvites.find((inv) => {
          if (inv.scopeType === "SECTION") {
            return inv.scopeId === section.id;
          }
          if (isSectionRestrictedStudentRole(inv.role.name)) {
            return false;
          }
          return (
            (inv.scopeType === "YEAR" && inv.scopeId === section.yearId) ||
            (inv.scopeType === "BATCH" && inv.scopeId === section.year.batchId) ||
            (inv.scopeType === "DEPARTMENT" &&
              inv.scopeId === section.year.batch.departmentId) ||
            (inv.scopeType === "REGULATION" &&
              inv.scopeId === section.year.batch.department.regulationId) ||
            inv.scopeType === "ORG"
          );
        }) ?? undefined;
    }

    if (!matchedInvite) {
      return NextResponse.json(
        {
          error:
            "Your email has not been added to the selected section. Ask faculty or an admin to allow your email in that section.",
        },
        { status: 403 }
      );
    }

    const assignedRole = matchedInvite.role;
    const isStudentRole = isSectionRestrictedStudentRole(assignedRole.name);
    const preserveBroadInviteScope =
      !isStudentRole && matchedInvite.scopeType !== "SECTION";
    const confirmedInviteId = matchedInvite.id;
    const confirmedSectionId = preserveBroadInviteScope
      ? null
      : (validSectionId ??
        (matchedInvite.scopeType === "SECTION" ? matchedInvite.scopeId : null));

    if (isStudentRole && !confirmedSectionId) {
      return NextResponse.json(
        {
          error:
            "Student and CR accounts must join a specific section where their email was added.",
        },
        { status: 403 }
      );
    }

    const confirmedScopeType = isStudentRole
      ? "SECTION"
      : preserveBroadInviteScope
        ? matchedInvite.scopeType
        : confirmedSectionId
          ? "SECTION"
          : matchedInvite.scopeType;
    const confirmedScopeId = preserveBroadInviteScope
      ? (matchedInvite.scopeId ?? org.id)
      : (confirmedSectionId ?? matchedInvite.scopeId ?? org.id);

    const rollNumber = isStudentRole
      ? normalizeRollNumber(data.rollNumber)
      : null;

    if (rollNumber) {
      const existingRoll = await prisma.membership.findFirst({
        where: {
          organizationId: org.id,
          rollNumber,
          NOT: { userId: session.user.id },
        },
        select: { id: true },
      });

      if (existingRoll) {
        return NextResponse.json(
          {
            error: `Roll number ${rollNumber} is already registered in ${org.name}.`,
          },
          { status: 409 }
        );
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: session.user.id },
        data: {
          name: normalizeDisplayName(data.name) || data.name,
          username: normalizedUsername,
          bio: data.bio || null,
          githubUrl: data.githubUrl || null,
          linkedinUrl: data.linkedinUrl || null,
          onboardingCompleted: true,
        },
      });

      const membership = await tx.membership.upsert({
        where: {
          userId_organizationId: {
            userId: session.user.id,
            organizationId: org.id,
          },
        },
        update: {
          roleId: assignedRole.id,
          scopeType: confirmedScopeType,
          scopeId: confirmedScopeId,
          sectionId: confirmedSectionId,
          rollNumber,
          employeeId: !isStudentRole ? data.employeeId?.trim() || null : null,
          status: "ACTIVE",
        },
        create: {
          userId: session.user.id,
          organizationId: org.id,
          roleId: assignedRole.id,
          scopeType: confirmedScopeType,
          scopeId: confirmedScopeId,
          sectionId: confirmedSectionId,
          rollNumber,
          employeeId: !isStudentRole ? data.employeeId?.trim() || null : null,
          status: "ACTIVE",
        },
      });

      if (confirmedSectionId) {
        await tx.memberSection.upsert({
          where: {
            membershipId_sectionId: {
              membershipId: membership.id,
              sectionId: confirmedSectionId,
            },
          },
          update: {},
          create: {
            membershipId: membership.id,
            sectionId: confirmedSectionId,
          },
        });
      }

      if (!isStudentRole && confirmedScopeType === "DEPARTMENT") {
        const siblingDeptInvites = pendingInvites.filter(
          (inv) =>
            inv.organizationId === org.id &&
            inv.scopeType === "DEPARTMENT" &&
            inv.scopeId
        );
        const deptIds = Array.from(
          new Set(
            [
              confirmedScopeId,
              ...siblingDeptInvites.map((inv) => inv.scopeId),
            ].filter((v): v is string => Boolean(v))
          )
        );
        if (deptIds.length > 0) {
          const validDepts = await tx.department.findMany({
            where: {
              id: { in: deptIds },
              archivedAt: null,
              regulation: { archivedAt: null, organizationId: org.id },
            },
            select: { id: true },
          });
          if (validDepts.length > 0) {
            await tx.memberDepartment.createMany({
              data: validDepts.map((d) => ({
                membershipId: membership.id,
                departmentId: d.id,
              })),
              skipDuplicates: true,
            });
          }
        }
        if (siblingDeptInvites.length > 0) {
          await tx.emailInvite.updateMany({
            where: { id: { in: siblingDeptInvites.map((inv) => inv.id) } },
            data: { status: "ACCEPTED" },
          });
        }
      }

      await tx.emailInvite.update({
        where: { id: confirmedInviteId },
        data: { status: "ACCEPTED" },
      });
    });

    return NextResponse.json({
      ok: true,
      organizationId: org.id,
      redirectTo: "/dashboard",
    });
  } catch (err) {
    console.error("Onboarding failed:", err);
    return NextResponse.json(
      { error: "Unable to complete onboarding. Please try again." },
      { status: 500 }
    );
  }
}
