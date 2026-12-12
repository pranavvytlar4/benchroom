"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink, Loader2, LogOut, Save } from "lucide-react";
import { RoleBadge } from "@/components/ui/role-badge";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { StudioSelect } from "@/components/ui/studio-select";
import { UserAvatar } from "@/components/ui/user-avatar";

interface ProfileSettingsClientProps {
  initialProfile: {
    email: string;
    name: string;
    username: string | null;
    photoUrl: string | null;
    coverUrl: string | null;
    bio: string | null;
    phone: string | null;
    skills: string[];
    githubUrl: string | null;
    linkedinUrl: string | null;
    theme: "LIGHT" | "DARK" | "SYSTEM";
    privacySettings: {
      showEmail: boolean;
      showPhone: boolean;
      showProjects: boolean;
    };
    memberships?: Array<{
      id: string;
      organizationName: string;
      roleName: string;
      rollNumber: string | null;
    }>;
  };
  backHref?: string;
  backLabel?: string;
  signOutAction?: () => Promise<void>;
}

function normalizeOptionalUrlInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function applyThemeChoice(theme: "LIGHT" | "DARK" | "SYSTEM") {
  if (theme === "DARK") {
    document.documentElement.classList.add("dark");
    try {
      localStorage.setItem("studenthub:theme", "dark");
    } catch {}
    return;
  }
  if (theme === "LIGHT") {
    document.documentElement.classList.remove("dark");
    try {
      localStorage.setItem("studenthub:theme", "light");
    } catch {}
    return;
  }
  try {
    localStorage.removeItem("studenthub:theme");
  } catch {}
  const prefersDark =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle("dark", prefersDark);
}

