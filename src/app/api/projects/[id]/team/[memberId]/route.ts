import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import { requireAuthenticatedUser } from "@/server/rbac";

const teamActionSchema = z.object({
  action: z.enum([
    "ACCEPT",
    "DECLINE",
    "TRANSFER_LEAD",
    "REMOVE",
    "LEAVE",
  ]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; memberId: string }> }
) {
  try {
    const { id, memberId } = await context.params;
    const user = await requireAuthenticatedUser();
    const { action } = teamActionSchema.parse(await request.json());

    const prisma = getPrisma();
    const project = await prisma.project.findFirst({
      where: { id, archivedAt: null },
      include: { members: true },
    });
    if (!project) throw new AppError(404, "Project not found.");

    const target = project.members.find((m) => m.id === memberId);
    if (!target) throw new AppError(404, "Team member record not found.");

    const actor = project.members.find(
      (m) => m.userId === user.id && m.status === "ACCEPTED"
    );

    if (action === "ACCEPT" || action === "DECLINE") {
      if (target.userId !== user.id) {
        throw new AppError(403, "Only the invited user can respond.");
      }
      if (action === "ACCEPT") {
        const acceptedCount = project.members.filter(
          (m) => m.status === "ACCEPTED"
        ).length;
        if (acceptedCount >= project.maxTeamSize) {
          throw new AppError(400, "Team has already reached maximum size.");
        }
      }
      const updated = await prisma.projectMember.update({
        where: { id: target.id },
        data: { status: action === "ACCEPT" ? "ACCEPTED" : "DECLINED" },
      });
      return NextResponse.json({ member: updated });
    }

    if (action === "LEAVE") {
      if (target.userId !== user.id) {
        throw new AppError(403, "You can only leave for yourself.");
      }
      if (target.role === "LEAD") {
        throw new AppError(
          400,
          "Transfer team leadership to another accepted member before leaving."
        );
      }
      await prisma.projectMember.delete({ where: { id: target.id } });
      return NextResponse.json({ ok: true });
    }

    if (!actor || actor.role !== "LEAD") {
      throw new AppError(403, "Only the team lead can perform this action.");
    }

    if (action === "REMOVE") {
      if (target.userId === user.id) {
        throw new AppError(400, "Lead cannot remove themselves.");
      }
      await prisma.projectMember.delete({ where: { id: target.id } });
      return NextResponse.json({ ok: true });
    }

    // TRANSFER_LEAD
    if (target.status !== "ACCEPTED") {
      throw new AppError(400, "Target member must accept the invite first.");
    }
    await prisma.$transaction([
      prisma.projectMember.update({
        where: { id: actor.id },
        data: { role: "MEMBER" },
      }),
      prisma.projectMember.update({
        where: { id: target.id },
        data: { role: "LEAD" },
      }),
    ]);

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
