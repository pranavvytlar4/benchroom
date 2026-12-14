"use client";

import { useState } from "react";

interface OrgBannerProps {
  bannerUrl?: string | null;
  organizationName: string;
  className?: string;
  children?: React.ReactNode;
}

/**
 * Renders an organization's custom banner cover image with a smooth studio gradient fallback.
 */
export function OrgBanner({
  bannerUrl,
  organizationName,
  className = "h-44 sm:h-56",
  children,
}: OrgBannerProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showBanner = Boolean(bannerUrl && failedUrl !== bannerUrl);

  return (
    <div
      className={`relative w-full overflow-hidden border-b border-line/60 bg-gradient-to-br from-accent/35 via-bg-subtle to-accent-2/25 ${className}`}
    >
      {showBanner ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={bannerUrl!}
          alt={`${organizationName} banner`}
          onError={() => setFailedUrl(bannerUrl ?? null)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          aria-hidden="true"
          className="studio-grid-bg absolute inset-0 opacity-60"
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-bg-elev/55 via-transparent to-transparent"
      />
      {children}
    </div>
  );
}
