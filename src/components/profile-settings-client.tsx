"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, Save } from "lucide-react";
import { StudioSelect } from "@/components/ui/studio-select";

interface ProfileSettingsClientProps {
  initialProfile: {
    name: string;
    username: string | null;
    bio: string | null;
    phone: string | null;
    skills: string[];
    githubUrl: string | null;
    linkedinUrl: string | null;
    coverUrl: string | null;
    theme: "LIGHT" | "DARK" | "SYSTEM";
    privacySettings: {
      showEmail: boolean;
      showPhone: boolean;
      showProjects: boolean;
    };
  };
}

export function ProfileSettingsClient({
  initialProfile,
}: ProfileSettingsClientProps) {
  const router = useRouter();
  const [name, setName] = useState(initialProfile.name);
  const [bio, setBio] = useState(initialProfile.bio ?? "");
  const [phone, setPhone] = useState(initialProfile.phone ?? "");
  const [skillsRaw, setSkillsRaw] = useState(initialProfile.skills.join(", "));
  const [githubUrl, setGithubUrl] = useState(initialProfile.githubUrl ?? "");
  const [linkedinUrl, setLinkedinUrl] = useState(
    initialProfile.linkedinUrl ?? ""
  );
  const [coverUrl, setCoverUrl] = useState(initialProfile.coverUrl ?? "");
  const [theme, setTheme] = useState(initialProfile.theme);
  const [privacy, setPrivacy] = useState(initialProfile.privacySettings);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const res = await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        bio,
        phone,
        skills: skillsRaw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        githubUrl,
        linkedinUrl,
        coverUrl,
        theme,
        privacySettings: privacy,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to update profile.");
      return;
    }
    if (theme === "DARK") {
      document.documentElement.classList.add("dark");
    } else if (theme === "LIGHT") {
      document.documentElement.classList.remove("dark");
    }
    setMessage("Profile and privacy settings saved.");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Profile & Privacy Settings
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Customize your public profile, skills tags, theme, and contact
            visibility.
          </p>
        </div>

        {initialProfile.username && (
          <Link
            href={`/u/${initialProfile.username}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
          >
            View Public Profile <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      {error && (
        <p className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}
      {message && (
        <p className="rounded-xl bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
          {message}
        </p>
      )}

      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="grid gap-4 sm:grid-cols-2">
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
              Phone (Optional)
            </label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium">Bio</label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium">
              Skills Tags (comma-separated)
            </label>
            <input
              value={skillsRaw}
              onChange={(e) => setSkillsRaw(e.target.value)}
              placeholder="React, TypeScript, Python, Machine Learning"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">GitHub URL</label>
            <input
              type="url"
              value={githubUrl}
              onChange={(e) => setGithubUrl(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">LinkedIn URL</label>
            <input
              type="url"
              value={linkedinUrl}
              onChange={(e) => setLinkedinUrl(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">
              Cover Banner Image URL (Optional)
            </label>
            <input
              type="url"
              value={coverUrl}
              onChange={(e) => setCoverUrl(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Theme</label>
            <StudioSelect
              value={theme}
              onChange={(e) =>
                setTheme(e.target.value as "LIGHT" | "DARK" | "SYSTEM")
              }
              className="mt-1 w-full"
            >
              <option value="LIGHT">Light</option>
              <option value="DARK">Dark</option>
              <option value="SYSTEM">System</option>
            </StudioSelect>
          </div>
        </div>

        <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Privacy Controls
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={privacy.showEmail}
              onChange={(e) =>
                setPrivacy((p) => ({ ...p, showEmail: e.target.checked }))
              }
            />
            Show my email on my public profile
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={privacy.showPhone}
              onChange={(e) =>
                setPrivacy((p) => ({ ...p, showPhone: e.target.checked }))
              }
            />
            Show my phone number on my public profile
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={privacy.showProjects}
              onChange={(e) =>
                setPrivacy((p) => ({ ...p, showProjects: e.target.checked }))
              }
            />
            Show my projects on my public profile
          </label>
        </div>

        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500"
        >
          <Save className="h-4 w-4" /> Save Profile
        </button>
      </form>
    </div>
  );
}
