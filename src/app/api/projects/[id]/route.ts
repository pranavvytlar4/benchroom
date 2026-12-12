import { NextResponse } from "next/server";
import { z } from "zod";
import { canDeleteProjectRecord, hasScopedPermission } from "@/lib/rbac";
import {
  canAccessScopedResource,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { isValidGithubUrl } from "@/lib/upload-rules";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  resolveNodeHierarchy,
  writeAuditLog,
} from "@/server/rbac";

const updateProjectSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().min(5).max(3000).optional(),
  techStack: z.array(z.string().trim().max(40)).optional(),
  domain: z.string().trim().min(2).max(60).optional(),
  githubUrl: z
    .string()
    .trim()
    .refine(isValidGithubUrl, "Must be a valid GitHub repository URL.")
    .optional(),
  demoUrl: z.string().trim().nullable().optional(),
  reportUrl: z.string().trim().nullable().optional(),
  pptUrl: z.string().trim().nullable().optional(),
  status: z.enum(["IDEA", "IN_PROGRESS", "SUBMITTED", "COMPLETED"]).optional(),
  visibility: z
    .enum(["TEAM_ONLY", "SECTION", "DEPARTMENT", "ORGANIZATION"])
    .optional(),
  mentorId: z.string().nullable().optional(),
  maxTeamSize: z.coerce.number().int().min(1).max(20).optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuthenticatedUser();
    const prisma = getPrisma();

    const project = await prisma.project.findFirst({
      where: { id, archivedAt: null },
      include: {
        section: {
          include: {
            year: {
              include: {
                batch: {
                  include: {
                    department: { include: { regulation: true } },
                  },
                },
              },
            },
          },
        },
        subject: { select: { id: true, name: true, code: true } },
        schedule: { select: { id: true, title: true, type: true, data: true } },
        mentor: { select: { id: true, name: true, username: true, email: true } },
        createdBy: { select: { id: true, name: true, username: true } },
        members: {
          orderBy: [{ role: "asc" }, { createdAt: "asc" }],
          include: {
            user: {
              select: {
                id: true,
                name: true,
                username: true,
                photoUrl: true,
                memberships: {
                  select: { organizationId: true, rollNumber: true },
                },
              },
            },
          },
        },
        comments: {
          orderBy: { createdAt: "desc" },
          include: {
            author: { select: { id: true, name: true, username: true } },
          },
        },
      },
    });
    if (!project) throw new AppError(404, "Project not found.");

    const memberCtx = await requireOrgMember(user.id, project.organizationId);
    const scope = scopeProfileFromMemberCtx(memberCtx);
    const isTeamMember = project.members.some((m) => m.userId === user.id);
    const isStaff =
      project.mentorId === user.id ||
      hasScopedPermission(memberCtx.authority, "APPROVE_CONTENT", {
        organizationId: project.organizationId,
        regulationId: project.section.year.batch.department.regulation.id,
        departmentId: project.section.year.batch.department.id,
        batchId: project.section.year.batch.id,
        yearId: project.section.year.id,
        sectionId: project.sectionId,
      }) ||
      hasScopedPermission(memberCtx.authority, "MANAGE_STRUCTURE", {
        organizationId: project.organizationId,
        regulationId: project.section.year.batch.department.regulation.id,
        departmentId: project.section.year.batch.department.id,
        batchId: project.section.year.batch.id,
        yearId: project.section.year.id,
        sectionId: project.sectionId,
      });

    if (
      !isTeamMember &&
      !canAccessScopedResource(scope, {
        organizationId: project.organizationId,
        regulationId: project.section.year.batch.department.regulation.id,
        departmentId: project.section.year.batch.department.id,
        batchId: project.section.year.batch.id,
        yearId: project.section.year.id,
        sectionId: project.sectionId,
      })
    ) {
      throw new AppError(403, "This project belongs to another section.");
    }

    if (project.visibility === "TEAM_ONLY" && !isTeamMember && !isStaff) {
      throw new AppError(403, "This project is visible only to its team members.");
    }

    return NextResponse.json({ project });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuthenticatedUser();
    const prisma = getPrisma();

    const project = await prisma.project.findFirst({
      where: { id, archivedAt: null },
      include: {
        members: { where: { status: "ACCEPTED" } },
      },
    });
    if (!project) throw new AppError(404, "Project not found.");

    const memberCtx = await requireOrgMember(user.id, project.organizationId);
    const body = updateProjectSchema.parse(await request.json());

    const isTeamMember = project.members.some((m) => m.userId === user.id);
    const hierarchy = await resolveNodeHierarchy(
      project.organizationId,
      "SECTION",
      project.sectionId
    );
    const isFacultyOrHod =
      project.mentorId === user.id ||
      hasScopedPermission(memberCtx.authority, "MANAGE_STRUCTURE", hierarchy) ||
      hasScopedPermission(memberCtx.authority, "APPROVE_CONTENT", hierarchy);

    if (body.maxTeamSize !== undefined && !isFacultyOrHod) {
      throw new AppError(
        403,
        "Only the faculty mentor, HOD, or Admin can change team size limits."
      );
    }

    const editingProjectFields =
      body.title !== undefined ||
      body.description !== undefined ||
      body.techStack !== undefined ||
      body.domain !== undefined ||
      body.githubUrl !== undefined ||
      body.demoUrl !== undefined ||
      body.reportUrl !== undefined ||
      body.pptUrl !== undefined ||
      body.status !== undefined ||
      body.visibility !== undefined ||
      body.mentorId !== undefined;

    if (editingProjectFields && !isTeamMember) {
      throw new AppError(403, "Only accepted team members can edit this project.");
    }

    const updated = await prisma.project.update({
      where: { id: project.id },
      data: {
        ...(body.title ? { title: body.title } : {}),
        ...(body.description ? { description: body.description } : {}),
        ...(body.techStack ? { techStack: body.techStack.filter(Boolean) } : {}),
        ...(body.domain ? { domain: body.domain } : {}),
        ...(body.githubUrl ? { githubUrl: body.githubUrl } : {}),
        ...(body.demoUrl !== undefined ? { demoUrl: body.demoUrl || null } : {}),
        ...(body.reportUrl !== undefined
          ? { reportUrl: body.reportUrl || null }
          : {}),
        ...(body.pptUrl !== undefined ? { pptUrl: body.pptUrl || null } : {}),
        ...(body.status ? { status: body.status } : {}),
        ...(body.visibility ? { visibility: body.visibility } : {}),
        ...(body.mentorId !== undefined ? { mentorId: body.mentorId } : {}),
        ...(body.maxTeamSize !== undefined
          ? { maxTeamSize: body.maxTeamSize }
          : {}),
      },
    });

    return NextResponse.json({ project: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuthenticatedUser();
    const prisma = getPrisma();

    const project = await prisma.project.findFirst({
      where: { id, archivedAt: null },
      include: { members: { where: { role: "LEAD", status: "ACCEPTED" } } },
    });
    if (!project) throw new AppError(404, "Project not found.");

    const memberCtx = await requireOrgMember(user.id, project.organizationId);
    const hierarchy = await resolveNodeHierarchy(
      project.organizationId,
      "SECTION",
      project.sectionId
    );

    const canDelete = canDeleteProjectRecord({
      userId: user.id,
      createdById: project.createdById,
      members: project.members,
      authority: memberCtx.authority,
      target: hierarchy,
    });

    if (!canDelete) {
      throw new AppError(
        403,
        "Only the project creator, team lead, or HOD/Admin can delete this project."
      );
    }

    await prisma.project.update({
      where: { id: project.id },
      data: { archivedAt: new Date() },
    });

    await writeAuditLog({
      organizationId: project.organizationId,
      actorUserId: user.id,
      action: "PROJECT_ARCHIVED",
      targetType: "Project",
      targetId: project.id,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
