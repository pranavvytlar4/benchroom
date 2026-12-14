import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BookOpen, Calendar, FolderGit2 } from "lucide-react";
import { PageSkeleton } from "@/components/page-skeleton";
import { UploadedAt } from "@/components/uploaded-at";
import { WorkspaceShell } from "@/components/workspace-shell";
import {
  canAccessScopedResource,
  scopeProfileFromActiveMembership,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { formatSemesterLabel } from "@/server/semesters";

async function SubjectDetailView({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <WorkspaceShell>
      {async ({ activeMembership }) => {
        const prisma = getPrisma();
        const subject = await prisma.subject.findFirst({
          where: {
            id,
            organizationId: activeMembership.organization.id,
            archivedAt: null,
          },
          include: {
            semester: { select: { label: true } },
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
            faculty: {
              include: {
                user: { select: { id: true, name: true, username: true } },
              },
            },
            contentItems: {
              where: { archivedAt: null },
              orderBy: { createdAt: "desc" },
              include: {
                uploader: { select: { name: true, username: true } },
              },
            },
            schedules: {
              where: { archivedAt: null },
              orderBy: { createdAt: "desc" },
            },
            projects: {
              where: { archivedAt: null },
              orderBy: { createdAt: "desc" },
            },
          },
        });

        if (!subject) notFound();

        const scope = scopeProfileFromActiveMembership(activeMembership);
        if (
          !canAccessScopedResource(scope, {
            organizationId: activeMembership.organization.id,
            regulationId: subject.section.year.batch.department.regulation.id,
            departmentId: subject.section.year.batch.department.id,
            batchId: subject.section.year.batch.id,
            yearId: subject.section.year.id,
            sectionId: subject.sectionId,
          })
        ) {
          notFound();
        }

        return (
          <div className="space-y-6">
            <Link
              href="/subjects"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Subjects
            </Link>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold">{subject.name}</h1>
                <span className="rounded-md bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                  {subject.semester?.label ??
                    formatSemesterLabel(subject.semesterNumber) ??
                    "Semester 1"}
                </span>
                {subject.code && (
                  <span className="rounded-md bg-indigo-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                    {subject.code}
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-slate-500">
                {subject.section.year.batch.department.regulation.name} →{" "}
                {subject.section.year.batch.department.code} →{" "}
                {subject.section.year.batch.name} →{" "}
                {subject.section.year.label} →{" "}
                {subject.semester?.label ??
                  formatSemesterLabel(subject.semesterNumber) ??
                  "Semester 1"}{" "}
                → {subject.section.name}
              </p>
              {subject.description && (
                <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
                  {subject.description}
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                <span className="font-semibold text-slate-500">Faculty:</span>
                {subject.faculty.map((f) => (
                  <Link
                    key={f.id}
                    href={f.user.username ? `/u/${f.user.username}` : "#"}
                    className="rounded-full bg-slate-100 px-3 py-0.5 font-medium hover:text-indigo-600 dark:bg-slate-800"
                  >
                    {f.user.name}
                  </Link>
                ))}
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-indigo-600" />
                  <h2 className="text-base font-semibold">
                    Notes, Documents & PPTs ({subject.contentItems.length})
                  </h2>
                </div>
                <div className="mt-3 space-y-2">
                  {subject.contentItems.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      No content tagged with this subject yet.
                    </p>
                  ) : (
                    subject.contentItems.map((item) => {
                      const base =
                        item.type === "NOTE"
                          ? "/notes"
                          : item.type === "DOCUMENT"
                            ? "/documents"
                            : "/ppt";
                      return (
                        <Link
                          key={item.id}
                          href={`${base}/${item.id}`}
                          className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2.5 text-sm hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40"
                        >
                          <div>
                            <p className="font-medium">{item.title}</p>
                            <p className="text-xs text-slate-500">
                              {item.type} {item.unitTag ? `· ${item.unitTag}` : ""} ·{" "}
                              {item.uploader.name} ·{" "}
                              <UploadedAt value={item.createdAt} />
                            </p>
                          </div>
                          <span className="text-xs text-indigo-600">Open →</span>
                        </Link>
                      );
                    })
                  )}
                </div>
              </section>

              <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-emerald-600" />
                    <h2 className="text-base font-semibold">
                      Linked Schedules ({subject.schedules.length})
                    </h2>
                  </div>
                  <div className="mt-2 space-y-2">
                    {subject.schedules.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No linked schedules.
                      </p>
                    ) : (
                      subject.schedules.map((s) => (
                        <Link
                          key={s.id}
                          href={`/schedules/${s.id}`}
                          className="block rounded-xl border border-slate-100 px-3 py-2 text-sm hover:bg-slate-50 dark:border-slate-800"
                        >
                          {s.title} ({s.type}) ·{" "}
                          <UploadedAt
                            value={s.createdAt}
                            className="text-xs text-slate-500"
                          />
                        </Link>
                      ))
                    )}
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <FolderGit2 className="h-4 w-4 text-violet-600" />
                    <h2 className="text-base font-semibold">
                      Subject Projects ({subject.projects.length})
                    </h2>
                  </div>
                  <div className="mt-2 space-y-2">
                    {subject.projects.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No projects linked yet.
                      </p>
                    ) : (
                      subject.projects.map((p) => (
                        <Link
                          key={p.id}
                          href={`/projects/${p.id}`}
                          className="block rounded-xl border border-slate-100 px-3 py-2 text-sm hover:bg-slate-50 dark:border-slate-800"
                        >
                          {p.title} ({p.status}) ·{" "}
                          <UploadedAt
                            value={p.createdAt}
                            className="text-xs text-slate-500"
                          />
                        </Link>
                      ))
                    )}
                  </div>
                </div>
              </section>
            </div>
          </div>
        );
      }}
    </WorkspaceShell>
  );
}

export default function SubjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SubjectDetailView params={params} />
    </Suspense>
  );
}
