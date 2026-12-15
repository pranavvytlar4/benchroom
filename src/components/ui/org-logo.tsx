"use client";

import { useState } from "react";
import { getOrgMonogram } from "@/lib/org-branding";

interface OrgLogoProps {
  name: string;
  logoUrl?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<OrgLogoProps["size"]>, string> = {
  xs: "h-6 w-6 rounded-md text-[10px]",
  sm: "h-8 w-8 rounded-lg text-[11px]",
  md: "h-11 w-11 rounded-xl text-xs",
  lg: "h-20 w-20 rounded-2xl text-xl sm:h-24 sm:w-24",
  xl: "h-24 w-24 rounded-3xl text-2xl sm:h-28 sm:w-28",
};

/**
 * Displays an organization's logo image with automatic monogram initials fallback.
 */
export function OrgLogo({
  name,
  logoUrl,
  size = "sm",
  className = "",
}: OrgLogoProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const monogram = getOrgMonogram(name);
  const showImage = Boolean(logoUrl && failedUrl !== logoUrl);

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-line-strong/60 bg-bg-subtle font-mono font-bold tracking-tight text-accent shadow-sm ${SIZE_CLASSES[size]} ${className}`}
    >
      <span aria-hidden={showImage}>{monogram}</span>
      {showImage && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl!}
          alt={`${name} logo`}
          onError={() => setFailedUrl(logoUrl ?? null)}
          className="absolute inset-0 h-full w-full bg-bg-elev object-cover"
        />
      )}
    </span>
  );
}
