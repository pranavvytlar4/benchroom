import { NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { normalizeUsername } from "@/lib/validators";
import { AppError, handleApiError } from "@/server/errors";

export async function GET(
  _request: Request,
  context: { params: Promise<{ username: string }> }
) {
  try {
    const { username } = await context.params;
    const prisma = getPrisma();

    const user = await prisma.user.findUnique({
      where: { username: normalizeUsername(username) },
      include: {
        memberships: {
          where: { status: "ACTIVE" },
          include: {
            organization: { select: { id: true, name: true, slug: true } },
            role: { select: { name: true } },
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
          },
        },
        projectMemberships: {
          where: {
            status: "ACCEPTED",
            project: { archivedAt: null },
          },
          include: {
            project: {
              select: {
                id: true,
                title: true,
                description: true,
                domain: true,
                techStack: true,
                githubUrl: true,
                status: true,
                visibility: true,
              },
            },
          },
        },
      },
    });

    if (!user) throw new AppError(404, "User profile not found.");

    const privacy = (user.privacySettings ?? {}) as {
      showEmail?: boolean;
      showPhone?: boolean;
      showProjects?: boolean;
    };

    return NextResponse.json({
      profile: {
        name: user.name,
        username: user.username,
        photoUrl: user.photoUrl,
        coverUrl: user.coverUrl,
        bio: user.bio,
        skills: user.skills,
        githubUrl: user.githubUrl,
        linkedinUrl: user.linkedinUrl,
        email: privacy.showEmail ? user.email : null,
        phone: privacy.showPhone ? user.phone : null,
        organizations: user.memberships.map((m) => ({
          organizationName: m.organization.name,
          roleName: m.role.name,
          rollNumber: m.rollNumber,
          section: m.section
            ? `${m.section.year.batch.department.regulation.name} → ${m.section.year.batch.department.code} → ${m.section.year.batch.name} → ${m.section.year.label} → ${m.section.name}`
            : null,
        })),
        projects:
          privacy.showProjects !== false
            ? user.projectMemberships.map((pm) => ({
                role: pm.role,
                ...pm.project,
              }))
            : [],
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
