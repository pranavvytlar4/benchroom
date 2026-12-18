"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Award,
  Bell,
  BookMarked,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  FolderGit2,
  FolderOpen,
  GraduationCap,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Pencil,
  Presentation,
  Settings,
  Shield,
  Users,
  X,
} from "lucide-react";
import { PasswordSetupPrompt } from "@/components/password-setup-prompt";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { BenchroomBrand } from "@/components/ui/benchroom-brand";
import { OrgLogo } from "@/components/ui/org-logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { StudioSelect } from "@/components/ui/studio-select";
import { UserAvatar } from "@/components/ui/user-avatar";
import { playUiTick } from "@/lib/ui-sound";

interface OrgOption {
  id: string;
  name: string;
}

interface AppShellProps {
  user: {
    name: string;
    email: string;
    username: string | null;
    photoUrl: string | null;
    hasPassword?: boolean;
  };
  activeOrgId: string;
  activeOrgName: string;
  activeOrgLogoUrl?: string | null;
  organizations?: OrgOption[];
  unreadNotifications?: number;
  permissions?: string[];
  isFaculty?: boolean;
  signOutAction: () => Promise<void>;
  children: React.ReactNode;
}

type NavIconName =
  | "dashboard"
  | "structure"
  | "subjects"
  | "content"
  | "ppt"
  | "calendar"
  | "projects"
  | "results"
  | "students"
  | "members"
  | "roles"
  | "settings"
  | "audit";

interface NavItemConfig {
  href: string;
  label: string;
  group: "Workspace" | "Management";
  iconName: NavIconName;
  visible?: boolean;
  badgeCount?: number;
}

function NavIcon({ name, active }: { name: NavIconName; active: boolean }) {
  const cls = `h-4 w-4 shrink-0 transition-colors ${
    active ? "text-accent" : "text-ink-muted group-hover:text-ink"
  }`;
  switch (name) {
    case "dashboard":
      return <LayoutDashboard className={cls} />;
    case "structure":
      return <Layers className={cls} />;
    case "subjects":
      return <BookMarked className={cls} />;
    case "content":
      return <FolderOpen className={cls} />;
    case "ppt":
      return <Presentation className={cls} />;
    case "calendar":
      return <CalendarDays className={cls} />;
    case "projects":
      return <FolderGit2 className={cls} />;
    case "results":
      return <Award className={cls} />;
    case "students":
      return <GraduationCap className={cls} />;
    case "members":
      return <Users className={cls} />;
    case "roles":
      return <Shield className={cls} />;
    case "settings":
      return <Settings className={cls} />;
    case "audit":
      return <CheckCircle2 className={cls} />;
  }
}

