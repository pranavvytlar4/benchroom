import { Suspense } from "react";
import { redirect } from "next/navigation";
import { FileClock } from "lucide-react";
import { PageSkeleton } from "@/components/page-skeleton";
import { WorkspaceShell } from "@/components/workspace-shell";
import { getPrisma } from "@/lib/prisma";
import { isPlatformOwnerEmail, OWNER_EMAIL } from "@/lib/rbac";

async function AuditLogsView() {
  return (
    <WorkspaceShell>
      {async ({ user, activeMembership, permissions }) => {
        if (!permissions.includes("MANAGE_ROLES")) {
          redirect("/dashboard");
        }

        const viewerIsOwner = isPlatformOwnerEmail(user.email);
        const prisma = getPrisma();
        const logs = await prisma.auditLog.findMany({
          where: {
            organizationId: activeMembership.organization.id,
            ...(!viewerIsOwner
              ? { actor: { email: { not: OWNER_EMAIL, mode: "insensitive" } } }
              : {}),
          },
          orderBy: { createdAt: "desc" },
          take: 100,
          include: {
            actor: { select: { name: true, username: true, email: true } },
          },
        });

        return (
          <div className="space-y-6">
            <div className="flex items-center gap-2">
              <FileClock className="h-5 w-5 text-indigo-600" />
              <h1 className="text-2xl font-bold tracking-tight">
                Admin Audit Logs
              </h1>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <th className="px-4 py-3 font-semibold">Timestamp</th>
                    <th className="px-4 py-3 font-semibold">Actor</th>
                    <th className="px-4 py-3 font-semibold">Action</th>
                    <th className="px-4 py-3 font-semibold">Target</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-3 font-mono text-slate-500">
                        {log.createdAt.toISOString()}
                      </td>
                      <td className="px-4 py-3">
                        {log.actor.name} (@{log.actor.username ?? "user"})
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold">
                        {log.action}
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {log.targetType} ({log.targetId})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      }}
    </WorkspaceShell>
  );
}

export default function AuditLogsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AuditLogsView />
    </Suspense>
  );
}
