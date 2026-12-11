import Link from "next/link";
import { BenchroomLogo } from "@/components/ui/benchroom-logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";

interface BrandHeaderProps {
  href?: string;
  label?: string;
  showThemeToggle?: boolean;
}

/**
 * Clean minimal top header matching the home page — no pill wrapper or icon background box.
 */
export function BrandHeader({
  href = "/",
  label,
  showThemeToggle = true,
}: BrandHeaderProps) {
  return (
    <header className="w-full px-5 pt-5 sm:px-10">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3">
        <Link
          href={href}
          className="flex items-center gap-3 text-ink transition-opacity hover:opacity-85"
        >
          <BenchroomLogo className="h-7 w-7 shrink-0 sm:h-8 sm:w-8" />
          <span className="text-base font-semibold tracking-tight sm:text-lg">
            Benchroom
          </span>
        </Link>

        <div className="flex items-center gap-3">
          {label && (
            <span className="hidden font-mono text-xs text-ink-muted sm:inline">
              {label}
            </span>
          )}
          {showThemeToggle && <ThemeToggle />}
        </div>
      </div>
    </header>
  );
}
