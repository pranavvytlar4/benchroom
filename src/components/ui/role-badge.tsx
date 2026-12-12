import { Crown, Shield } from "lucide-react";

interface RoleBadgeProps {
  roleName: string;
  subtitle?: string | null;
}

/**
 * Displays a user's organization role pill, highlighting the exclusive Owner role.
 */
export function RoleBadge({ roleName, subtitle }: RoleBadgeProps) {
  const isOwner = roleName === "Owner";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
        isOwner
          ? "border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-amber-300"
          : "border-accent/30 bg-accent/10 text-accent"
      }`}
    >
      {isOwner ? (
        <Crown className="h-3 w-3 shrink-0" />
      ) : (
        <Shield className="h-3 w-3 shrink-0" />
      )}
      <span>{roleName}</span>
      {subtitle && (
        <span className="font-normal opacity-80">· {subtitle}</span>
      )}
    </span>
  );
}
