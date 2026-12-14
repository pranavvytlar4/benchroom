import { NextResponse } from "next/server";
import { z } from "zod";
import {
  canDeleteProjectRecord,
  canEditProjectRecord,
  hasScopedPermission,
  isFacultyOrStaffRole,
} from "@/lib/rbac";
import {
  canMemberAccessProjectRecord,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import {
  getGithubZipDownloadUrl,
  isValidGithubUrl,
  validateContentUpload,
} from "@/lib/upload-rules";
import { getPrisma } from "@/lib/prisma";
import { parseOrgSettings } from "@/server/active-context";
import { AppError, handleApiError } from "@/server/errors";
import { validateAssignedSubjectFaculty } from "@/server/org-queries";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  resolveNodeHierarchy,
  writeAuditLog,
} from "@/server/rbac";
import { resolveDownloadUrl } from "@/server/storage";

const updateProjectSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().min(5).max(3000).optional(),
  techStack: z.array(z.string().trim().max(40)).optional(),
  domain: z.string().trim().min(2).max(60).optional(),
  githubUrl: z
    .string()
    .trim()
    .nullable()
    .optional()
    .refine(
      (val) => !val || isValidGithubUrl(val),
      "Must be a valid GitHub repository URL."
    ),
  demoUrl: z.string().trim().nullable().optional(),
  reportUrl: z.string().trim().nullable().optional(),
  reportFileName: z.string().trim().max(200).nullable().optional(),
  reportMimeType: z.string().trim().max(150).nullable().optional(),
  reportSizeBytes: z.coerce.number().int().positive().nullable().optional(),
  pptUrl: z.string().trim().nullable().optional(),
  pptFileName: z.string().trim().max(200).nullable().optional(),
  pptMimeType: z.string().trim().max(150).nullable().optional(),
  pptSizeBytes: z.coerce.number().int().positive().nullable().optional(),
  projectFileUrl: z.string().trim().nullable().optional(),
  projectFileName: z.string().trim().max(200).nullable().optional(),
  projectFileMimeType: z.string().trim().max(150).nullable().optional(),
  projectFileSizeBytes: z.coerce.number().int().positive().nullable().optional(),
  subjectId: z.string().nullable().optional(),
  status: z.enum(["IDEA", "IN_PROGRESS", "SUBMITTED", "COMPLETED"]).optional(),
  visibility: z
    .enum(["TEAM_ONLY", "SECTION", "DEPARTMENT", "ORGANIZATION"])
    .optional(),
  mentorId: z.string().nullable().optional(),
  maxTeamSize: z.coerce.number().int().min(1).max(20).optional(),
  archived: z.boolean().optional(),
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
        reports: {
          orderBy: { createdAt: "desc" },
          include: {
            reporter: { select: { id: true, name: true, username: true } },
            resolvedBy: { select: { id: true, name: true, username: true } },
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
      !canMemberAccessProjectRecord({
        scope,
        target: {
          organizationId: project.organizationId,
          regulationId: project.section.year.batch.department.regulation.id,
          departmentId: project.section.year.batch.department.id,
          batchId: project.section.year.batch.id,
          yearId: project.section.year.id,
          sectionId: project.sectionId,
        },
        isTeamMember,
        isFacultyOrMentor: isStaff,
      })
    ) {
      throw new AppError(403, "This project belongs to another section.");
    }

    if (project.visibility === "TEAM_ONLY" && !isTeamMember && !isStaff) {
      throw new AppError(403, "This project is visible only to its team members.");
    }

    return NextResponse.json({
      project: {
        ...project,
        projectFilePreviewUrl: project.projectFileUrl
          ? resolveDownloadUrl(project.projectFileUrl)
          : null,
        pptPreviewUrl: project.pptUrl ? resolveDownloadUrl(project.pptUrl) : null,
        reportPreviewUrl: project.reportUrl
          ? resolveDownloadUrl(project.reportUrl)
          : null,
        githubZipUrl: getGithubZipDownloadUrl(project.githubUrl),
      },
    });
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
      where: { id },
      include: {
        members: { where: { status: "ACCEPTED" } },
      },
    });
    if (!project) throw new AppError(404, "Project not found.");

    const memberCtx = await requireOrgMember(user.id, project.organizationId);
    const scope = scopeProfileFromMemberCtx(memberCtx);
    const body = updateProjectSchema.parse(await request.json());

    if (project.archivedAt && body.archived !== false) {
      throw new AppError(404, "Project not found.");
    }

    const isTeamMember = canEditProjectRecord({
      userId: user.id,
      createdById: project.createdById,
      members: project.members,
    });
    const hierarchy = await resolveNodeHierarchy(
      project.organizationId,
      "SECTION",
      project.sectionId
    );
    const isFacultyOrStaff = isFacultyOrStaffRole(
      memberCtx.roleName,
      memberCtx.authority.permissions
    );
    const isFacultyOrHod =
      project.mentorId === user.id ||
      hasScopedPermission(memberCtx.authority, "MANAGE_STRUCTURE", hierarchy) ||
      hasScopedPermission(memberCtx.authority, "APPROVE_CONTENT", hierarchy);

    if (
      !canMemberAccessProjectRecord({
        scope,
        target: hierarchy,
        isTeamMember,
        isFacultyOrMentor: project.mentorId === user.id || isFacultyOrStaff,
      })
    ) {
      throw new AppError(403, "This project belongs to another section.");
    }

    if (
      !isFacultyOrStaff &&
      (body.visibility === "DEPARTMENT" || body.visibility === "ORGANIZATION")
    ) {
      throw new AppError(
        403,
        "Students can only set project visibility to Section or Team only."
      );
    }
    if (
      memberCtx.authority.scopeType !== "ORG" &&
      body.visibility === "ORGANIZATION"
    ) {
      throw new AppError(
        403,
        "Only organization-scoped admins can set project visibility to Organization."
      );
    }

    if (body.maxTeamSize !== undefined && !isFacultyOrHod) {
      throw new AppError(
        403,
        "Only the faculty mentor, HOD, or Admin can change team size limits."
      );
    }
    if (body.mentorId) {
      await validateAssignedSubjectFaculty(
        project.organizationId,
        [body.mentorId],
        [hierarchy]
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
      body.projectFileUrl !== undefined ||
      body.subjectId !== undefined ||
      body.status !== undefined ||
      body.visibility !== undefined ||
      body.mentorId !== undefined;

    if (editingProjectFields && !isTeamMember) {
      throw new AppError(403, "Only accepted team members can edit this project.");
    }

    if (body.archived !== undefined) {
      const canToggleArchive = canDeleteProjectRecord({
        userId: user.id,
        createdById: project.createdById,
        members: project.members,
        authority: memberCtx.authority,
        target: hierarchy,
      });
      if (!canToggleArchive) {
        throw new AppError(
          403,
          "Only the project creator, team lead, or HOD/Admin can archive or restore this project."
        );
      }
    }

    if (
      (body.projectFileUrl && body.projectFileName && body.projectFileSizeBytes) ||
      (body.pptUrl && body.pptFileName && body.pptSizeBytes) ||
      (body.reportUrl && body.reportFileName && body.reportSizeBytes)
    ) {
      const org = await prisma.organization.findUniqueOrThrow({
        where: { id: project.organizationId },
        select: { settings: true },
      });
      const settings = parseOrgSettings(org.settings);
      const checks: Array<{
        kind: "PROJECT_FILE" | "PROJECT_PPT" | "PROJECT_REPORT";
        url?: string | null;
        name?: string | null;
        mime?: string | null;
        size?: number | null;
      }> = [
        {
          kind: "PROJECT_FILE",
          url: body.projectFileUrl,
          name: body.projectFileName,
          mime: body.projectFileMimeType,
          size: body.projectFileSizeBytes,
        },
        {
          kind: "PROJECT_PPT",
          url: body.pptUrl,
          name: body.pptFileName,
          mime: body.pptMimeType,
          size: body.pptSizeBytes,
        },
        {
          kind: "PROJECT_REPORT",
          url: body.reportUrl,
          name: body.reportFileName,
          mime: body.reportMimeType,
          size: body.reportSizeBytes,
        },
      ];
      for (const att of checks) {
        if (att.url && att.name && att.size) {
          const valid = validateContentUpload({
            contentType: att.kind,
            fileName: att.name,
            mimeType: att.mime || "application/octet-stream",
            sizeBytes: att.size,
            maxUploadMb: settings.maxUploadMb,
          });
          if (!valid.valid) {
            throw new AppError(400, valid.error);
          }
        }
      }
    }

    const updated = await prisma.project.update({
      where: { id: project.id },
      data: {
        ...(body.title ? { title: body.title } : {}),
        ...(body.description ? { description: body.description } : {}),
        ...(body.techStack ? { techStack: body.techStack.filter(Boolean) } : {}),
        ...(body.domain ? { domain: body.domain } : {}),
        ...(body.githubUrl !== undefined
          ? { githubUrl: body.githubUrl || null }
          : {}),
        ...(body.demoUrl !== undefined ? { demoUrl: body.demoUrl || null } : {}),
        ...(body.reportUrl !== undefined
          ? { reportUrl: body.reportUrl || null }
          : {}),
        ...(body.reportFileName !== undefined
          ? { reportFileName: body.reportFileName || null }
          : {}),
        ...(body.reportMimeType !== undefined
          ? { reportMimeType: body.reportMimeType || null }
          : {}),
        ...(body.reportSizeBytes !== undefined
          ? { reportSizeBytes: body.reportSizeBytes ?? null }
          : {}),
        ...(body.pptUrl !== undefined ? { pptUrl: body.pptUrl || null } : {}),
        ...(body.pptFileName !== undefined
          ? { pptFileName: body.pptFileName || null }
          : {}),
        ...(body.pptMimeType !== undefined
          ? { pptMimeType: body.pptMimeType || null }
          : {}),
        ...(body.pptSizeBytes !== undefined
          ? { pptSizeBytes: body.pptSizeBytes ?? null }
          : {}),
        ...(body.projectFileUrl !== undefined
          ? { projectFileUrl: body.projectFileUrl || null }
          : {}),
        ...(body.projectFileName !== undefined
          ? { projectFileName: body.projectFileName || null }
          : {}),
        ...(body.projectFileMimeType !== undefined
          ? { projectFileMimeType: body.projectFileMimeType || null }
          : {}),
        ...(body.projectFileSizeBytes !== undefined
          ? { projectFileSizeBytes: body.projectFileSizeBytes ?? null }
          : {}),
        ...(body.subjectId !== undefined
          ? { subjectId: body.subjectId || null }
          : {}),
        ...(body.status ? { status: body.status } : {}),
        ...(body.visibility ? { visibility: body.visibility } : {}),
        ...(body.mentorId !== undefined ? { mentorId: body.mentorId } : {}),
        ...(body.maxTeamSize !== undefined
          ? { maxTeamSize: body.maxTeamSize }
          : {}),
        ...(body.archived !== undefined
          ? { archivedAt: body.archived ? new Date() : null }
          : {}),
      },
    });

    await writeAuditLog({
      organizationId: project.organizationId,
      actorUserId: user.id,
      action:
        body.archived === true
          ? "PROJECT_ARCHIVED"
          : body.archived === false
            ? "PROJECT_RESTORED"
            : "PROJECT_UPDATED",
      targetType: "Project",
      targetId: project.id,
      metadata: { title: updated.title, status: updated.status },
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
    const scope = scopeProfileFromMemberCtx(memberCtx);
    const hierarchy = await resolveNodeHierarchy(
      project.organizationId,
      "SECTION",
      project.sectionId
    );
    const isTeamMember =
      project.createdById === user.id ||
      project.members.some((m) => m.userId === user.id);
    const isFacultyOrMentor =
      project.mentorId === user.id ||
      isFacultyOrStaffRole(
        memberCtx.roleName,
        memberCtx.authority.permissions
      );

    if (
      !canMemberAccessProjectRecord({
        scope,
        target: hierarchy,
        isTeamMember,
        isFacultyOrMentor,
      })
    ) {
      throw new AppError(403, "This project belongs to another section.");
    }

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
