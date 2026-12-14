import { signOutAction } from "@/app/actions/auth";
import { AppShell } from "@/components/app-shell";
import { resolveOrgBrandingDisplayUrl } from "@/lib/org-branding";
import { isFacultyOrStaffRole } from "@/lib/rbac";
import { getActivePageContext } from "@/server/active-context";

type ActiveContext = Awaited<ReturnType<typeof getActivePageContext>>;

interface WorkspaceShellProps {
  preferredOrgId?: string;
  children: (ctx: ActiveContext) => React.ReactNode | Promise<React.ReactNode>;
}

export async function WorkspaceShell({
  preferredOrgId,
  children,
}: WorkspaceShellProps) {
  const ctx = await getActivePageContext(preferredOrgId);

  return (
    <AppShell
      user={{
        name: ctx.user.name,
        email: ctx.user.email,
        username: ctx.user.username,
        photoUrl: ctx.user.photoUrl,
        hasPassword: ctx.user.hasPassword,
      }}
      activeOrgId={ctx.activeMembership.organization.id}
      activeOrgName={ctx.activeMembership.organization.name}
      activeOrgLogoUrl={resolveOrgBrandingDisplayUrl(
        ctx.activeMembership.organization.id,
        ctx.activeMembership.organization.logoUrl,
        "logo"
      )}
      organizations={ctx.user.memberships.map((m) => ({
        id: m.organization.id,
        name: m.organization.name,
      }))}
      unreadNotifications={ctx.unreadNotifications}
      permissions={ctx.permissions}
      isFaculty={isFacultyOrStaffRole(
        ctx.activeMembership.role.name,
        ctx.permissions
      )}
      signOutAction={signOutAction}
    >
      {await children(ctx)}
    </AppShell>
  );
}
