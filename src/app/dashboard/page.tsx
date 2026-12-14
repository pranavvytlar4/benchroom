import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BookMarked,
  CalendarDays,
  FolderGit2,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Plus,
  Presentation,
  UserPlus,
} from "lucide-react";
import { PageSkeleton } from "@/components/page-skeleton";
import { UploadedAt } from "@/components/uploaded-at";
import { BlurText } from "@/components/ui/blur-shiny-text";
import { OrgBanner } from "@/components/ui/org-banner";
import { OrgLogo } from "@/components/ui/org-logo";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { WorkspaceShell } from "@/components/workspace-shell";
import { resolveOrgBrandingDisplayUrl } from "@/lib/org-branding";
import {
  buildHierarchicalResourceWhere,
  buildSectionResourceWhere,
  getAllowedDepartmentIds,
  scopeProfileFromActiveMembership,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";

function getContentHref(type: string, id: string) {
  if (type === "PPT") return `/ppt/${id}`;
  if (type === "DOCUMENT") return `/documents/${id}`;
  return `/notes/${id}`;
}

async function DashboardView() {
  return (
    <WorkspaceShell>
      {async ({ user, activeMembership, permissions }) => {
        const prisma = getPrisma();
        const scope = scopeProfileFromActiveMembership(activeMembership);
        const sectionScopedWhere = buildSectionResourceWhere(scope);
        const hierarchicalScopedWhere = buildHierarchicalResourceWhere(scope);

        const [
          subjectCount,
          contentCount,
          pptCount,
          projectCount,
          recentContent,
          recentSchedules,
          recentProjects,
          scopedDepartments,
        ] = await Promise.all([
          prisma.subject.count({
            where: { AND: [sectionScopedWhere, { archivedAt: null }] },
          }),
          prisma.contentItem.count({
            where: { AND: [hierarchicalScopedWhere, { archivedAt: null }] },
          }),
          prisma.contentItem.count({
            where: {
              AND: [
                hierarchicalScopedWhere,
                { type: "PPT", archivedAt: null },
              ],
            },
          }),
          prisma.project.count({
            where: { AND: [sectionScopedWhere, { archivedAt: null }] },
          }),
          prisma.contentItem.findMany({
            where: { AND: [hierarchicalScopedWhere, { archivedAt: null }] },
            orderBy: { createdAt: "desc" },
            take: 5,
            select: {
              id: true,
              type: true,
              title: true,
              unitTag: true,
              semesterNumber: true,
              createdAt: true,
              subject: { select: { name: true } },
            },
          }),
          prisma.schedule.findMany({
            where: { AND: [hierarchicalScopedWhere, { archivedAt: null }] },
            orderBy: { createdAt: "desc" },
            take: 4,
            select: {
              id: true,
              type: true,
              title: true,
              semesterNumber: true,
              createdAt: true,
            },
          }),
          prisma.project.findMany({
            where: { AND: [sectionScopedWhere, { archivedAt: null }] },
            orderBy: { createdAt: "desc" },
            take: 4,
            select: {
              id: true,
              title: true,
              domain: true,
              status: true,
              createdAt: true,
            },
          }),
          scope.scopeType === "DEPARTMENT"
            ? prisma.department.findMany({
                where: {
                  id: { in: getAllowedDepartmentIds(scope) },
                  archivedAt: null,
                },
                orderBy: [{ regulation: { name: "asc" } }, { code: "asc" }],
                select: {
                  code: true,
                  name: true,
                  regulation: { select: { name: true } },
                },
              })
            : Promise.resolve([]),
        ]);

        const sectionPath = activeMembership.section
          ? `${activeMembership.section.year.batch.department.regulation.name} → ${activeMembership.section.year.batch.department.code} → ${activeMembership.section.year.batch.name} → ${activeMembership.section.year.label} → ${activeMembership.section.name}`
          : scopedDepartments.length > 0
            ? `Department scope: ${scopedDepartments
                .map((d) => `${d.regulation.name} → ${d.code}`)
                .join(", ")}`
            : scope.scopeType === "DEPARTMENT"
              ? "Department scope: No department assigned yet"
              : null;

        const firstName = user.name.trim().split(/\s+/)[0] || "there";
        const canUpload = permissions.includes("UPLOAD_CONTENT");
        const canManageStructure = permissions.includes("MANAGE_STRUCTURE");
        const canManageRoles = permissions.includes("MANAGE_ROLES");
        const canInvite = permissions.includes("INVITE_MEMBERS");
        const orgLogoUrl = resolveOrgBrandingDisplayUrl(
          activeMembership.organization.id,
          activeMembership.organization.logoUrl,
          "logo"
        );
        const orgBannerUrl = resolveOrgBrandingDisplayUrl(
          activeMembership.organization.id,
          activeMembership.organization.bannerUrl,
          "banner"
        );

        const stats = [
          {
            label: "Subjects",
            value: subjectCount,
            href: "/subjects",
            icon: BookMarked,
            tone: "text-indigo-400 bg-indigo-500/15 border-indigo-500/25",
          },
          {
            label: "Notes & Files",
            value: contentCount,
            href: "/content",
            icon: FolderOpen,
            tone: "text-cyan-400 bg-cyan-500/15 border-cyan-500/25",
          },
          {
            label: "PPT",
            value: pptCount,
            href: "/ppt",
            icon: Presentation,
            tone: "text-emerald-400 bg-emerald-500/15 border-emerald-500/25",
          },
          {
            label: "Projects",
            value: projectCount,
            href: "/projects",
            icon: FolderGit2,
            tone: "text-amber-400 bg-amber-500/15 border-amber-500/25",
          },
        ];

        return (
          <div className="space-y-6">
            {/* Studio Overview Banner */}
            <SpotlightCard beam>
              {orgBannerUrl && (
                <OrgBanner
                  bannerUrl={orgBannerUrl}
                  organizationName={activeMembership.organization.name}
                  className="h-48 sm:h-64 md:h-72"
                />
              )}
              <div className="p-6">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-4">
                    <OrgLogo
                      name={activeMembership.organization.name}
                      logoUrl={orgLogoUrl}
                      size="lg"
                      className={
                        orgBannerUrl
                          ? "relative z-20 -mt-14 border-4 border-bg-elev bg-bg-elev shadow-lg sm:-mt-16"
                          : ""
                      }
                    />
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center rounded-full border border-line bg-bg-subtle/80 px-3 py-1 font-mono text-[11px] text-ink">
                          {activeMembership.organization.name}
                        </div>
                        {canManageRoles && (
                          <Link
                            href="/settings/organization#organization-branding"
                            className="inline-flex items-center gap-1 rounded-full border border-line bg-bg-subtle/60 px-2.5 py-0.5 text-[11px] font-medium text-ink-muted transition hover:border-accent/40 hover:text-ink"
                          >
                            <ImageIcon className="h-3 w-3 text-accent" />
                            {orgLogoUrl || orgBannerUrl
                              ? "Edit Logo / Banner"
                              : "Add Logo & Banner"}
                          </Link>
                        )}
                      </div>

                      <BlurText
                        as="h1"
                        text={`Welcome back, ${firstName}`}
                        className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl"
                      />

                      <p className="text-sm text-ink-muted">
                        {sectionPath ||
                          "Manage regulations, academic content, schedules, and teams from one studio."}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <Link
                      href="/ppt"
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-line bg-bg-subtle/80 px-4 py-2 text-xs font-semibold text-ink transition hover:border-line-strong hover:bg-bg-subtle"
                    >
                      <Presentation className="h-3.5 w-3.5 text-emerald-400" />
                      Submit / View PPT
                    </Link>
                    {canUpload && (
                      <Link
                        href="/content"
                        className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-accent px-4 py-2 text-xs font-semibold text-accent-ink shadow-[0_8px_24px_-8px_var(--glow)] transition hover:brightness-110"
                      >
                        <Plus className="h-4 w-4" />
                        Upload Material
                      </Link>
                    )}
                    {canManageStructure && (
                      <Link
                        href="/setup"
                        className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-line bg-bg-subtle/80 px-4 py-2 text-xs font-semibold text-ink transition hover:border-line-strong hover:bg-bg-subtle"
                      >
                        <Layers className="h-3.5 w-3.5 text-accent" />
                        Setup Structure
                      </Link>
                    )}
                    {canInvite && (
                      <Link
                        href="/members/invites"
                        className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-line bg-bg-subtle/80 px-4 py-2 text-xs font-semibold text-ink transition hover:border-line-strong hover:bg-bg-subtle"
                      >
                        <UserPlus className="h-3.5 w-3.5 text-accent-2" />
                        Invite
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </SpotlightCard>

            {/* 4-Card Bento KPI Row */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {stats.map((stat) => {
                const Icon = stat.icon;
                return (
                  <Link key={stat.label} href={stat.href} className="block">
                    <SpotlightCard className="p-5 transition-transform duration-200 hover:-translate-y-0.5">
                      <div className="flex items-start justify-between">
                        <span
                          className={`flex h-10 w-10 items-center justify-center rounded-xl border ${stat.tone}`}
                        >
                          <Icon className="h-5 w-5" />
                        </span>
                        <ArrowUpRight className="h-4 w-4 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink" />
                      </div>
                      <div className="mt-4">
                        <p className="text-3xl font-semibold tracking-tight text-ink">
                          {stat.value}
                        </p>
                        <p className="mt-0.5 text-xs font-medium text-ink-muted">
                          {stat.label}
                        </p>
                      </div>
                    </SpotlightCard>
                  </Link>
                );
              })}
            </div>

            {/* 2-Column Main Bento Activity Grid */}
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Recent Content */}
              <SpotlightCard className="p-5 lg:col-span-7">
                <div className="flex items-center justify-between border-b border-line pb-3.5">
                  <div className="flex items-center gap-2">
                    <FolderOpen className="h-4 w-4 text-accent" />
                    <h2 className="text-sm font-semibold text-ink">
                      Recent Notes & Decks
                    </h2>
                  </div>
                  <Link
                    href="/content"
                    className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted transition hover:text-ink"
                  >
                    View all
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {recentContent.length === 0 ? (
                  <div className="py-12 text-center">
                    <p className="text-sm font-medium text-ink">
                      No lecture material yet
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      Notes, PPTs, and documents shared in your section appear here.
                    </p>
                  </div>
                ) : (
                  <ul className="mt-3 divide-y divide-line">
                    {recentContent.map((item) => (
                      <li key={item.id}>
                        <Link
                          href={getContentHref(item.type, item.id)}
                          className="flex items-center justify-between gap-3 rounded-xl px-2 py-3 transition hover:bg-bg-subtle/70"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink">
                              {item.title}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-ink-muted">
                              {item.subject?.name || "General"}
                              {item.semesterNumber ? ` · Sem ${item.semesterNumber}` : ""}
                              {item.unitTag ? ` · ${item.unitTag}` : ""} ·{" "}
                              <UploadedAt value={item.createdAt} showTime={false} />
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full border border-line bg-bg-subtle px-2.5 py-0.5 font-mono text-[10px] font-medium text-ink-muted">
                            {item.type}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </SpotlightCard>

              {/* Right Column: Schedules + Projects */}
              <div className="space-y-6 lg:col-span-5">
                <SpotlightCard className="p-5">
                  <div className="flex items-center justify-between border-b border-line pb-3.5">
                    <div className="flex items-center gap-2">
                      <CalendarDays className="h-4 w-4 text-accent-2" />
                      <h2 className="text-sm font-semibold text-ink">
                        Schedule
                      </h2>
                    </div>
                    <Link
                      href="/schedules"
                      className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted transition hover:text-ink"
                    >
                      All schedules
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  {recentSchedules.length === 0 ? (
                    <p className="py-6 text-center text-xs text-ink-muted">
                      No schedules posted yet.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {recentSchedules.map((sch) => (
                        <li key={sch.id}>
                          <Link
                            href={`/schedules/${sch.id}`}
                            className="flex items-center justify-between gap-2 rounded-xl border border-line/70 bg-bg-subtle/40 px-3 py-2.5 text-sm transition hover:border-line-strong hover:bg-bg-subtle/80"
                          >
                            <span className="truncate font-medium text-ink">
                              {sch.title}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-ink-muted">
                              {sch.semesterNumber ? `Sem ${sch.semesterNumber} · ` : ""}
                              {sch.type} · <UploadedAt value={sch.createdAt} showTime={false} />
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </SpotlightCard>

                <SpotlightCard className="p-5">
                  <div className="flex items-center justify-between border-b border-line pb-3.5">
                    <div className="flex items-center gap-2">
                      <FolderGit2 className="h-4 w-4 text-emerald-400" />
                      <h2 className="text-sm font-semibold text-ink">
                        Active Projects
                      </h2>
                    </div>
                    <Link
                      href="/projects"
                      className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted transition hover:text-ink"
                    >
                      All projects
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  {recentProjects.length === 0 ? (
                    <p className="py-6 text-center text-xs text-ink-muted">
                      No student projects registered yet.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {recentProjects.map((proj) => (
                        <li key={proj.id}>
                          <Link
                            href={`/projects/${proj.id}`}
                            className="flex items-center justify-between gap-2 rounded-xl border border-line/70 bg-bg-subtle/40 px-3 py-2.5 text-sm transition hover:border-line-strong hover:bg-bg-subtle/80"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium text-ink">
                                {proj.title}
                              </p>
                              <p className="truncate text-xs text-ink-muted">
                                {proj.domain} ·{" "}
                                <UploadedAt value={proj.createdAt} showTime={false} />
                              </p>
                            </div>
                            <span className="shrink-0 rounded-full border border-line bg-bg-elev px-2 py-0.5 font-mono text-[10px] text-ink-muted">
                              {proj.status}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </SpotlightCard>
              </div>
            </div>
          </div>
        );
      }}
    </WorkspaceShell>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DashboardView />
    </Suspense>
  );
}
