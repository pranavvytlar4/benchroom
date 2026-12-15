import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSafeSession } from "@/auth";
import { getPrisma } from "@/lib/prisma";
import {
  isPlatformOwnerEmail,
  isSectionRestrictedStudentRole,
  mergeDepartmentPermissions,
  PERMISSION_KEYS,
} from "@/lib/rbac";
import { isEmailAllowedForOrg, normalizeAllowedEmailDomains } from "@/lib/validators";
import { ensureUserProvisioned } from "@/server/auto-provision";
import {
  fetchDashboardContext,
  getDashboardContext,
} from "@/server/dashboard";

export const ACTIVE_ORG_COOKIE = "student_hub_org_id";

export interface OrgSettingsShape {
  allowedEmailDomains: string[];
  inviteOnly: boolean;
  allowPublicShareLinks: boolean;
  defaultMaxTeamSize: number;
  maxUploadMb: number;
}

export function parseOrgSettings(raw: unknown): OrgSettingsShape {
  const s = (raw ?? {}) as {
    allowedEmailDomains?: string | string[] | null;
    inviteOnly?: unknown;
    allowPublicShareLinks?: unknown;
    defaultMaxTeamSize?: unknown;
    maxUploadMb?: unknown;
  };
  return {
    allowedEmailDomains: normalizeAllowedEmailDomains(s.allowedEmailDomains),
    inviteOnly: Boolean(s.inviteOnly),
    allowPublicShareLinks: Boolean(s.allowPublicShareLinks),
    defaultMaxTeamSize:
      typeof s.defaultMaxTeamSize === "number" && s.defaultMaxTeamSize >= 1
        ? s.defaultMaxTeamSize
        : 4,
    maxUploadMb:
      typeof s.maxUploadMb === "number" && s.maxUploadMb >= 1
        ? s.maxUploadMb
        : 25,
  };
}

export { isEmailAllowedForOrg };

export const getActivePageContext = cache(
  async (preferredOrgId?: string) => {
    const session = await getSafeSession();
    if (!session?.user?.id) {
      redirect("/");
    }

    const prisma = getPrisma();
    const [initialUser, cookieStore, unreadNotifications] = await Promise.all([
      getDashboardContext(session.user.id),
      cookies(),
      prisma.notification.count({
        where: { userId: session.user.id, readAt: null },
      }),
    ]);

    let user = initialUser;
    const ownerNeedsSync =
      Boolean(user && isPlatformOwnerEmail(user.email)) &&
      (() => {
        if (!user) return false;
        return user.memberships.some(
          (m) =>
            m.role.name !== "Owner" ||
            m.scopeType !== "ORG" ||
            m.scopeId !== m.organization.id ||
            m.section !== null ||
            m.memberSections.length > 0 ||
            m.memberDepartments.length > 0 ||
            m.role.permissions.length < PERMISSION_KEYS.length
        );
      })();

    const ownerMissingOrg =
      Boolean(user && isPlatformOwnerEmail(user.email)) &&
      (await prisma.organization.count()) !== (user?.memberships.length ?? 0);

    if (
      !user ||
      !user.onboardingCompleted ||
      user.memberships.length === 0 ||
      ownerNeedsSync ||
      ownerMissingOrg
    ) {
      await ensureUserProvisioned(session.user.id);
      user = await fetchDashboardContext(session.user.id);
    }
    if (!user || user.memberships.length === 0) {
      redirect("/");
    }

    const cookieOrgId = cookieStore.get(ACTIVE_ORG_COOKIE)?.value;
    const targetOrgId = preferredOrgId || cookieOrgId;

    const activeMembership =
      user.memberships.find((m) => m.organization.id === targetOrgId) ??
      user.memberships[0];

    const basePermissions = activeMembership.role.permissions.map(
      (p) => p.permissionKey
    );
    const restrictDepts =
      isPlatformOwnerEmail(user.email) ||
      isSectionRestrictedStudentRole(activeMembership.role.name);
    const permissions = restrictDepts
      ? basePermissions
      : mergeDepartmentPermissions(
          basePermissions,
          activeMembership.memberDepartments.map((md) => ({
            departmentId: md.department.id,
            roleId: md.role?.id ?? null,
            roleName: md.role?.name ?? activeMembership.role.name,
            permissions: (
              md.role?.permissions ?? activeMembership.role.permissions
            ).map((p) => p.permissionKey),
          }))
        );

    return {
      user,
      activeMembership,
      organizationSettings: parseOrgSettings(
        activeMembership.organization.settings
      ),
      permissions,
      unreadNotifications,
    };
  }
);
