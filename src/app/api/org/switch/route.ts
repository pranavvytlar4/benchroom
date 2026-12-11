import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ACTIVE_ORG_COOKIE } from "@/server/active-context";
import { handleApiError } from "@/server/errors";
import { requireAuthenticatedUser, requireOrgMember } from "@/server/rbac";

const switchSchema = z.object({
  organizationId: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuthenticatedUser();
    const body = switchSchema.parse(await request.json());
    await requireOrgMember(user.id, body.organizationId);

    const cookieStore = await cookies();
    cookieStore.set(ACTIVE_ORG_COOKIE, body.organizationId, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });

    return NextResponse.json({ ok: true, organizationId: body.organizationId });
  } catch (err) {
    return handleApiError(err);
  }
}
