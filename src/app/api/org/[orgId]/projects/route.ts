import { NextResponse } from "next/server";
import { z } from "zod";
import {
  isValidGithubUrl,
  validateContentUpload,
} from "@/lib/upload-rules";
import {
  buildSectionResourceWhere,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { isFacultyOrStaffRole } from "@/lib/rbac";
import { parseOrgSettings } from "@/server/active-context";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  requireScopedPermission,
  resolveNodeHierarchy,
  writeAuditLog,
} from "@/server/rbac";
import { validateAssignedSubjectFaculty } from "@/server/org-queries";

const createProjectSchema = z
  .object({
    sectionId: z.string().min(1),
    subjectId: z.string().nullable().optional(),
    scheduleId: z.string().nullable().optional(),
    mentorId: z.string().nullable().optional(),
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().min(5).max(3000),
    techStack: z.array(z.string().trim().max(40)).default([]),
    domain: z.string().trim().min(2).max(60),
    githubUrl: z
      .string()
      .trim()
      .optional()
      .default("")
      .refine(
        (val) => !val || isValidGithubUrl(val),
        "Must be a valid GitHub repository URL (https://github.com/owner/repo)."
      ),
    demoUrl: z.string().trim().optional().default(""),
    reportUrl: z.string().trim().optional().default(""),
    reportFileName: z.string().trim().max(200).optional().default(""),
    reportMimeType: z.string().trim().max(150).optional().default(""),
    reportSizeBytes: z.coerce.number().int().positive().nullable().optional(),
    pptUrl: z.string().trim().optional().default(""),
    pptFileName: z.string().trim().max(200).optional().default(""),
    pptMimeType: z.string().trim().max(150).optional().default(""),
    pptSizeBytes: z.coerce.number().int().positive().nullable().optional(),
    projectFileUrl: z.string().trim().optional().default(""),
    projectFileName: z.string().trim().max(200).optional().default(""),
    projectFileMimeType: z.string().trim().max(150).optional().default(""),
    projectFileSizeBytes: z.coerce.number().int().positive().nullable().optional(),
    status: z.enum(["IDEA", "IN_PROGRESS", "SUBMITTED", "COMPLETED"]).default("IDEA"),
    visibility: z
      .enum(["TEAM_ONLY", "SECTION", "DEPARTMENT", "ORGANIZATION"])
      .default("SECTION"),
  })
  .superRefine((data, ctx) => {
    if (
      !data.githubUrl &&
      !data.projectFileUrl &&
      !data.pptUrl &&
      !data.reportUrl
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["githubUrl"],
        message:
          "Provide a GitHub repository URL or attach at least one project file, PPT, or report.",
      });
    }
  });

