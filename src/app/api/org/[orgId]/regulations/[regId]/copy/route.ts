import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireScopedPermission,
  writeAuditLog,
} from "@/server/rbac";
import { copyStructureSubtree } from "@/server/structure-copy";

const copyRegulationSchema = z.object({
  targetName: z.string().trim().min(2).max(64),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ orgId: string; regId: string }> }
) {
  try {
    const { orgId, regId } = await context.params;
    const user = await requireAuthenticatedUser();
    await requireScopedPermission(user.id, orgId, "MANAGE_STRUCTURE", {
      organizationId: orgId,
    });

    const { targetName } = copyRegulationSchema.parse(await request.json());
    const summary = await copyStructureSubtree({
      organizationId: orgId,
      actorUserId: user.id,
      sourceType: "REGULATION",
      sourceId: regId,
      targetType: "ORGANIZATION",
      targetId: orgId,
      targetName: targetName.trim(),
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "REGULATION_COPIED",
      targetType: "Regulation",
      targetId: summary.targetId,
      metadata: {
        sourceRegulationId: regId,
        targetName: targetName.trim(),
      },
    });

    return NextResponse.json(
      { regulation: { id: summary.targetId, name: targetName.trim() }, summary },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
