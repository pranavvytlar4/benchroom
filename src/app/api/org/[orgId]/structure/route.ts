import { NextResponse } from "next/server";
import { z } from "zod";
import { scopeProfileFromMemberCtx } from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import { getScopedStructureTree } from "@/server/org-queries";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  requireScopedPermission,
  resolveNodeHierarchy,
  writeAuditLog,
} from "@/server/rbac";
import { ensureSemestersForYear } from "@/server/semesters";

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
  z.object({
    nodeType: z.literal("DEPARTMENTS"),
    regulationId: z.string().min(1),
    departments: z
      .array(
        z.object({
          code: z.string().trim().min(2).max(16),
          name: z.string().trim().min(2).max(100),
        })
      )
      .min(1)
      .max(30),
  }),
  z.object({
    nodeType: z.literal("YEARS"),
    batchId: z.string().min(1),
    years: z
      .array(
        z.object({
          yearNumber: z.coerce.number().int().min(1).max(6),
          label: z.string().trim().min(1).max(32).optional(),
        })
      )
      .min(1)
      .max(6),
  }),
  z.object({
    nodeType: z.literal("SECTIONS"),
    yearId: z.string().min(1),
    names: z.array(z.string().trim().min(1).max(32)).min(1).max(30),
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
    if (!memberCtx.authority.permissions.includes("MANAGE_STRUCTURE")) {
      throw new AppError(
        403,
        "You do not have permission to view organization structure."
      );
    }
    const scope = scopeProfileFromMemberCtx(memberCtx);

    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("includeArchived") === "true";

    const regulations = await getScopedStructureTree(orgId, scope, includeArchived);
    return NextResponse.json({ regulations });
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

      const year = await prisma.$transaction(async (tx) => {
        const createdYear = await tx.year.create({
          data: {
            batchId: data.batchId,
            yearNumber: data.yearNumber,
            label,
          },
        });
        await ensureSemestersForYear(tx, createdYear.id, createdYear.yearNumber);
        return createdYear;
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

    if (data.nodeType === "DEPARTMENTS") {
      const hierarchy = await resolveNodeHierarchy(
        orgId,
        "REGULATION",
        data.regulationId
      );
      await requireScopedPermission(user.id, orgId, "MANAGE_STRUCTURE", hierarchy);

      const deduped = Array.from(
        new Map(
          data.departments.map((d) => {
            const code = d.code.trim().toUpperCase();
            return [code, { code, name: d.name.trim() }];
          })
        ).values()
      );

      const existing = await prisma.department.findMany({
        where: { regulationId: data.regulationId },
        select: { code: true },
      });
      const existingCodes = new Set(existing.map((d) => d.code.toUpperCase()));
      const toCreate = deduped.filter((d) => !existingCodes.has(d.code));

      if (toCreate.length === 0) {
        throw new AppError(
          409,
          "All entered departments already exist in this regulation."
        );
      }

      const created = await prisma.$transaction(async (tx) => {
        const items = [];
        for (const dept of toCreate) {
          items.push(
            await tx.department.create({
              data: {
                regulationId: data.regulationId,
                code: dept.code,
                name: dept.name,
              },
            })
          );
        }
        return items;
      });

      await writeAuditLog({
        organizationId: orgId,
        actorUserId: user.id,
        action: "NODES_BATCH_CREATED",
        targetType: "Department",
        targetId: data.regulationId,
        metadata: { codes: created.map((c) => c.code) },
      });
      return NextResponse.json(
        {
          nodes: created,
          createdCount: created.length,
          skippedCount: deduped.length - created.length,
        },
        { status: 201 }
      );
    }

    if (data.nodeType === "YEARS") {
      const hierarchy = await resolveNodeHierarchy(orgId, "BATCH", data.batchId);
      await requireScopedPermission(user.id, orgId, "MANAGE_STRUCTURE", hierarchy);

      const deduped = Array.from(
        new Map(
          data.years.map((y) => [
            y.yearNumber,
            {
              yearNumber: y.yearNumber,
              label: y.label?.trim() || `${y.yearNumber} year`,
            },
          ])
        ).values()
      ).sort((a, b) => a.yearNumber - b.yearNumber);

      const existing = await prisma.year.findMany({
        where: { batchId: data.batchId },
        select: { yearNumber: true },
      });
      const existingYears = new Set(existing.map((y) => y.yearNumber));
      const toCreate = deduped.filter((y) => !existingYears.has(y.yearNumber));

      if (toCreate.length === 0) {
        throw new AppError(
          409,
          "All selected years already exist in this batch."
        );
      }

      const created = await prisma.$transaction(async (tx) => {
        const items = [];
        for (const yr of toCreate) {
          const createdYear = await tx.year.create({
            data: {
              batchId: data.batchId,
              yearNumber: yr.yearNumber,
              label: yr.label,
            },
          });
          await ensureSemestersForYear(tx, createdYear.id, createdYear.yearNumber);
          items.push(createdYear);
        }
        return items;
      });

      await writeAuditLog({
        organizationId: orgId,
        actorUserId: user.id,
        action: "NODES_BATCH_CREATED",
        targetType: "Year",
        targetId: data.batchId,
        metadata: { yearNumbers: created.map((y) => y.yearNumber) },
      });
      return NextResponse.json(
        {
          nodes: created,
          createdCount: created.length,
          skippedCount: deduped.length - created.length,
        },
        { status: 201 }
      );
    }

    if (data.nodeType === "SECTIONS") {
      const hierarchy = await resolveNodeHierarchy(orgId, "YEAR", data.yearId);
      await requireScopedPermission(user.id, orgId, "MANAGE_STRUCTURE", hierarchy);

      const deduped = [...new Set(data.names.map((n) => n.trim().toUpperCase()).filter(Boolean))];
      const existing = await prisma.section.findMany({
        where: { yearId: data.yearId },
        select: { name: true },
      });
      const existingNames = new Set(existing.map((s) => s.name.toUpperCase()));
      const toCreate = deduped.filter((name) => !existingNames.has(name));

      if (toCreate.length === 0) {
        throw new AppError(
          409,
          "All entered sections already exist in this year."
        );
      }

      const created = await prisma.$transaction(async (tx) => {
        const items = [];
        for (const name of toCreate) {
          items.push(
            await tx.section.create({
              data: { yearId: data.yearId, name },
            })
          );
        }
        return items;
      });

      await writeAuditLog({
        organizationId: orgId,
        actorUserId: user.id,
        action: "NODES_BATCH_CREATED",
        targetType: "Section",
        targetId: data.yearId,
        metadata: { names: toCreate },
      });
      return NextResponse.json(
        {
          nodes: created,
          createdCount: created.length,
          skippedCount: deduped.length - created.length,
        },
        { status: 201 }
      );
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
