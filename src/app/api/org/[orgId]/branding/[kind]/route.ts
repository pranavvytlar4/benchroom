import { NextResponse } from "next/server";
import {
  inferImageContentTypeFromName,
  isValidOrgBrandingUrl,
} from "@/lib/org-branding";
import { getPrisma } from "@/lib/prisma";
import { readStoredFileBuffer } from "@/server/storage";

export async function GET(
  _request: Request,
  context: { params: Promise<{ orgId: string; kind: string }> }
) {
  const { orgId, kind } = await context.params;
  if (kind !== "logo" && kind !== "banner") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const prisma = getPrisma();
  const org = await prisma.organization.findUnique({
    where: { id: orgId },
    select: { logoUrl: true, bannerUrl: true },
  });

  const storedUrl = kind === "logo" ? org?.logoUrl : org?.bannerUrl;
  if (!org || !storedUrl || !isValidOrgBrandingUrl(orgId, storedUrl)) {
    return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  }

  if (storedUrl.startsWith("https://") || storedUrl.startsWith("http://")) {
    return NextResponse.redirect(storedUrl, { status: 302 });
  }

  try {
    const buffer = await readStoredFileBuffer(storedUrl);
    const contentType = inferImageContentTypeFromName(storedUrl);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          contentType === "application/octet-stream" ? "image/png" : contentType,
        "Content-Disposition": "inline",
        "Cache-Control": "public, max-age=300, stale-while-revalidate=60",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Asset unavailable" }, { status: 404 });
  }
}