export function ProfileSettingsClient({
  initialProfile,
  backHref,
  backLabel,
  signOutAction,
}: ProfileSettingsClientProps) {
  const router = useRouter();
  const [name, setName] = useState(initialProfile.name);
  const [username, setUsername] = useState(initialProfile.username ?? "");
  const [savedUsername, setSavedUsername] = useState(initialProfile.username);
  const [photoUrl, setPhotoUrl] = useState(initialProfile.photoUrl ?? "");
  const [coverUrl, setCoverUrl] = useState(initialProfile.coverUrl ?? "");
  const [bio, setBio] = useState(initialProfile.bio ?? "");
  const [phone, setPhone] = useState(initialProfile.phone ?? "");
  const [skillsRaw, setSkillsRaw] = useState(initialProfile.skills.join(", "));
  const [githubUrl, setGithubUrl] = useState(initialProfile.githubUrl ?? "");
  const [linkedinUrl, setLinkedinUrl] = useState(
    initialProfile.linkedinUrl ?? ""
  );
  const [theme, setTheme] = useState(initialProfile.theme);
  const [privacy, setPrivacy] = useState(initialProfile.privacySettings);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      const normalizedGithub = normalizeOptionalUrlInput(githubUrl);
      const normalizedLinkedin = normalizeOptionalUrlInput(linkedinUrl);
      const normalizedPhoto = normalizeOptionalUrlInput(photoUrl);
      const normalizedCover = normalizeOptionalUrlInput(coverUrl);

      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          ...(username.trim() ? { username: username.trim().toLowerCase() } : {}),
          photoUrl: normalizedPhoto,
          coverUrl: normalizedCover,
          bio,
          phone,
          skills: skillsRaw
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          githubUrl: normalizedGithub,
          linkedinUrl: normalizedLinkedin,
          theme,
          privacySettings: privacy,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to update profile.");
        return;
      }

      if (json.profile?.username) {
        setUsername(json.profile.username);
        setSavedUsername(json.profile.username);
      }
      setPhotoUrl(normalizedPhoto);
      setCoverUrl(normalizedCover);
      setGithubUrl(normalizedGithub);
      setLinkedinUrl(normalizedLinkedin);

      applyThemeChoice(theme);
      setMessage("Profile and privacy settings saved.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {backHref && (
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted transition hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {backLabel || "Back"}
        </Link>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Profile &amp; Privacy Settings
          </h1>
          <p className="text-sm text-ink-muted">
            Customize your name, handle, avatar, skills, theme, and contact visibility.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {savedUsername && (
            <Link
              href={`/u/${savedUsername}`}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-line bg-bg-elev px-4 py-1.5 text-xs font-semibold text-ink transition hover:border-line-strong hover:bg-bg-subtle"
            >
              View Public Profile <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          )}
          {signOutAction && (
            <form action={signOutAction}>
              <button
                type="submit"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-line bg-bg-elev px-4 py-1.5 text-xs font-semibold text-ink-muted transition hover:border-line-strong hover:bg-bg-subtle hover:text-ink"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </form>
          )}
        </div>
      </div>

      {error && (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-400">
          {error}
        </p>
      )}
      {message && (
        <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-400">
          {message}
        </p>
      )}

      <SpotlightCard beam className="p-6">
        <form onSubmit={handleSave} className="space-y-6">
          <div className="flex items-center gap-4 border-b border-line pb-5">
            <UserAvatar
              name={name || initialProfile.name}
              photoUrl={photoUrl}
              size="lg"
              className="h-16 w-16 rounded-2xl text-lg"
            />
            <div className="min-w-0">
              <p className="truncate text-base font-semibold text-ink">
                {name || initialProfile.name}
              </p>
              <p className="truncate font-mono text-xs text-ink-muted">
                {username ? `@${username.toLowerCase()}` : initialProfile.email}
              </p>
              <p className="mt-0.5 truncate font-mono text-[11px] text-ink-muted">
                {initialProfile.email}
              </p>
              {initialProfile.memberships &&
                initialProfile.memberships.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {initialProfile.memberships.map((m) => (
                      <RoleBadge
                        key={m.id}
                        roleName={m.roleName}
                        subtitle={m.organizationName}
                      />
                    ))}
                  </div>
                )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-ink">
                Full Name *
              </label>
              <input
                required
                minLength={2}
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/80 px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink">
                Username (3–20 letters, numbers, _)
              </label>
              <input
                pattern="[a-zA-Z0-9_]{3,20}"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase())}
                placeholder="your_handle"
                className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/80 px-3 py-2 font-mono text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink">
                Phone (Optional)
              </label>
              <input
                maxLength={24}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/80 px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink">
                Theme
              </label>
              <StudioSelect
                value={theme}
                onChange={(e) =>
                  setTheme(e.target.value as "LIGHT" | "DARK" | "SYSTEM")
                }
                className="mt-1.5 w-full"
              >
                <option value="LIGHT">Light</option>
                <option value="DARK">Dark</option>
                <option value="SYSTEM">System</option>
              </StudioSelect>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink">Bio</label>
              <textarea
                rows={2}
                maxLength={500}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="A short introduction about your interests or role..."
                className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/80 px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink">
                Skills Tags (comma-separated)
              </label>
              <input
                value={skillsRaw}
                onChange={(e) => setSkillsRaw(e.target.value)}
                placeholder="React, TypeScript, Python, Machine Learning"
                className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/80 px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink">
                GitHub URL
              </label>
              <input
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                placeholder="https://github.com/username"
                className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/80 px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink">
                LinkedIn URL
              </label>
              <input
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                placeholder="https://linkedin.com/in/username"
                className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/80 px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink">
                Profile Photo URL (Optional)
              </label>
              <input
                value={photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                placeholder="https://..."
                className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/80 px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink">
                Cover Banner Image URL (Optional)
              </label>
              <input
                value={coverUrl}
                onChange={(e) => setCoverUrl(e.target.value)}
                placeholder="https://..."
                className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/80 px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2.5 border-t border-line pt-4">
            <p className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
              Privacy Controls
            </p>
            <label className="flex items-center gap-2.5 text-sm text-ink">
              <input
                type="checkbox"
                checked={privacy.showEmail}
                onChange={(e) =>
                  setPrivacy((p) => ({ ...p, showEmail: e.target.checked }))
                }
                className="rounded border-line accent-accent"
              />
              Show my email on my public profile
            </label>
            <label className="flex items-center gap-2.5 text-sm text-ink">
              <input
                type="checkbox"
                checked={privacy.showPhone}
                onChange={(e) =>
                  setPrivacy((p) => ({ ...p, showPhone: e.target.checked }))
                }
                className="rounded border-line accent-accent"
              />
              Show my phone number on my public profile
            </label>
            <label className="flex items-center gap-2.5 text-sm text-ink">
              <input
                type="checkbox"
                checked={privacy.showProjects}
                onChange={(e) =>
                  setPrivacy((p) => ({ ...p, showProjects: e.target.checked }))
                }
                className="rounded border-line accent-accent"
              />
              Show my projects on my public profile
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-accent px-6 py-2.5 text-xs font-semibold text-accent-ink shadow-[0_8px_24px_-8px_var(--glow)] transition hover:brightness-110 disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            {saving ? "Saving..." : "Save Profile"}
          </button>
        </form>
      </SpotlightCard>
    </div>
  );
}
