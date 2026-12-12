import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSafeSession } from "@/auth";
import { OrgSetupWizard } from "@/components/org-setup-wizard";
import { PageSkeleton } from "@/components/page-skeleton";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { BrandHeader } from "@/components/ui/brand-header";
import { getPrisma } from "@/lib/prisma";

async function SetupContent() {
  const session = await getSafeSession();
  if (!session?.user?.id) {
    redirect("/");
  }

  const prisma = getPrisma();
  const [dbUser, memberships] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true },
    }),
    prisma.membership.findMany({
      where: { userId: session.user.id, status: "ACTIVE" },
      select: {
        id: true,
        role: {
          select: {
            permissions: { select: { permissionKey: true } },
          },
        },
      },
    }),
  ]);

  if (!dbUser) {
    redirect("/");
  }

  const hasMembership = memberships.length > 0;
  const canCreateOrg =
    !hasMembership ||
    memberships.some((m) =>
      m.role.permissions.some(
        (p) =>
          p.permissionKey === "MANAGE_ROLES" ||
          p.permissionKey === "MANAGE_STRUCTURE"
      )
    );

  if (!canCreateOrg) {
    redirect("/dashboard");
  }

  return (
    <AuroraBackground subtle className="flex min-h-[100svh] flex-col">
      <BrandHeader
        href={hasMembership ? "/dashboard" : "/"}
        label="Organization Wizard"
      />
      <main id="main-content" className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:py-12">
        <OrgSetupWizard
          backHref={hasMembership ? "/dashboard" : "/"}
          backLabel={hasMembership ? "Back to Dashboard" : "Back to Home"}
        />
      </main>
    </AuroraBackground>
  );
}

export default function SetupPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SetupContent />
    </Suspense>
  );
}
