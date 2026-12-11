"use client";

import { useState } from "react";
import { Check, Copy, Link2, RefreshCw, Share2, Trash2, X } from "lucide-react";
import { StudioSelect } from "@/components/ui/studio-select";

interface ExistingShareLink {
  id: string;
  token: string;
  audience: "ORG_MEMBERS" | "ANYONE_WITH_LINK";
  accessLevel: "VIEW_ONLY" | "VIEW_AND_DOWNLOAD";
  expiresAt: string | null;
  revoked: boolean;
  viewCount: number;
  hasPassword: boolean;
}

interface ShareButtonProps {
  organizationId: string;
  targetType: "NOTE" | "DOCUMENT" | "PPT" | "SCHEDULE" | "PROJECT";
  targetId: string;
  permanentPath: string;
  allowPublicShareLinks?: boolean;
  compact?: boolean;
}

export function ShareButton({
  organizationId,
  targetType,
  targetId,
  permanentPath,
  allowPublicShareLinks = false,
  compact = false,
}: ShareButtonProps) {
  const [open, setOpen] = useState(false);
  const [links, setLinks] = useState<ExistingShareLink[]>([]);
  const [loading, setLoading] = useState(false);
  const [audience, setAudience] = useState<"ORG_MEMBERS" | "ANYONE_WITH_LINK">(
    "ORG_MEMBERS"
  );
  const [accessLevel, setAccessLevel] = useState<
    "VIEW_ONLY" | "VIEW_AND_DOWNLOAD"
  >("VIEW_AND_DOWNLOAD");
  const [expiresAt, setExpiresAt] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function loadLinks() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/org/${organizationId}/share-links?targetId=${encodeURIComponent(
          targetId
        )}`
      );
      const data = await res.json();
      if (res.ok) {
        setLinks(data.shareLinks ?? []);
      }
    } finally {
      setLoading(false);
    }
  }

  function handleOpen() {
    setOpen(true);
    void loadLinks();
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/org/${organizationId}/share-links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType,
          targetId,
          audience,
          accessLevel,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
          password: password.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to create share link.");
        return;
      }
      setPassword("");
      setExpiresAt("");
      setLinks((prev) => [json.shareLink, ...prev]);
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdateLink(
    linkId: string,
    payload: { revoked?: boolean; regenerate?: boolean }
  ) {
    const res = await fetch(`/api/share-links/${linkId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (res.ok) {
      setLinks((prev) =>
        prev.map((l) => (l.id === linkId ? json.shareLink : l))
      );
    }
  }

  async function copyUrl(path: string, key: string) {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    await navigator.clipboard.writeText(`${origin}${path}`);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 2000);
  }

  return (
    <>
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => void copyUrl(permanentPath, "perm")}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          title="Copy item link"
        >
          {copiedId === "perm" ? (
            <Check className="h-3.5 w-3.5 text-emerald-600" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          {!compact && <span>Copy link</span>}
        </button>

        <button
          type="button"
          onClick={handleOpen}
          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
        >
          <Share2 className="h-3.5 w-3.5" />
          {!compact && <span>Share</span>}
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-indigo-600" />
                <h3 className="text-base font-semibold">Share {targetType}</h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="mt-4 space-y-3">
              {error && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">
                  {error}
                </p>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Who can open
                  </label>
                  <StudioSelect
                    value={audience}
                    onChange={(e) =>
                      setAudience(
                        e.target.value as "ORG_MEMBERS" | "ANYONE_WITH_LINK"
                      )
                    }
                    className="mt-1 w-full text-xs"
                  >
                    <option value="ORG_MEMBERS">Organization members only</option>
                    <option
                      value="ANYONE_WITH_LINK"
                      disabled={!allowPublicShareLinks}
                    >
                      Anyone with the link{" "}
                      {!allowPublicShareLinks ? "(Disabled by Admin)" : ""}
                    </option>
                  </StudioSelect>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Access level
                  </label>
                  <StudioSelect
                    value={accessLevel}
                    onChange={(e) =>
                      setAccessLevel(
                        e.target.value as "VIEW_ONLY" | "VIEW_AND_DOWNLOAD"
                      )
                    }
                    className="mt-1 w-full text-xs"
                  >
                    <option value="VIEW_AND_DOWNLOAD">View & download</option>
                    <option value="VIEW_ONLY">View only</option>
                  </StudioSelect>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Expiry (optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Password (optional, min 4 chars)
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Leave blank for none"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                Create Share Link
              </button>
            </form>

            <div className="mt-5 space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-500">
                Active & Previous Share Links ({links.length})
              </p>
              {links.map((l) => (
                <div
                  key={l.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono font-medium">
                      /s/{l.token}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {l.audience === "ANYONE_WITH_LINK"
                        ? "Public link"
                        : "Members only"}{" "}
                      ·{" "}
                      {l.accessLevel === "VIEW_ONLY"
                        ? "View only"
                        : "View & download"}{" "}
                      · {l.viewCount} views
                      {l.hasPassword ? " · Password" : ""}
                      {l.revoked ? " · REVOKED" : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {!l.revoked && (
                      <button
                        type="button"
                        onClick={() => void copyUrl(`/s/${l.token}`, l.id)}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        {copiedId === l.id ? "Copied!" : "Copy"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateLink(l.id, { regenerate: true })
                      }
                      title="Regenerate token"
                      className="rounded-lg border border-slate-200 p-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                    {!l.revoked && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateLink(l.id, { revoked: true })
                        }
                        title="Revoke link"
                        className="rounded-lg border border-red-200 p-1 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
