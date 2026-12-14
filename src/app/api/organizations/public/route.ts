import { connection, NextResponse } from "next/server";
import { getEnvStatus } from "@/lib/env";
import { resolveOrgBrandingDisplayUrl } from "@/lib/org-branding";
import { getPrisma } from "@/lib/prisma";

export async function GET() {
  await connection();
  if (!getEnvStatus().hasDatabase) {
    return NextResponse.json({ organizations: [], configured: false });
  }

  try {
    const prisma = getPrisma();
    const organizations = await prisma.organization.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        slug: true,
        logoUrl: true,
        bannerUrl: true,
        settings: true,
        regulations: {
          where: { archivedAt: null },
          orderBy: { name: "asc" },
          select: {
            id: true,
            name: true,
            departments: {
              where: { archivedAt: null },
              orderBy: { code: "asc" },
              select: {
                id: true,
                name: true,
                code: true,
                batches: {
                  where: { archivedAt: null },
                  orderBy: [{ startYear: "desc" }, { name: "asc" }],
                  select: {
                    id: true,
                    name: true,
                    years: {
                      where: { archivedAt: null },
                      orderBy: { yearNumber: "asc" },
                      select: {
                        id: true,
                        yearNumber: true,
                        label: true,
                        sections: {
                          where: { archivedAt: null },
                          orderBy: { name: "asc" },
                          select: {
                            id: true,
                            name: true,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    return NextResponse.json({
      configured: true,
      organizations: organizations.map((org) => {
        const settings = (org.settings ?? {}) as {
          allowedEmailDomains?: string[];
          inviteOnly?: boolean;
        };
        return {
          id: org.id,
          name: org.name,
          slug: org.slug,
          logoUrl: resolveOrgBrandingDisplayUrl(org.id, org.logoUrl, "logo"),
          bannerUrl: resolveOrgBrandingDisplayUrl(
            org.id,
            org.bannerUrl,
            "banner"
          ),
          allowedEmailDomains: settings.allowedEmailDomains ?? [],
          inviteOnly: Boolean(settings.inviteOnly),
          regulations: org.regulations,
        };
      }),
    });
  } catch (err) {
    console.error("Failed to list organizations:", err);
    return NextResponse.json(
      { error: "Unable to load organizations" },
      { status: 500 }
    );
  }
}