export async function GET(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();
    const memberCtx = await requireOrgMember(user.id, orgId);
    const scope = scopeProfileFromMemberCtx(memberCtx);
    const isLimitedStudent = !isFacultyOrStaffRole(
      memberCtx.roleName,
      memberCtx.authority.permissions
    );

    const url = new URL(request.url);
    const q = url.searchParams.get("q")?.trim() ?? "";
    const status = url.searchParams.get("status")?.trim() || undefined;
    const domain = url.searchParams.get("domain")?.trim() || undefined;
    const sectionId = url.searchParams.get("sectionId")?.trim() || undefined;
    const mine = url.searchParams.get("mine") === "true";

    const prisma = getPrisma();
    const projects = await prisma.project.findMany({
      where: {
        AND: [
          buildSectionResourceWhere(scope),
          {
            archivedAt: null,
            ...(isLimitedStudent
              ? {
                  OR: [
                    { visibility: { not: "TEAM_ONLY" as const } },
                    { members: { some: { userId: user.id } } },
                  ],
                }
              : {}),
            ...(status
              ? {
                  status: status as
                    | "IDEA"
                    | "IN_PROGRESS"
                    | "SUBMITTED"
                    | "COMPLETED",
                }
              : {}),
            ...(domain ? { domain: { contains: domain, mode: "insensitive" } } : {}),
            ...(sectionId ? { sectionId } : {}),
            ...(mine
              ? {
                  members: {
                    some: { userId: user.id, status: { in: ["ACCEPTED", "INVITED"] } },
                  },
                }
              : {}),
            ...(q
              ? {
                  OR: [
                    { title: { contains: q, mode: "insensitive" } },
                    { description: { contains: q, mode: "insensitive" } },
                    { domain: { contains: q, mode: "insensitive" } },
                    { techStack: { has: q } },
                  ],
                }
              : {}),
          },
        ],
      },
      orderBy: { createdAt: "desc" },
      include: {
        section: {
          select: {
            id: true,
            name: true,
            year: {
              select: {
                label: true,
                batch: {
                  select: {
                    name: true,
                    department: { select: { code: true } },
                  },
                },
              },
            },
          },
        },
        subject: { select: { id: true, name: true, code: true } },
        mentor: { select: { id: true, name: true, username: true } },
        createdBy: {
          select: {
            id: true,
            name: true,
            username: true,
            email: true,
            memberships: {
              where: { organizationId: orgId },
              select: {
                rollNumber: true,
                employeeId: true,
                role: { select: { name: true } },
              },
            },
          },
        },
        reports: {
          orderBy: { createdAt: "desc" },
          include: {
            reporter: { select: { id: true, name: true, username: true } },
            resolvedBy: { select: { id: true, name: true, username: true } },
          },
        },
        members: {
          include: {
            user: {
              select: { id: true, name: true, username: true, photoUrl: true },
            },
          },
        },
      },
    });

    return NextResponse.json({ projects });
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
    const body = createProjectSchema.parse(await request.json());

    const hierarchy = await resolveNodeHierarchy(orgId, "SECTION", body.sectionId);
    if (!hierarchy.sectionId) {
      throw new AppError(404, "Selected section not found in this organization.");
    }
    const memberCtx = await requireScopedPermission(
      user.id,
      orgId,
      "ADD_PROJECT",
      hierarchy
    );
    const isFaculty = isFacultyOrStaffRole(
      memberCtx.roleName,
      memberCtx.authority.permissions
    );
    if (
      !isFaculty &&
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

    const prisma = getPrisma();
    const [org, subject] = await Promise.all([
      prisma.organization.findUniqueOrThrow({
        where: { id: orgId },
        select: { settings: true },
      }),
      body.subjectId
        ? prisma.subject.findFirst({
            where: {
              id: body.subjectId,
              organizationId: orgId,
              sectionId: body.sectionId,
            },
            select: { maxTeamSize: true },
          })
        : Promise.resolve(null),
    ]);
    if (body.subjectId && !subject) {
      throw new AppError(
        400,
        "Selected subject does not belong to the chosen section."
      );
    }
    if (body.mentorId) {
      await validateAssignedSubjectFaculty(orgId, [body.mentorId], [hierarchy]);
    }

    const settings = parseOrgSettings(org.settings);
    const maxTeamSize = subject?.maxTeamSize ?? settings.defaultMaxTeamSize;

    const attachmentChecks: Array<{
      kind: "PROJECT_FILE" | "PROJECT_PPT" | "PROJECT_REPORT";
      url: string;
      name: string;
      mime: string;
      size: number | null | undefined;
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

    for (const att of attachmentChecks) {
      if (att.url && att.name && att.size) {
        const res = validateContentUpload({
          contentType: att.kind,
          fileName: att.name,
          mimeType: att.mime || "application/octet-stream",
          sizeBytes: att.size,
          maxUploadMb: settings.maxUploadMb,
        });
        if (!res.valid) {
          throw new AppError(400, res.error);
        }
      }
    }

    const project = await prisma.$transaction(async (tx) => {
      const created = await tx.project.create({
        data: {
          organizationId: orgId,
          sectionId: body.sectionId,
          subjectId: body.subjectId || null,
          scheduleId: body.scheduleId || null,
          mentorId: body.mentorId || null,
          title: body.title,
          description: body.description,
          techStack: body.techStack.filter(Boolean),
          domain: body.domain,
          githubUrl: body.githubUrl || null,
          demoUrl: body.demoUrl || null,
          reportUrl: body.reportUrl || null,
          reportFileName: body.reportFileName || null,
          reportMimeType: body.reportMimeType || null,
          reportSizeBytes: body.reportSizeBytes ?? null,
          pptUrl: body.pptUrl || null,
          pptFileName: body.pptFileName || null,
          pptMimeType: body.pptMimeType || null,
          pptSizeBytes: body.pptSizeBytes ?? null,
          projectFileUrl: body.projectFileUrl || null,
          projectFileName: body.projectFileName || null,
          projectFileMimeType: body.projectFileMimeType || null,
          projectFileSizeBytes: body.projectFileSizeBytes ?? null,
          status: body.status,
          visibility: body.visibility,
          maxTeamSize,
          createdById: user.id,
        },
      });

      await tx.projectMember.create({
        data: {
          projectId: created.id,
          userId: user.id,
          role: "LEAD",
          status: "ACCEPTED",
        },
      });

      return created;
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "PROJECT_CREATED",
      targetType: "Project",
      targetId: project.id,
      metadata: { title: project.title, githubUrl: project.githubUrl },
    });

    return NextResponse.json({ project }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
