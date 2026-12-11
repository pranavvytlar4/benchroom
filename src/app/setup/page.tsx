import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSafeSession } from "@/auth";
import { OrgSetupWizard } from "@/components/org-setup-wizard";
import { PageSkeleton } from "@/components/page-skeleton";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { BenchroomLogo } from "@/components/ui/benchroom-logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { getPrisma } from "@/lib/prisma";

async function SetupContent() {
  const session = await getSafeSession();
  if (!session?.user?.id) {
    redirect("/");
  }

  const prisma = getPrisma();
  const memberships = await prisma.membership.findMany({
    where: { userId: session.user.id, status: "ACTIVE" },
    select: {
      id: true,
      role: {
        select: {
          permissions: { select: { permissionKey: true } },
        },
      },
    },
  });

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
      <header className="mx-auto w-full max-w-5xl px-4 pt-4 sm:px-6">
        <div className="studio-card flex items-center justify-between rounded-full px-5 py-2.5">
          <Link
            href={hasMembership ? "/dashboard" : "/"}
            className="flex items-center gap-2.5 text-sm font-semibold text-ink"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent/15 text-ink ring-1 ring-accent/30">
              <BenchroomLogo className="h-3.5 w-3.5" />
            </span>
            <span>Benchroom</span>
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden font-mono text-xs text-ink-muted sm:inline">
              Organization Wizard
            </span>
            <ThemeToggle />
          </div>
        </div>
      </header>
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
