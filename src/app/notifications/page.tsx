import { Suspense } from "react";
import { NotificationsClient } from "@/components/notifications-client";
import { PageSkeleton } from "@/components/page-skeleton";
import { WorkspaceShell } from "@/components/workspace-shell";
import { getPrisma } from "@/lib/prisma";

async function NotificationsView() {
  return (
    <WorkspaceShell>
      {async ({ user }) => {
        const prisma = getPrisma();
        const rows = await prisma.notification.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: "desc" },
          take: 50,
        });

        return (
          <NotificationsClient
            initialNotifications={rows.map((r) => ({
              id: r.id,
              type: r.type,
              title: r.title,
              body: r.body,
              linkUrl: r.linkUrl,
              readAt: r.readAt ? r.readAt.toISOString() : null,
              createdAt: r.createdAt.toISOString(),
            }))}
          />
        );
      }}
    </WorkspaceShell>
  );
}

export default function NotificationsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NotificationsView />
    </Suspense>
  );
}
