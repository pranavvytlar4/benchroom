"use client";

import { useEffect, useState } from "react";
import { Download, ExternalLink, Lock } from "lucide-react";
import { SpotlightCard } from "@/components/ui/spotlight-card";

interface SharedPayload {
  targetType: "NOTE" | "DOCUMENT" | "PPT" | "SCHEDULE" | "PROJECT";
  accessLevel: "VIEW_ONLY" | "VIEW_AND_DOWNLOAD";
  viewCount: number;
  ownerName: string;
  item?: {
    id: string;
    type: string;
    title: string;
    description: string | null;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    previewUrl: string;
    downloadUrl: string | null;
  };
  schedule?: {
    id: string;
    type: string;
    title: string;
    description: string | null;
    data: { entries?: { title: string; day?: string; period?: string; room?: string }[] };
  };
  project?: {
    id: string;
    title: string;
    description: string;
    domain: string;
    techStack: string[];
    githubUrl: string | null;
    demoUrl: string | null;
    status: string;
    members: { role: string; name: string; username: string | null }[];
  };
}

export function ShareViewerClient({
  token,
  signInHref,
}: {
  token: string;
  signInHref: string;
}) {
  const [payload, setPayload] = useState<SharedPayload | null>(null);
  const [statusError, setStatusError] = useState<{
    code?: string;
    message: string;
  } | null>(null);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(true);

  async function fetchItem(pw?: string) {
    setLoading(true);
    setStatusError(null);
    try {
      const res = await fetch(
        `/api/share/${token}`,
        pw !== undefined
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ password: pw }),
            }
          : undefined
      );
      const json = await res.json();
      if (!res.ok) {
        setStatusError({ code: json.code, message: json.error });
        return;
      }
      setPayload(json);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let ignore = false;
    fetch(`/api/share/${token}`)
      .then(async (res) => {
        const json = await res.json();
        if (ignore) return;
        if (!res.ok) {
          setStatusError({ code: json.code, message: json.error });
        } else {
          setPayload(json);
        }
      })
      .catch(() => {
        if (!ignore) {
          setStatusError({ message: "Unable to load shared item." });
        }
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [token]);

  if (loading) {
    return (
      <SpotlightCard className="mx-auto max-w-2xl p-8 text-center text-sm text-ink-muted">
        Loading shared item...
      </SpotlightCard>
    );
  }

  if (statusError?.code === "AUTH_REQUIRED") {
    return (
      <SpotlightCard
        beam
        className="mx-auto max-w-md p-7 text-center"
        contentClassName="space-y-4"
      >
        <Lock className="mx-auto h-8 w-8 text-accent" />
        <h1 className="text-lg font-semibold text-ink">
          Organization Members Only
        </h1>
        <p className="text-sm text-ink-muted">{statusError.message}</p>
        <a
          href={signInHref}
          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-accent py-2.5 text-sm font-semibold text-accent-ink shadow-[0_8px_24px_-8px_var(--glow)] transition hover:brightness-110"
        >
          Sign in with Google
        </a>
      </SpotlightCard>
    );
  }

  if (
    statusError?.code === "PASSWORD_REQUIRED" ||
    statusError?.code === "INVALID_PASSWORD"
  ) {
    return (
      <SpotlightCard beam className="mx-auto max-w-md p-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void fetchItem(password);
          }}
          className="space-y-4"
        >
          <div className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-accent" />
            <h1 className="text-lg font-semibold text-ink">
              Password Protected Item
            </h1>
          </div>
          {statusError.code === "INVALID_PASSWORD" && (
            <p className="text-xs text-rose-400">{statusError.message}</p>
          )}
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter share link password"
            className="w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-accent py-2 text-sm font-semibold text-accent-ink shadow-[0_8px_24px_-8px_var(--glow)] transition hover:brightness-110"
          >
            Unlock Shared Item
          </button>
        </form>
      </SpotlightCard>
    );
  }

  if (statusError || !payload) {
    return (
      <SpotlightCard className="mx-auto max-w-md p-7 text-center">
        <h1 className="text-lg font-semibold text-ink">Link Unavailable</h1>
        <p className="mt-2 text-sm text-ink-muted">
          {statusError?.message || "Shared item could not be loaded."}
        </p>
      </SpotlightCard>
    );
  }

  return (
    <SpotlightCard
      beam
      className="mx-auto max-w-3xl p-6 sm:p-8"
      contentClassName="space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div>
          <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
            Shared {payload.targetType}
          </span>
          <p className="mt-1 text-xs text-slate-500">
            Shared by {payload.ownerName} ·{" "}
            {payload.accessLevel === "VIEW_ONLY"
              ? "View only"
              : "View & download"}
          </p>
        </div>

        {payload.item?.downloadUrl && (
          <a
            href={payload.item.downloadUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Download className="h-3.5 w-3.5" /> Download
          </a>
        )}
      </div>

      {payload.item && (
        <div className="space-y-4">
          <h1 className="text-2xl font-bold">{payload.item.title}</h1>
          {payload.item.description && (
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {payload.item.description}
            </p>
          )}
          {payload.item.mimeType.includes("pdf") ||
          payload.item.fileName.toLowerCase().endsWith(".pdf") ? (
            <iframe
              src={payload.item.previewUrl}
              title={payload.item.title}
              className="h-[520px] w-full rounded-xl border border-slate-200 dark:border-slate-800"
            />
          ) : payload.item.mimeType.startsWith("image/") ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={payload.item.previewUrl}
              alt={payload.item.title}
              className="mx-auto max-h-[520px] rounded-xl object-contain"
            />
          ) : (
            <p className="rounded-xl bg-slate-50 p-6 text-sm text-slate-600 dark:bg-slate-950 dark:text-slate-300">
              File: <span className="font-mono">{payload.item.fileName}</span> (
              {(payload.item.fileSizeBytes / 1024).toFixed(1)} KB)
            </p>
          )}
        </div>
      )}

      {payload.schedule && (
        <div className="space-y-4">
          <h1 className="text-2xl font-bold">{payload.schedule.title}</h1>
          {payload.schedule.description && (
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {payload.schedule.description}
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800">
                  <th className="py-2 pr-4">Item</th>
                  <th className="py-2 pr-4">Day</th>
                  <th className="py-2 pr-4">Period / Time</th>
                  <th className="py-2">Room / Venue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(payload.schedule.data?.entries ?? []).map((row, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 pr-4 font-medium">{row.title}</td>
                    <td className="py-2.5 pr-4 text-slate-500">
                      {row.day || "—"}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-500">
                      {row.period || "—"}
                    </td>
                    <td className="py-2.5 text-slate-500">{row.room || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {payload.project && (
        <div className="space-y-4">
          <h1 className="text-2xl font-bold">{payload.project.title}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {payload.project.description}
          </p>
          <div className="flex flex-wrap gap-2">
            {payload.project.techStack.map((t) => (
              <span
                key={t}
                className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs dark:bg-slate-800"
              >
                {t}
              </span>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            {payload.project.githubUrl && (
              <a
                href={payload.project.githubUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
              >
                GitHub Repository <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            {payload.project.demoUrl && (
              <a
                href={payload.project.demoUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold dark:border-slate-700"
              >
                Live Demo <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
          <div className="border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800">
            Team:{" "}
            {payload.project.members
              .map((m) => `${m.name} (${m.role})`)
              .join(", ")}
          </div>
        </div>
      )}
    </SpotlightCard>
  );
}
