import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidGithubUrl } from "@/lib/upload-rules";
import {
  buildSectionResourceWhere,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { parseOrgSettings } from "@/server/active-context";
import { handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  requireScopedPermission,
  resolveNodeHierarchy,
  writeAuditLog,
} from "@/server/rbac";

const createProjectSchema = z.object({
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
    .refine(isValidGithubUrl, "Must be a valid GitHub repository URL (https://github.com/owner/repo)."),
  demoUrl: z.string().trim().optional().default(""),
  reportUrl: z.string().trim().optional().default(""),
  pptUrl: z.string().trim().optional().default(""),
  status: z.enum(["IDEA", "IN_PROGRESS", "SUBMITTED", "COMPLETED"]).default("IDEA"),
  visibility: z
    .enum(["TEAM_ONLY", "SECTION", "DEPARTMENT", "ORGANIZATION"])
    .default("SECTION"),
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
    const isLimitedStudent =
      memberCtx.roleName === "Student" || memberCtx.roleName === "CR";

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
        createdBy: { select: { id: true, name: true, username: true } },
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
    await requireScopedPermission(user.id, orgId, "ADD_PROJECT", hierarchy);

    const prisma = getPrisma();
    const [org, subject] = await Promise.all([
      prisma.organization.findUniqueOrThrow({
        where: { id: orgId },
        select: { settings: true },
      }),
      body.subjectId
        ? prisma.subject.findFirst({
            where: { id: body.subjectId, organizationId: orgId },
            select: { maxTeamSize: true },
          })
        : Promise.resolve(null),
    ]);

    const settings = parseOrgSettings(org.settings);
    const maxTeamSize = subject?.maxTeamSize ?? settings.defaultMaxTeamSize;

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
          githubUrl: body.githubUrl,
          demoUrl: body.demoUrl || null,
          reportUrl: body.reportUrl || null,
          pptUrl: body.pptUrl || null,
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
