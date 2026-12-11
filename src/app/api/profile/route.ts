import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { handleApiError } from "@/server/errors";
import { requireAuthenticatedUser } from "@/server/rbac";

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  bio: z.string().trim().max(500).optional(),
  phone: z.string().trim().max(24).optional(),
  skills: z.array(z.string().trim().max(40)).max(20).optional(),
  githubUrl: z.string().trim().max(300).optional(),
  linkedinUrl: z.string().trim().max(300).optional(),
  photoUrl: z.string().trim().max(500).optional(),
  coverUrl: z.string().trim().max(500).optional(),
  theme: z.enum(["LIGHT", "DARK", "SYSTEM"]).optional(),
  privacySettings: z
    .object({
      showEmail: z.boolean(),
      showPhone: z.boolean(),
      showProjects: z.boolean(),
    })
    .optional(),
});

export async function GET() {
  try {
    const user = await requireAuthenticatedUser();
    const prisma = getPrisma();
    const profile = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: {
        id: true,
        email: true,
        name: true,
        username: true,
        photoUrl: true,
        coverUrl: true,
        bio: true,
        phone: true,
        skills: true,
        githubUrl: true,
        linkedinUrl: true,
        theme: true,
        privacySettings: true,
      },
    });
    return NextResponse.json({ profile });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuthenticatedUser();
    const body = updateProfileSchema.parse(await request.json());
    const prisma = getPrisma();

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(body.name ? { name: body.name } : {}),
        ...(body.bio !== undefined ? { bio: body.bio || null } : {}),
        ...(body.phone !== undefined ? { phone: body.phone || null } : {}),
        ...(body.skills !== undefined
          ? { skills: body.skills.filter(Boolean) }
          : {}),
        ...(body.githubUrl !== undefined
          ? { githubUrl: body.githubUrl || null }
          : {}),
        ...(body.linkedinUrl !== undefined
          ? { linkedinUrl: body.linkedinUrl || null }
          : {}),
        ...(body.photoUrl !== undefined
          ? { photoUrl: body.photoUrl || null }
          : {}),
        ...(body.coverUrl !== undefined
          ? { coverUrl: body.coverUrl || null }
          : {}),
        ...(body.theme ? { theme: body.theme } : {}),
        ...(body.privacySettings !== undefined
          ? { privacySettings: body.privacySettings }
          : {}),
      },
    });

    return NextResponse.json({ profile: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
