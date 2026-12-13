import { NextResponse } from "next/server";
import { z } from "zod";
import { isFacultyOrStaffRole } from "@/lib/rbac";
import {
  canMemberAccessProjectRecord,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getGithubZipDownloadUrl } from "@/lib/upload-rules";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import { requireAuthenticatedUser, requireOrgMember } from "@/server/rbac";
import { resolveDownloadUrl } from "@/server/storage";

const downloadSchema = z.object({
  kind: z.enum(["file", "ppt", "report", "github"]).default("file"),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuthenticatedUser();
    const rawBody = await request.json().catch(() => ({}));
    const body = downloadSchema.parse(rawBody);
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
        members: { select: { userId: true } },
      },
    });
    if (!project) throw new AppError(404, "Project not found.");

    const memberCtx = await requireOrgMember(user.id, project.organizationId);
    const scope = scopeProfileFromMemberCtx(memberCtx);
    const isTeamMember =
      project.createdById === user.id ||
      project.members.some((m) => m.userId === user.id);
    const isStaff =
      project.mentorId === user.id ||
      isFacultyOrStaffRole(memberCtx.roleName, memberCtx.authority.permissions);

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

    let rawUrl: string | null = null;
    let fileName = `${project.title.replace(/[^a-zA-Z0-9._-]+/g, "_")}`;

    if (body.kind === "github") {
      rawUrl = getGithubZipDownloadUrl(project.githubUrl);
      fileName = `${fileName}.zip`;
      if (!rawUrl) {
        throw new AppError(404, "No GitHub repository URL is linked to this project.");
      }
    } else if (body.kind === "ppt") {
      rawUrl = project.pptUrl;
      fileName = project.pptFileName || `${fileName}-ppt`;
      if (!rawUrl) {
        throw new AppError(404, "No PPT file is attached to this project.");
      }
    } else if (body.kind === "report") {
      rawUrl = project.reportUrl;
      fileName = project.reportFileName || `${fileName}-report`;
      if (!rawUrl) {
        throw new AppError(404, "No report file is attached to this project.");
      }
    } else {
      rawUrl = project.projectFileUrl;
      fileName = project.projectFileName || fileName;
      if (!rawUrl) {
        throw new AppError(404, "No project file is attached to this project.");
      }
    }

    await prisma.project.update({
      where: { id: project.id },
      data: { downloadCount: { increment: 1 } },
    });

    const downloadUrl =
      body.kind === "github" ? rawUrl : resolveDownloadUrl(rawUrl, 300, true);

    return NextResponse.json({ downloadUrl, fileName });
  } catch (err) {
    return handleApiError(err);
  }
}