export function AppShell({
  user,
  activeOrgId,
  activeOrgName,
  activeOrgLogoUrl = null,
  organizations = [],
  unreadNotifications = 0,
  permissions = [],
  isFaculty = false,
  signOutAction,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [switchingOrg, setSwitchingOrg] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!profileMenuOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(e.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setProfileMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [profileMenuOpen]);

  useEffect(() => {
    if (!mobileOpen) return;

    const html = document.documentElement;
    const body = document.body;
    const scrollY = window.scrollY;
    const scrollbarGap = window.innerWidth - html.clientWidth;

    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyOverscroll = body.style.overscrollBehavior;
    const prevBodyPosition = body.style.position;
    const prevBodyTop = body.style.top;
    const prevBodyLeft = body.style.left;
    const prevBodyRight = body.style.right;
    const prevBodyWidth = body.style.width;
    const prevBodyPaddingRight = body.style.paddingRight;

    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    if (scrollbarGap > 0) {
      body.style.paddingRight = `${scrollbarGap}px`;
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMobileOpen(false);
      }
    }

    const desktopMedia = window.matchMedia("(min-width: 1024px)");
    function onMediaChange(e: MediaQueryListEvent) {
      if (e.matches) {
        setMobileOpen(false);
      }
    }

    document.addEventListener("keydown", onKeyDown);
    desktopMedia.addEventListener("change", onMediaChange);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      desktopMedia.removeEventListener("change", onMediaChange);

      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevBodyOverscroll;
      body.style.position = prevBodyPosition;
      body.style.top = prevBodyTop;
      body.style.left = prevBodyLeft;
      body.style.right = prevBodyRight;
      body.style.width = prevBodyWidth;
      body.style.paddingRight = prevBodyPaddingRight;
      window.scrollTo(0, scrollY);
    };
  }, [mobileOpen]);

  const canManageStructure = permissions.includes("MANAGE_STRUCTURE");
  const canManageRoles = permissions.includes("MANAGE_ROLES");
  const canManageMembers =
    permissions.includes("MANAGE_MEMBERS") ||
    permissions.includes("INVITE_MEMBERS");

  const navItems: NavItemConfig[] = [
    {
      href: "/dashboard",
      label: "Dashboard",
      group: "Workspace",
      iconName: "dashboard",
      visible: true,
    },
    {
      href: "/structure",
      label: "Structure",
      group: "Workspace",
      iconName: "structure",
      visible: canManageStructure,
    },
    {
      href: "/subjects",
      label: "Subjects",
      group: "Workspace",
      iconName: "subjects",
      visible: true,
    },
    {
      href: "/content",
      label: "Content Library",
      group: "Workspace",
      iconName: "content",
      visible: true,
    },
    {
      href: "/ppt",
      label: "PPT",
      group: "Workspace",
      iconName: "ppt",
      visible: true,
    },
    {
      href: "/schedules",
      label: "Schedule",
      group: "Workspace",
      iconName: "calendar",
      visible: true,
    },
    {
      href: "/projects",
      label: "Projects",
      group: "Workspace",
      iconName: "projects",
      visible: true,
    },
    {
      href: "/results",
      label: "Exam Results",
      group: "Workspace",
      iconName: "results",
      visible: true,
    },
    {
      href: "/students",
      label: "Students",
      group: "Workspace",
      iconName: "students",
      visible: isFaculty,
    },
    {
      href: "/members",
      label: "Members",
      group: "Management",
      iconName: "members",
      visible: canManageMembers || canManageRoles,
    },
    {
      href: "/settings/roles",
      label: "Roles",
      group: "Management",
      iconName: "roles",
      visible: canManageRoles,
    },
    {
      href: "/settings/organization",
      label: "Settings",
      group: "Management",
      iconName: "settings",
      visible: canManageRoles,
    },
    {
      href: "/settings/audit-logs",
      label: "Audit Logs",
      group: "Management",
      iconName: "audit",
      visible: canManageRoles,
    },
  ];

  const visibleItems = navItems.filter((item) => item.visible !== false);
  const workspaceItems = visibleItems.filter((i) => i.group === "Workspace");
  const managementItems = visibleItems.filter((i) => i.group === "Management");

  async function handleOrgSwitch(nextOrgId: string) {
    if (!nextOrgId || nextOrgId === activeOrgId) return;
    setSwitchingOrg(true);
    playUiTick("select");
    try {
      await fetch("/api/org/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId: nextOrgId }),
      });
      router.refresh();
    } finally {
      setSwitchingOrg(false);
    }
  }

  function isActivePath(href: string) {
    if (href === "/dashboard") return pathname === "/dashboard";
    if (href === "/schedules") {
      return (
        pathname === "/schedules" ||
        pathname.startsWith("/schedules/") ||
        pathname.startsWith("/calendar")
      );
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-4">
        {/* Brand */}
        <div className="flex items-center justify-between">
          <Link
            href="/"
            aria-label="Benchroom"
            onClick={() => {
              playUiTick("tap");
              setMobileOpen(false);
            }}
            className="inline-flex items-center rounded-xl px-1.5 py-1 text-ink transition hover:opacity-85"
          >
            <BenchroomBrand size="sm" onceKey="app-sidebar" />
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-ink-muted hover:bg-bg-subtle hover:text-ink lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Organization Switcher */}
        <div className="rounded-xl border border-line bg-bg-subtle/60 p-2.5">
          <div className="flex items-center gap-2.5">
            <OrgLogo
              name={activeOrgName}
              logoUrl={activeOrgLogoUrl}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <label
                htmlFor="org-switcher"
                className="block font-mono text-[10px] uppercase tracking-wider text-ink-muted"
              >
                Organization
              </label>
              {organizations.length > 1 ? (
                <StudioSelect
                  id="org-switcher"
                  value={activeOrgId}
                  disabled={switchingOrg}
                  onChange={(e) => handleOrgSwitch(e.target.value)}
                  className="mt-1 w-full text-xs font-semibold"
                >
                  {organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name}
                    </option>
                  ))}
                </StudioSelect>
              ) : (
                <p className="mt-0.5 truncate text-xs font-semibold text-ink">
                  {activeOrgName}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Primary Workspace" className="space-y-4">
          <div className="space-y-1">
            <p className="px-2.5 font-mono text-[10px] uppercase tracking-wider text-ink-muted">
              Workspace
            </p>
            {workspaceItems.map((item) => {
              const active = isActivePath(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => {
                    playUiTick("tap");
                    setMobileOpen(false);
                  }}
                  className={`group flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition ${
                    active
                      ? "bg-accent/14 text-ink shadow-[inset_0_0_0_1px_rgba(124,108,255,0.28)]"
                      : "text-ink-muted hover:bg-bg-subtle/80 hover:text-ink"
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <NavIcon name={item.iconName} active={active} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.badgeCount === "number" && item.badgeCount > 0 && (
                    <span className="ml-2 inline-flex min-w-[20px] items-center justify-center rounded-full bg-accent px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent-ink">
                      {item.badgeCount > 99 ? "99+" : item.badgeCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>

          {managementItems.length > 0 && (
            <div className="space-y-1">
              <p className="px-2.5 font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                Settings & Controls
              </p>
              {managementItems.map((item) => {
                const active = isActivePath(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => {
                      playUiTick("tap");
                      setMobileOpen(false);
                    }}
                    className={`group flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
                      active
                        ? "bg-accent/14 text-ink shadow-[inset_0_0_0_1px_rgba(124,108,255,0.28)]"
                        : "text-ink-muted hover:bg-bg-subtle/80 hover:text-ink"
                    }`}
                  >
                    <NavIcon name={item.iconName} active={active} />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </nav>
      </div>

      {/* User Dock */}
      <div className="mt-6 border-t border-line pt-3">
        <Link
          href="/settings/profile"
          onClick={() => setMobileOpen(false)}
          className="group flex items-center gap-2.5 rounded-xl px-2 py-2 transition hover:bg-bg-subtle/80"
        >
          <UserAvatar name={user.name} photoUrl={user.photoUrl} size="sm" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-xs font-semibold text-ink">
              {user.name}
            </p>
            <p className="truncate font-mono text-[10px] text-ink-muted">
              {user.username ? `@${user.username}` : user.email}
            </p>
          </div>
          <Pencil className="h-3.5 w-3.5 shrink-0 text-ink-muted opacity-60 transition group-hover:text-ink group-hover:opacity-100" />
        </Link>
      </div>
    </div>
  );

  return (
    <AuroraBackground subtle className="min-h-screen">
      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 overflow-y-auto border-r border-line bg-bg-elev/95 backdrop-blur-sm lg:block">
          {sidebarContent}
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div
            className="fixed inset-0 z-50 flex touch-none overscroll-none lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Workspace navigation"
          >
            <div
              className="fixed inset-0 touch-none bg-black/60 backdrop-blur-sm"
              onClick={() => setMobileOpen(false)}
            />
            <aside className="relative z-10 h-dvh w-72 max-w-[85vw] touch-pan-y overflow-y-auto overscroll-contain border-r border-line bg-bg-elev shadow-2xl">
              {sidebarContent}
            </aside>
          </div>
        )}

        {/* Main Workspace Canvas */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 border-b border-line bg-bg/92 backdrop-blur-sm">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    playUiTick("tap");
                    setMobileOpen(true);
                  }}
                  aria-label="Open workspace menu"
                  className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-line bg-bg-elev text-ink-muted hover:text-ink lg:hidden"
                >
                  <Menu className="h-4 w-4" />
                </button>
                <OrgLogo
                  name={activeOrgName}
                  logoUrl={activeOrgLogoUrl}
                  size="xs"
                />
                <span className="truncate text-xs font-medium text-ink-muted">
                  {activeOrgName}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <Link
                  href="/notifications"
                  aria-label="Notifications"
                  className="relative inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full border border-line bg-bg-elev/80 text-ink-muted transition hover:border-accent/40 hover:text-ink"
                >
                  <Bell className="h-4 w-4" />
                  {unreadNotifications > 0 && (
                    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent ring-2 ring-bg-elev" />
                  )}
                </Link>
                <ThemeToggle />
                <div className="relative" ref={profileMenuRef}>
                  <button
                    type="button"
                    onClick={() => {
                      playUiTick("tap");
                      setProfileMenuOpen((v) => !v);
                    }}
                    aria-label="Profile menu"
                    aria-expanded={profileMenuOpen}
                    aria-haspopup="menu"
                    className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-line bg-bg-elev/80 px-2 py-1 text-xs font-medium text-ink transition hover:border-accent/40 hover:bg-bg-subtle/70"
                  >
                    <UserAvatar
                      name={user.name}
                      photoUrl={user.photoUrl}
                      size="xs"
                    />
                    <span className="hidden sm:inline">Profile</span>
                    <ChevronDown
                      className={`mr-1 h-3.5 w-3.5 text-ink-muted transition-transform ${
                        profileMenuOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {profileMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Profile actions"
                      className="absolute right-0 z-50 mt-2 w-56 rounded-2xl border border-line bg-bg-elev p-1.5 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.45)]"
                    >
                      <div className="mb-1 border-b border-line px-3 py-2">
                        <p className="truncate text-xs font-semibold text-ink">
                          {user.name}
                        </p>
                        <p className="truncate font-mono text-[10px] text-ink-muted">
                          {user.username ? `@${user.username}` : user.email}
                        </p>
                      </div>

                      <Link
                        href="/settings/profile"
                        role="menuitem"
                        onClick={() => {
                          playUiTick("tap");
                          setProfileMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-ink transition hover:bg-bg-subtle"
                      >
                        <Pencil className="h-3.5 w-3.5 text-accent" />
                        Edit Profile
                      </Link>

                      <Link
                        href="/settings/profile#account-password"
                        role="menuitem"
                        onClick={() => {
                          playUiTick("tap");
                          setProfileMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium text-ink transition hover:bg-bg-subtle"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <KeyRound className="h-3.5 w-3.5 text-accent" />
                          {user.hasPassword === false
                            ? "Set Login Password"
                            : "Password & Security"}
                        </span>
                        {user.hasPassword === false && (
                          <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-amber-400">
                            Needed
                          </span>
                        )}
                      </Link>

                      <form action={signOutAction}>
                        <button
                          type="submit"
                          role="menuitem"
                          onClick={() => playUiTick("tap")}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-ink-muted transition hover:bg-bg-subtle hover:text-ink"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          Sign out
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </header>

          <main
            id="main-content"
            className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8"
          >
            {user.hasPassword === false && (
              <PasswordSetupPrompt email={user.email} />
            )}
            {children}
          </main>
        </div>
      </div>
    </AuroraBackground>
  );
}
