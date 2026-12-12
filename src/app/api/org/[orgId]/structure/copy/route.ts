import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireScopedPermission,
  resolveNodeHierarchy,
  writeAuditLog,
} from "@/server/rbac";
import { copyStructureSubtree } from "@/server/structure-copy";

const copyStructureSchema = z.object({
  sourceType: z.enum([
    "REGULATION",
    "DEPARTMENT",
    "BATCH",
    "YEAR",
    "SEMESTER",
    "SECTION",
  ]),
  sourceId: z.string().min(1),
  targetType: z.enum([
    "ORGANIZATION",
    "REGULATION",
    "DEPARTMENT",
    "BATCH",
    "YEAR",
    "SEMESTER",
    "SECTION",
  ]),
  targetId: z.string().min(1),
  targetName: z.string().trim().min(1).max(100).optional(),
  targetCode: z.string().trim().min(1).max(16).optional(),
  targetYearNumber: z.coerce.number().int().min(1).max(6).optional(),
});

async function resolveCopyNodeHierarchy(
  organizationId: string,
  nodeType:
    | "ORGANIZATION"
    | "REGULATION"
    | "DEPARTMENT"
    | "BATCH"
    | "YEAR"
    | "SEMESTER"
    | "SECTION",
  nodeId: string
) {
  if (nodeType === "ORGANIZATION") {
    return { organizationId };
  }
  if (nodeType === "SEMESTER") {
    const prisma = getPrisma();
    const sem = await prisma.semester.findFirst({
      where: {
        id: nodeId,
        year: {
          batch: { department: { regulation: { organizationId } } },
        },
      },
      select: { yearId: true },
    });
    if (!sem) {
      throw new AppError(404, "Semester not found.");
    }
    return resolveNodeHierarchy(organizationId, "YEAR", sem.yearId);
  }
  return resolveNodeHierarchy(
    organizationId,
    nodeType === "REGULATION"
      ? "REGULATION"
      : nodeType === "DEPARTMENT"
        ? "DEPARTMENT"
        : nodeType === "BATCH"
          ? "BATCH"
          : nodeType === "YEAR"
            ? "YEAR"
            : "SECTION",
    nodeId
  );
}

export async function POST(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const body = copyStructureSchema.parse(await request.json());

    const [sourceHierarchy, targetHierarchy] = await Promise.all([
      resolveCopyNodeHierarchy(orgId, body.sourceType, body.sourceId),
      resolveCopyNodeHierarchy(
        orgId,
        body.targetType,
        body.targetType === "ORGANIZATION" ? orgId : body.targetId
      ),
    ]);

    const user = await requireAuthenticatedUser();

    await Promise.all([
      requireScopedPermission(user.id, orgId, "MANAGE_STRUCTURE", sourceHierarchy),
      requireScopedPermission(user.id, orgId, "MANAGE_STRUCTURE", targetHierarchy),
    ]);

    const summary = await copyStructureSubtree({
      organizationId: orgId,
      actorUserId: user.id,
      sourceType: body.sourceType,
      sourceId: body.sourceId,
      targetType: body.targetType,
      targetId: body.targetType === "ORGANIZATION" ? orgId : body.targetId,
      targetName: body.targetName,
      targetCode: body.targetCode,
      targetYearNumber: body.targetYearNumber,
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "STRUCTURE_COPIED",
      targetType: body.targetType,
      targetId: summary.targetId,
      metadata: {
        sourceType: body.sourceType,
        sourceId: body.sourceId,
        ...summary,
      },
    });

    return NextResponse.json({ ok: true, summary }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
