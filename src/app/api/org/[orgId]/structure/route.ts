import { NextResponse } from "next/server";
import { z } from "zod";
import {
  pruneStructureTreeForScope,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  requireScopedPermission,
  resolveNodeHierarchy,
  writeAuditLog,
} from "@/server/rbac";

const createNodeSchema = z.discriminatedUnion("nodeType", [
  z.object({
    nodeType: z.literal("REGULATION"),
    name: z.string().trim().min(1).max(64),
  }),
  z.object({
    nodeType: z.literal("DEPARTMENT"),
    regulationId: z.string().min(1),
    name: z.string().trim().min(2).max(100),
    code: z.string().trim().min(2).max(16),
  }),
  z.object({
    nodeType: z.literal("BATCH"),
    departmentId: z.string().min(1),
    name: z.string().trim().min(2).max(64),
    startYear: z.coerce.number().int().min(1990).max(2100).nullable().optional(),
    endYear: z.coerce.number().int().min(1990).max(2100).nullable().optional(),
  }),
  z.object({
    nodeType: z.literal("YEAR"),
    batchId: z.string().min(1),
    yearNumber: z.coerce.number().int().min(1).max(6),
    label: z.string().trim().min(1).max(32).optional(),
  }),
  z.object({
    nodeType: z.literal("SECTION"),
    yearId: z.string().min(1),
    name: z.string().trim().min(1).max(32),
  }),
]);

export async function GET(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();
    const memberCtx = await requireOrgMember(user.id, orgId);
    const scope = scopeProfileFromMemberCtx(memberCtx);

    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("includeArchived") === "true";
    const archiveFilter = includeArchived ? {} : { archivedAt: null };

    const prisma = getPrisma();
    const regulations = await prisma.regulation.findMany({
      where: { organizationId: orgId, ...archiveFilter },
      orderBy: { name: "asc" },
      include: {
        departments: {
          where: archiveFilter,
          orderBy: { code: "asc" },
          include: {
            batches: {
              where: archiveFilter,
              orderBy: [{ startYear: "desc" }, { name: "asc" }],
              include: {
                years: {
                  where: archiveFilter,
                  orderBy: { yearNumber: "asc" },
                  include: {
                    sections: {
                      where: archiveFilter,
                      orderBy: { name: "asc" },
                      include: {
                        _count: {
                          select: {
                            memberships: true,
                            subjects: true,
                            contentItems: true,
                            projects: true,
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

    return NextResponse.json({
      regulations: pruneStructureTreeForScope(regulations, scope),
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
    const data = createNodeSchema.parse(await request.json());
    const prisma = getPrisma();

    if (data.nodeType === "REGULATION") {
      await requireScopedPermission(user.id, orgId, "MANAGE_STRUCTURE", {
        organizationId: orgId,
      });

      const name = data.name.trim();
      const exists = await prisma.regulation.findFirst({
        where: {
          organizationId: orgId,
          name: { equals: name, mode: "insensitive" },
        },
      });
      if (exists) {
        throw new AppError(409, `Regulation "${name}" already exists.`);
      }

      const regulation = await prisma.regulation.create({
        data: { organizationId: orgId, name },
      });
      await writeAuditLog({
        organizationId: orgId,
        actorUserId: user.id,
        action: "NODE_CREATED",
        targetType: "Regulation",
        targetId: regulation.id,
        metadata: { name },
      });
      return NextResponse.json({ node: regulation }, { status: 201 });
    }

    if (data.nodeType === "DEPARTMENT") {
      const hierarchy = await resolveNodeHierarchy(
        orgId,
        "REGULATION",
        data.regulationId
      );
      await requireScopedPermission(user.id, orgId, "MANAGE_STRUCTURE", hierarchy);

      const code = data.code.trim().toUpperCase();
      const existing = await prisma.department.findUnique({
        where: {
          regulationId_code: { regulationId: data.regulationId, code },
        },
      });
      if (existing) {
        throw new AppError(
          409,
          `Department "${code}" already exists in this regulation.`
        );
      }

      const department = await prisma.department.create({
        data: {
          regulationId: data.regulationId,
          name: data.name.trim(),
          code,
        },
      });
      await writeAuditLog({
        organizationId: orgId,
        actorUserId: user.id,
        action: "NODE_CREATED",
        targetType: "Department",
        targetId: department.id,
        metadata: { name: department.name, code },
      });
      return NextResponse.json({ node: department }, { status: 201 });
    }

    if (data.nodeType === "BATCH") {
      const hierarchy = await resolveNodeHierarchy(
        orgId,
        "DEPARTMENT",
        data.departmentId
      );
      await requireScopedPermission(user.id, orgId, "MANAGE_STRUCTURE", hierarchy);

      const name = data.name.trim();
      const existing = await prisma.batch.findFirst({
        where: {
          departmentId: data.departmentId,
          name: { equals: name, mode: "insensitive" },
        },
      });
      if (existing) {
        throw new AppError(
          409,
          `Batch "${name}" already exists in this department.`
        );
      }

      const yearsMatch = name.match(/(\d{4})\D+(\d{4})/);
      const parsedStart = yearsMatch ? Number(yearsMatch[1]) : undefined;
      const parsedEnd = yearsMatch ? Number(yearsMatch[2]) : undefined;

      const batch = await prisma.batch.create({
        data: {
          departmentId: data.departmentId,
          name,
          startYear: data.startYear ?? parsedStart ?? null,
          endYear: data.endYear ?? parsedEnd ?? null,
        },
      });
      await writeAuditLog({
        organizationId: orgId,
        actorUserId: user.id,
        action: "NODE_CREATED",
        targetType: "Batch",
        targetId: batch.id,
        metadata: { name, departmentId: data.departmentId },
      });
      return NextResponse.json({ node: batch }, { status: 201 });
    }

    if (data.nodeType === "YEAR") {
      const hierarchy = await resolveNodeHierarchy(orgId, "BATCH", data.batchId);
      await requireScopedPermission(user.id, orgId, "MANAGE_STRUCTURE", hierarchy);

      const label = data.label?.trim() || `${data.yearNumber} year`;
      const existing = await prisma.year.findUnique({
        where: {
          batchId_yearNumber: {
            batchId: data.batchId,
            yearNumber: data.yearNumber,
          },
        },
      });
      if (existing) {
        throw new AppError(409, `${label} already exists in this batch.`);
      }

      const year = await prisma.year.create({
        data: {
          batchId: data.batchId,
          yearNumber: data.yearNumber,
          label,
        },
      });
      await writeAuditLog({
        organizationId: orgId,
        actorUserId: user.id,
        action: "NODE_CREATED",
        targetType: "Year",
        targetId: year.id,
        metadata: { label, yearNumber: data.yearNumber, batchId: data.batchId },
      });
      return NextResponse.json({ node: year }, { status: 201 });
    }

    const hierarchy = await resolveNodeHierarchy(orgId, "YEAR", data.yearId);
    await requireScopedPermission(user.id, orgId, "MANAGE_STRUCTURE", hierarchy);

    const secName = data.name.trim().toUpperCase();
    const existing = await prisma.section.findUnique({
      where: {
        yearId_name: { yearId: data.yearId, name: secName },
      },
    });
    if (existing) {
      throw new AppError(409, `Section "${secName}" already exists in this year.`);
    }

    const section = await prisma.section.create({
      data: {
        yearId: data.yearId,
        name: secName,
      },
    });
    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "NODE_CREATED",
      targetType: "Section",
      targetId: section.id,
      metadata: { name: secName, yearId: data.yearId },
    });
    return NextResponse.json({ node: section }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
