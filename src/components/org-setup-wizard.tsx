"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Building2, Loader2 } from "lucide-react";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { StudioSelect } from "@/components/ui/studio-select";

interface OrgSetupWizardProps {
  backHref?: string;
  backLabel?: string;
}

export function OrgSetupWizard({
  backHref = "/dashboard",
  backLabel = "Back to Dashboard",
}: OrgSetupWizardProps) {
  const router = useRouter();
  const [organizationName, setOrganizationName] = useState("");
  const [regulationName, setRegulationName] = useState("R25 Regulation");
  const [departmentName, setDepartmentName] = useState(
    "Computer Science & Engineering (AI & ML)"
  );
  const [departmentCode, setDepartmentCode] = useState("CSM");
  const [batchName, setBatchName] = useState("2025 to 2029 batch");
  const [yearNumber, setYearNumber] = useState("1");
  const [sectionName, setSectionName] = useState("CSM-A");
  const [allowedEmailDomains, setAllowedEmailDomains] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/organizations/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationName,
          regulationName,
          departmentName,
          departmentCode,
          batchName,
          yearNumber: Number(yearNumber),
          yearLabel: `${yearNumber} year`,
          sectionName,
          allowedEmailDomains,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to create organization.");
        return;
      }
      router.push("/structure");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {backLabel}
      </Link>

      <SpotlightCard beam className="p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent ring-1 ring-accent/30">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Organization Setup Wizard</h1>
            <p className="text-xs text-slate-500">
              Creates your college organization, seeds all 8 default roles, and
              builds your first academic hierarchy node.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {error && (
            <p className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </p>
          )}

          <div>
            <label className="block text-xs font-medium">
              College / Organization Name *
            </label>
            <input
              required
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              placeholder="e.g. National Engineering College"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium">Regulation</label>
              <input
                required
                value={regulationName}
                onChange={(e) => setRegulationName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">
                Department Name
              </label>
              <input
                required
                value={departmentName}
                onChange={(e) => setDepartmentName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Batch</label>
              <input
                required
                value={batchName}
                onChange={(e) => setBatchName(e.target.value)}
                placeholder="e.g. 2025 to 2029 batch"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Year</label>
              <StudioSelect
                value={yearNumber}
                onChange={(e) => setYearNumber(e.target.value)}
                className="mt-1 w-full"
              >
                <option value="1">1 year</option>
                <option value="2">2 year</option>
                <option value="3">3 year</option>
                <option value="4">4 year</option>
              </StudioSelect>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium">Dept Code</label>
                <input
                  required
                  value={departmentCode}
                  onChange={(e) => setDepartmentCode(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm uppercase dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Section</label>
                <input
                  required
                  value={sectionName}
                  onChange={(e) => setSectionName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm uppercase dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium">
              Allowed Email Domains (optional, comma-separated)
            </label>
            <input
              value={allowedEmailDomains}
              onChange={(e) => setAllowedEmailDomains(e.target.value)}
              placeholder="e.g. college.edu"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-accent px-6 py-2.5 text-sm font-semibold text-accent-ink shadow-[0_8px_24px_-8px_var(--glow)] transition hover:brightness-110 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Create Organization
          </button>
        </form>
      </SpotlightCard>
    </div>
  );
}
