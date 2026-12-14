import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import {
  normalizeDisplayName,
  normalizeUsername,
  optionalHttpUrlSchema,
  USERNAME_REGEX,
} from "@/lib/validators";
import { AppError, handleApiError } from "@/server/errors";
import { requireAuthenticatedUser } from "@/server/rbac";

const updateProfileSchema = z.object({
  name: z.string().trim().min(2, "Full name must be at least 2 characters.").max(80).optional(),
  username: z
    .string()
    .trim()
    .regex(USERNAME_REGEX, "Username must be 3-20 characters (letters, numbers, underscore).")
    .optional(),
  bio: z.string().trim().max(500).optional(),
  phone: z.string().trim().max(24).optional(),
  skills: z.array(z.string().trim().max(40)).max(20).optional(),
  githubUrl: optionalHttpUrlSchema.max(300).optional(),
  linkedinUrl: optionalHttpUrlSchema.max(300).optional(),
  photoUrl: optionalHttpUrlSchema.max(500).optional(),
  coverUrl: optionalHttpUrlSchema.max(500).optional(),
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
    const profile = await prisma.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        email: true,
        name: true,
        username: true,
        passwordHash: true,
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
    if (!profile) {
      throw new AppError(401, "Your session has expired. Please sign in again.");
    }
    const { passwordHash, ...safeProfile } = profile;
    return NextResponse.json({
      profile: {
        ...safeProfile,
        hasPassword: Boolean(passwordHash),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuthenticatedUser();
    const body = updateProfileSchema.parse(await request.json());
    const prisma = getPrisma();
    const existing = await prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true },
    });
    if (!existing) {
      throw new AppError(401, "Your session has expired. Please sign in again.");
    }

    let normalizedUsername: string | undefined;

    if (body.username !== undefined) {
      normalizedUsername = normalizeUsername(body.username);
      const conflict = await prisma.user.findFirst({
        where: {
          username: normalizedUsername,
          NOT: { id: user.id },
        },
        select: { id: true },
      });
      if (conflict) {
        throw new AppError(409, `Username @${normalizedUsername} is already taken.`);
      }
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(body.name
          ? { name: normalizeDisplayName(body.name) || body.name }
          : {}),
        ...(normalizedUsername ? { username: normalizedUsername } : {}),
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
