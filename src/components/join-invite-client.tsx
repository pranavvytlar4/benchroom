"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, GraduationCap, Loader2 } from "lucide-react";
import { OrgBanner } from "@/components/ui/org-banner";
import { OrgLogo } from "@/components/ui/org-logo";
import { SpotlightCard } from "@/components/ui/spotlight-card";

interface JoinInviteClientProps {
  token: string;
  organizationName: string;
  organizationLogoUrl?: string | null;
  organizationBannerUrl?: string | null;
  roleName: string;
  scopeType: string;
  needsUsername: boolean;
  initialName: string;
  userEmail: string;
}

export function JoinInviteClient({
  token,
  organizationName,
  organizationLogoUrl = null,
  organizationBannerUrl = null,
  roleName,
  scopeType,
  needsUsername,
  initialName,
  userEmail,
}: JoinInviteClientProps) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [username, setUsername] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isStudent =
    roleName.toLowerCase().includes("student") || roleName === "CR";
  const isFaculty = roleName.toLowerCase().includes("faculty");

  async function handleAccept(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/join/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(needsUsername ? { name, username } : {}),
          rollNumber: isStudent ? rollNumber : "",
          employeeId: isFaculty ? employeeId : "",
        }),
      });
      let json: { error?: string; redirectTo?: string } = {};
      try {
        json = (await res.json()) as { error?: string; redirectTo?: string };
      } catch {
        json = {};
      }
      if (!res.ok) {
        setError(json.error || "Unable to accept invitation.");
        if (res.status === 401) {
          router.refresh();
        }
        return;
      }
      router.push(json.redirectTo || "/dashboard");
      router.refresh();
    } catch {
      setError("Network error while accepting invitation. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SpotlightCard beam className="overflow-hidden">
      {organizationBannerUrl && (
        <OrgBanner
          bannerUrl={organizationBannerUrl}
          organizationName={organizationName}
          className="h-40 sm:h-48"
        />
      )}
      <form onSubmit={handleAccept} className="space-y-4 p-6">
      <div
        className={`flex gap-3.5 ${organizationBannerUrl ? "items-start" : "items-center"}`}
      >
        {organizationLogoUrl ? (
          <OrgLogo
            name={organizationName}
            logoUrl={organizationLogoUrl}
            size={organizationBannerUrl ? "lg" : "md"}
            className={
              organizationBannerUrl
                ? "relative z-20 -mt-14 border-4 border-bg-elev bg-bg-elev shadow-lg sm:-mt-16"
                : ""
            }
          />
        ) : (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <GraduationCap className="h-5 w-5" />
          </div>
        )}
        <div>
          <h1 className="text-lg font-bold">Join {organizationName}</h1>
          <p className="text-xs text-slate-500">
            Role: <span className="font-semibold">{roleName}</span> ({scopeType}{" "}
            scope) · Signed in as {userEmail}
          </p>
        </div>
      </div>

      {error && (
        <p className="rounded-xl bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}

      {needsUsername && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium">Full Name *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">
              Username * (3–20 chars)
            </label>
            <input
              required
              pattern="[a-zA-Z0-9_]{3,20}"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="student_handle"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>
      )}

      {isStudent && (
        <div>
          <label className="block text-xs font-medium">
            Roll Number * (unique inside college, stored uppercase)
          </label>
          <input
            required
            value={rollNumber}
            onChange={(e) => setRollNumber(e.target.value.toUpperCase())}
            placeholder="22CSE104"
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
      )}

      {isFaculty && (
        <div>
          <label className="block text-xs font-medium">
            Employee ID (Optional)
          </label>
          <input
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            placeholder="FAC-1042"
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-accent py-2.5 text-sm font-semibold text-accent-ink shadow-[0_8px_24px_-8px_var(--glow)] transition hover:brightness-110 disabled:opacity-60"
      >
        {submitting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <CheckCircle2 className="h-4 w-4" />
        )}
        Accept Invitation & Join
      </button>
      </form>
    </SpotlightCard>
  );
}
