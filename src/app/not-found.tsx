import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { BrandHeader } from "@/components/ui/brand-header";
import { SpotlightCard } from "@/components/ui/spotlight-card";

export default function NotFoundPage() {
  return (
    <AuroraBackground className="flex min-h-[100svh] flex-col justify-between">
      <BrandHeader label="404 · Not Found" showThemeToggle={false} />

      <main
        id="main-content"
        className="mx-auto my-auto w-full max-w-2xl px-4 py-16 sm:px-6"
      >
        <SpotlightCard beam className="p-8 sm:p-10">
          <div className="space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-line bg-bg-subtle/80 px-3 py-1 font-mono text-xs text-ink-muted">
              <Compass className="h-3.5 w-3.5 text-accent" />
              <span>Page Unavailable</span>
            </div>

            <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-5xl">
              This academic node could not be found.
            </h1>

            <p className="text-sm leading-relaxed text-ink-muted sm:text-base">
              The note, schedule, share link, or college section you requested may
              have been archived or moved inside your organization.
            </p>

            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/dashboard"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink shadow-[0_8px_24px_-8px_var(--glow)] transition hover:brightness-110"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Dashboard
              </Link>
              <Link
                href="/"
                className="inline-flex min-h-[44px] items-center rounded-full border border-line bg-bg-subtle/80 px-5 py-2.5 text-sm font-semibold text-ink transition hover:border-line-strong"
              >
                Home
              </Link>
            </div>
          </div>
        </SpotlightCard>
      </main>

      <footer className="mx-auto w-full max-w-5xl px-4 pb-6 text-center text-xs text-ink-muted">
        Benchroom · Developed by{" "}
        <span className="font-medium text-ink">Pranav Vytla</span>
      </footer>
    </AuroraBackground>
  );
}
