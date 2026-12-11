import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import {
  buildMembershipScopeWhere,
  canAccessScopedResource,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { normalizeRollNumber, normalizeUsername } from "@/lib/validators";
import { AppError, handleApiError } from "@/server/errors";
import { createNotifications } from "@/server/notifications";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  resolveNodeHierarchy,
} from "@/server/rbac";

const inviteTeammateSchema = z.object({
  userId: z.string().optional(),
  query: z.string().trim().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuthenticatedUser();
    const body = inviteTeammateSchema.parse(await request.json());

    const prisma = getPrisma();
    const project = await prisma.project.findFirst({
      where: { id, archivedAt: null },
      include: { members: true },
    });
    if (!project) throw new AppError(404, "Project not found.");

    const memberCtx = await requireOrgMember(user.id, project.organizationId);
    const scope = scopeProfileFromMemberCtx(memberCtx);
    const hierarchy = await resolveNodeHierarchy(
      project.organizationId,
      "SECTION",
      project.sectionId
    );
    if (!canAccessScopedResource(scope, hierarchy)) {
      throw new AppError(403, "This project belongs to another section.");
    }

    const isLead = project.members.some(
      (m) => m.userId === user.id && m.role === "LEAD" && m.status === "ACCEPTED"
    );
    if (!isLead) {
      throw new AppError(403, "Only the team lead can invite teammates.");
    }

    const occupiedCount = project.members.filter(
      (m) => m.status === "ACCEPTED" || m.status === "INVITED"
    ).length;
    if (occupiedCount >= project.maxTeamSize) {
      throw new AppError(
        400,
        `Team limit reached (${project.maxTeamSize} members). Only your faculty mentor or HOD can increase this limit.`
      );
    }

    const memberScopeWhere = buildMembershipScopeWhere(scope);
    let targetMembership = null;
    if (body.userId) {
      targetMembership = await prisma.membership.findFirst({
        where: {
          AND: [
            memberScopeWhere,
            {
              userId: body.userId,
              status: "ACTIVE",
            },
          ],
        },
        include: { user: { select: { id: true, name: true, username: true } } },
      });
    } else if (body.query) {
      const normalizedUser = normalizeUsername(body.query);
      const normalizedRoll = normalizeRollNumber(body.query);
      targetMembership = await prisma.membership.findFirst({
        where: {
          AND: [
            memberScopeWhere,
            {
              status: "ACTIVE",
              OR: [
                { rollNumber: normalizedRoll },
                { user: { username: normalizedUser } },
              ],
            },
          ],
        },
        include: { user: { select: { id: true, name: true, username: true } } },
      });
    }

    if (!targetMembership) {
      throw new AppError(
        404,
        "No active organization member found matching that username or roll number."
      );
    }

    const existing = project.members.find(
      (m) => m.userId === targetMembership.userId
    );
    if (existing && existing.status !== "DECLINED") {
      throw new AppError(
        409,
        "This member is already invited or on the project team."
      );
    }

    const memberRecord = existing
      ? await prisma.projectMember.update({
          where: { id: existing.id },
          data: { status: "INVITED", invitedById: user.id },
          include: {
            user: { select: { id: true, name: true, username: true } },
          },
        })
      : await prisma.projectMember.create({
          data: {
            projectId: project.id,
            userId: targetMembership.userId,
            role: "MEMBER",
            status: "INVITED",
            invitedById: user.id,
          },
          include: {
            user: { select: { id: true, name: true, username: true } },
          },
        });

    await createNotifications({
      organizationId: project.organizationId,
      userIds: [targetMembership.userId],
      type: "TEAM_INVITE",
      title: `Team invite: ${project.title}`,
      body: `${user.name || user.username} invited you to join their project team.`,
      linkUrl: `/projects/${project.id}/team`,
    });

    return NextResponse.json({ member: memberRecord }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
