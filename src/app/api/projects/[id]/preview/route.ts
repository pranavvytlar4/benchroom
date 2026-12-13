import { NextResponse } from "next/server";
import { extractPptxSlides } from "@/lib/pptx-preview";
import { isFacultyOrStaffRole } from "@/lib/rbac";
import {
  canMemberAccessProjectRecord,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import { requireAuthenticatedUser, requireOrgMember } from "@/server/rbac";
import { readStoredFileBuffer, resolveDownloadUrl } from "@/server/storage";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const url = new URL(request.url);
    const kind = url.searchParams.get("kind") === "report" ? "report" : url.searchParams.get("kind") === "file" ? "file" : "ppt";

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

    const fileUrl =
      kind === "report"
        ? project.reportUrl
        : kind === "file"
          ? project.projectFileUrl
          : project.pptUrl;
    const fileName =
      kind === "report"
        ? project.reportFileName ?? "report"
        : kind === "file"
          ? project.projectFileName ?? "project-file"
          : project.pptFileName ?? "presentation";
    const mimeType =
      kind === "report"
        ? project.reportMimeType ?? ""
        : kind === "file"
          ? project.projectFileMimeType ?? ""
          : project.pptMimeType ?? "";

    if (!fileUrl) {
      throw new AppError(404, `No ${kind} attachment found for this project.`);
    }

    const lower = fileName.toLowerCase();
    const isPdf = mimeType.includes("pdf") || lower.endsWith(".pdf") || fileUrl.toLowerCase().endsWith(".pdf");
    const isPptx =
      lower.endsWith(".pptx") ||
      fileUrl.toLowerCase().endsWith(".pptx") ||
      mimeType.includes("presentationml.presentation");

    if (isPdf) {
      return NextResponse.json({
        format: "pdf",
        fileName,
        previewUrl: resolveDownloadUrl(fileUrl),
      });
    }

    if (isPptx) {
      try {
        const buffer = await readStoredFileBuffer(fileUrl);
        const slides = extractPptxSlides(buffer);
        return NextResponse.json({
          format: "pptx",
          fileName,
          slides,
        });
      } catch (err) {
        return NextResponse.json({
          format: "binary",
          fileName,
          previewUrl: resolveDownloadUrl(fileUrl),
          message:
            err instanceof Error
              ? err.message
              : "Could not parse PPTX slide preview.",
        });
      }
    }

    return NextResponse.json({
      format: "binary",
      fileName,
      previewUrl: resolveDownloadUrl(fileUrl),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
