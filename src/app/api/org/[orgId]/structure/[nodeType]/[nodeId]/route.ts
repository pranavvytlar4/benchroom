import { NextResponse } from "next/server";
import { z } from "zod";
import type { ScopeLevel } from "@/lib/rbac";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireScopedPermission,
  resolveNodeHierarchy,
  writeAuditLog,
} from "@/server/rbac";

const updateNodeSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  code: z.string().trim().min(1).max(16).optional(),
  label: z.string().trim().min(1).max(32).optional(),
  archived: z.boolean().optional(),
});

const NODE_TYPE_MAP: Record<string, ScopeLevel> = {
  regulation: "REGULATION",
  department: "DEPARTMENT",
  batch: "BATCH",
  year: "YEAR",
  section: "SECTION",
};

export async function PATCH(
  request: Request,
  context: {
    params: Promise<{ orgId: string; nodeType: string; nodeId: string }>;
  }
) {
  try {
    const { orgId, nodeType, nodeId } = await context.params;
    const normalizedType = nodeType.toLowerCase();
    const user = await requireAuthenticatedUser();
    const prisma = getPrisma();

    if (normalizedType === "semester") {
      const sem = await prisma.semester.findFirst({
        where: {
          id: nodeId,
          year: { batch: { department: { regulation: { organizationId: orgId } } } },
        },
        select: { id: true, yearId: true },
      });
      if (!sem) {
        throw new AppError(404, "Semester not found.");
      }

      const hierarchy = await resolveNodeHierarchy(orgId, "YEAR", sem.yearId);
      await requireScopedPermission(user.id, orgId, "MANAGE_STRUCTURE", hierarchy);

      const body = updateNodeSchema.parse(await request.json());
      const archivedValue =
        body.archived === undefined ? undefined : body.archived ? new Date() : null;

      const updated = await prisma.semester.update({
        where: { id: nodeId },
        data: {
          ...(body.label || body.name ? { label: (body.label || body.name)!.trim() } : {}),
          ...(archivedValue !== undefined ? { archivedAt: archivedValue } : {}),
        },
      });

      await writeAuditLog({
        organizationId: orgId,
        actorUserId: user.id,
        action:
          body.archived === true
            ? "NODE_ARCHIVED"
            : body.archived === false
              ? "NODE_RESTORED"
              : "NODE_UPDATED",
        targetType: "SEMESTER",
        targetId: nodeId,
        metadata: body,
      });

      return NextResponse.json({ node: updated });
    }

    const mappedLevel = NODE_TYPE_MAP[normalizedType];
    if (!mappedLevel) {
      throw new AppError(400, "Invalid structure node type.");
    }

    const hierarchy = await resolveNodeHierarchy(orgId, mappedLevel, nodeId);
    await requireScopedPermission(user.id, orgId, "MANAGE_STRUCTURE", hierarchy);

    const body = updateNodeSchema.parse(await request.json());
    const archivedValue =
      body.archived === undefined ? undefined : body.archived ? new Date() : null;

    let updated: unknown;

    if (mappedLevel === "REGULATION") {
      updated = await prisma.regulation.update({
        where: { id: nodeId },
        data: {
          ...(body.name ? { name: body.name.trim() } : {}),
          ...(archivedValue !== undefined ? { archivedAt: archivedValue } : {}),
        },
      });
    } else if (mappedLevel === "DEPARTMENT") {
      updated = await prisma.department.update({
        where: { id: nodeId },
        data: {
          ...(body.name ? { name: body.name.trim() } : {}),
          ...(body.code ? { code: body.code.toUpperCase() } : {}),
          ...(archivedValue !== undefined ? { archivedAt: archivedValue } : {}),
        },
      });
    } else if (mappedLevel === "BATCH") {
      updated = await prisma.batch.update({
        where: { id: nodeId },
        data: {
          ...(body.name ? { name: body.name.trim() } : {}),
          ...(archivedValue !== undefined ? { archivedAt: archivedValue } : {}),
        },
      });
    } else if (mappedLevel === "YEAR") {
      updated = await prisma.year.update({
        where: { id: nodeId },
        data: {
          ...(body.label || body.name ? { label: body.label || body.name } : {}),
          ...(archivedValue !== undefined ? { archivedAt: archivedValue } : {}),
        },
      });
    } else {
      updated = await prisma.section.update({
        where: { id: nodeId },
        data: {
          ...(body.name ? { name: body.name.toUpperCase() } : {}),
          ...(archivedValue !== undefined ? { archivedAt: archivedValue } : {}),
        },
      });
    }

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action:
        body.archived === true
          ? "NODE_ARCHIVED"
          : body.archived === false
            ? "NODE_RESTORED"
            : "NODE_UPDATED",
      targetType: mappedLevel,
      targetId: nodeId,
      metadata: body,
    });

    return NextResponse.json({ node: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
