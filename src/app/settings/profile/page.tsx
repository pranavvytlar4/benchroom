import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { ProfileSettingsClient } from "@/components/profile-settings-client";
import { WorkspaceShell } from "@/components/workspace-shell";
import { getPrisma } from "@/lib/prisma";

async function ProfileSettingsView() {
  return (
    <WorkspaceShell>
      {async ({ user }) => {
        const prisma = getPrisma();
        const profile = await prisma.user.findUniqueOrThrow({
          where: { id: user.id },
          select: {
            name: true,
            username: true,
            bio: true,
            phone: true,
            skills: true,
            githubUrl: true,
            linkedinUrl: true,
            coverUrl: true,
            theme: true,
            privacySettings: true,
          },
        });

        const privacy = (profile.privacySettings ?? {}) as {
          showEmail?: boolean;
          showPhone?: boolean;
          showProjects?: boolean;
        };

        return (
          <ProfileSettingsClient
            initialProfile={{
              ...profile,
              privacySettings: {
                showEmail: Boolean(privacy.showEmail),
                showPhone: Boolean(privacy.showPhone),
                showProjects: privacy.showProjects !== false,
              },
            }}
          />
        );
      }}
    </WorkspaceShell>
  );
}

export default function ProfileSettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProfileSettingsView />
    </Suspense>
  );
}
