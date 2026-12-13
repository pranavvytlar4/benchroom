import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  ExternalLink,
  FolderGit2,
  GraduationCap,
  Mail,
  Pencil,
  Phone,
} from "lucide-react";
import { getSafeSession } from "@/auth";
import { PageSkeleton } from "@/components/page-skeleton";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { BrandHeader } from "@/components/ui/brand-header";
import { RoleBadge } from "@/components/ui/role-badge";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { UserAvatar } from "@/components/ui/user-avatar";
import { getPrisma } from "@/lib/prisma";
import { normalizeUsername } from "@/lib/validators";

async function PublicProfileContent({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const prisma = getPrisma();
  const [session, user] = await Promise.all([
    getSafeSession(),
    prisma.user.findUnique({
      where: { username: normalizeUsername(username) },
      include: {
      memberships: {
        where: { status: "ACTIVE" },
        include: {
          organization: { select: { name: true } },
          role: { select: { name: true } },
          section: {
            include: {
              year: {
                include: {
                  batch: {
                    include: {
                      department: { include: { regulation: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
      projectMemberships: {
        where: { status: "ACCEPTED", project: { archivedAt: null } },
        include: {
          project: {
            select: {
              id: true,
              title: true,
              description: true,
              domain: true,
              techStack: true,
              githubUrl: true,
              status: true,
            },
          },
        },
      },
      },
    }),
  ]);

  if (!user) notFound();
  const isOwnProfile = session?.user?.id === user.id;

  const privacy = (user.privacySettings ?? {}) as {
    showEmail?: boolean;
    showPhone?: boolean;
    showProjects?: boolean;
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <SpotlightCard beam className="overflow-hidden">
        <div
          className="h-36 border-b border-line/60 bg-gradient-to-br from-accent/35 via-bg-subtle to-accent-2/20 bg-cover bg-center sm:h-40"
          style={
            user.coverUrl
              ? { backgroundImage: `url("${encodeURI(user.coverUrl)}")` }
              : undefined
          }
        />
        <div className="px-6 pb-6 pt-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-4">
              <UserAvatar
                name={user.name}
                photoUrl={user.photoUrl}
                size="lg"
                className="relative z-10 -mt-14 border-4 border-bg-elev shadow-md"
              />
              <div className="min-w-0">
                <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
                  {user.name}
                </h1>
                <p className="font-mono text-sm text-ink-muted">
                  @{user.username}
                </p>
                {user.memberships.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {Array.from(
                      new Set(user.memberships.map((m) => m.role.name))
                    ).map((roleName) => (
                      <RoleBadge key={roleName} roleName={roleName} />
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap gap-2 text-xs">
              {isOwnProfile && (
                <Link
                  href="/settings/profile"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 font-semibold text-accent-ink shadow-[0_8px_20px_-8px_var(--glow)] transition hover:brightness-110"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit Profile
                </Link>
              )}
              {user.githubUrl && (
                <a
                  href={user.githubUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-line bg-bg-subtle/80 px-3.5 py-1.5 font-medium text-ink transition hover:border-line-strong"
                >
                  GitHub <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {user.linkedinUrl && (
                <a
                  href={user.linkedinUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-line bg-bg-subtle/80 px-3.5 py-1.5 font-medium text-ink transition hover:border-line-strong"
                >
                  LinkedIn <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>

          {user.bio && (
            <p className="mt-4 max-w-[65ch] text-sm leading-relaxed text-ink-muted">
              {user.bio}
            </p>
          )}

          <div className="mt-4 flex flex-wrap gap-3 font-mono text-xs text-ink-muted">
            {privacy.showEmail && (
              <span className="inline-flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-accent" /> {user.email}
              </span>
            )}
            {privacy.showPhone && user.phone && (
              <span className="inline-flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-accent-2" /> {user.phone}
              </span>
            )}
          </div>

          {user.skills.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {user.skills.map((skill) => (
                <span
                  key={skill}
                  className="rounded-full border border-accent/25 bg-accent/10 px-3 py-1 font-mono text-xs font-medium text-accent"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
            {user.memberships.map((m) => (
              <div
                key={m.id}
                className="inline-flex items-center gap-2 rounded-full border border-line bg-bg-subtle/60 px-3 py-1.5 text-xs"
              >
                <GraduationCap className="h-3.5 w-3.5 text-accent" />
                <span className="font-semibold text-ink">
                  {m.organization.name}
                </span>
                <RoleBadge roleName={m.role.name} />
                {m.rollNumber && (
                  <span className="font-mono text-ink">({m.rollNumber})</span>
                )}
                {m.section && (
                  <span className="text-ink-muted">
                    · {m.section.year.batch.department.code} →{" "}
                    {m.section.year.batch.name} → {m.section.year.label} →{" "}
                    {m.section.name}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </SpotlightCard>

      {privacy.showProjects !== false && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-tight text-ink">
              Projects
            </h2>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-accent hover:underline"
            >
              Workspace <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          {user.projectMemberships.length === 0 ? (
            <SpotlightCard className="p-6 text-sm text-ink-muted">
              No public projects listed yet.
            </SpotlightCard>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {user.projectMemberships.map(({ role, project }) => (
                <SpotlightCard key={project.id} className="p-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <FolderGit2 className="h-4 w-4 shrink-0 text-accent" />
                      <Link
                        href={`/projects/${project.id}`}
                        className="truncate font-semibold text-ink hover:text-accent"
                      >
                        {project.title}
                      </Link>
                    </div>
                    <span className="shrink-0 rounded-full border border-line bg-bg-subtle px-2.5 py-0.5 font-mono text-[10px] font-medium text-ink-muted">
                      {role}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs text-ink-muted">
                    {project.description}
                  </p>
                  <div className="mt-3 flex items-center justify-between text-xs">
                    <span className="font-mono text-ink-muted">
                      {project.domain}
                    </span>
                    {project.githubUrl && (
                      <a
                        href={project.githubUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono font-semibold text-accent hover:underline"
                      >
                        GitHub <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </SpotlightCard>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export default function PublicProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  return (
    <AuroraBackground subtle className="flex min-h-[100svh] flex-col">
      <BrandHeader label="Public Profile" />
      <main id="main-content" className="flex-1 px-4 py-10">
        <Suspense fallback={<PageSkeleton />}>
          <PublicProfileContent params={params} />
        </Suspense>
      </main>
    </AuroraBackground>
  );
}
