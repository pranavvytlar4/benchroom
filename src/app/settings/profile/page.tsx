import { Suspense } from "react";
import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { getSafeSession } from "@/auth";
import { PageSkeleton } from "@/components/page-skeleton";
import { ProfileSettingsClient } from "@/components/profile-settings-client";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { BrandHeader } from "@/components/ui/brand-header";
import { WorkspaceShell } from "@/components/workspace-shell";
import { getPrisma } from "@/lib/prisma";

async function ProfileSettingsView() {
  const session = await getSafeSession();
  if (!session?.user?.id) {
    redirect("/");
  }

  const prisma = getPrisma();
  const profile = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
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
      passwordHash: true,
      privacySettings: true,
      memberships: {
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          rollNumber: true,
          organization: { select: { name: true } },
          role: { select: { name: true } },
        },
      },
    },
  });

  if (!profile) {
    redirect("/");
  }

  const privacy = (profile.privacySettings ?? {}) as {
    showEmail?: boolean;
    showPhone?: boolean;
    showProjects?: boolean;
  };

  const initialProfile = {
    email: profile.email,
    hasPassword: Boolean(profile.passwordHash),
    name: profile.name,
    username: profile.username,
    photoUrl: profile.photoUrl,
    coverUrl: profile.coverUrl,
    bio: profile.bio,
    phone: profile.phone,
    skills: profile.skills,
    githubUrl: profile.githubUrl,
    linkedinUrl: profile.linkedinUrl,
    theme: profile.theme,
    privacySettings: {
      showEmail: Boolean(privacy.showEmail),
      showPhone: Boolean(privacy.showPhone),
      showProjects: privacy.showProjects !== false,
    },
    memberships: profile.memberships.map((m) => ({
      id: m.id,
      organizationName: m.organization.name,
      roleName: m.role.name,
      rollNumber: m.rollNumber,
    })),
  };

  if (profile.memberships.length > 0) {
    return (
      <WorkspaceShell>
        {() => (
          <ProfileSettingsClient
            initialProfile={initialProfile}
            signOutAction={signOutAction}
          />
        )}
      </WorkspaceShell>
    );
  }

  return (
    <AuroraBackground subtle className="flex min-h-[100svh] flex-col">
      <BrandHeader label="Profile Settings" />
      <main id="main-content" className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
        <ProfileSettingsClient
          initialProfile={initialProfile}
          backHref="/"
          backLabel="Back to Home"
          signOutAction={signOutAction}
        />
      </main>
    </AuroraBackground>
  );
}

export default function ProfileSettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProfileSettingsView />
    </Suspense>
  );
}
