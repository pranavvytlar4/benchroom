import { formatUploadTimestamp, toIsoTimestamp } from "@/lib/date-format";

interface UploadedAtProps {
  value: string | Date | null | undefined;
  prefix?: string;
  showTime?: boolean;
  className?: string;
}

/**
 * Hydration-safe semantic timestamp element for uploaded documents, PPTs, projects, and schedules.
 */
export function UploadedAt({
  value,
  prefix,
  showTime = true,
  className,
}: UploadedAtProps) {
  const iso = toIsoTimestamp(value);
  if (!iso) return null;

  const display = formatUploadTimestamp(iso, { includeTime: showTime });
  const title = formatUploadTimestamp(iso, { includeTime: true });

  return (
    <time
      dateTime={iso}
      title={title}
      suppressHydrationWarning
      className={className}
    >
      {prefix ? `${prefix} ${display}` : display}
    </time>
  );
}
