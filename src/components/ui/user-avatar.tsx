interface UserAvatarProps {
  name: string;
  photoUrl?: string | null;
  size?: "xs" | "sm" | "lg";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps["size"]>, string> = {
  xs: "h-7 w-7 text-[11px] rounded-full",
  sm: "h-8 w-8 text-xs rounded-full",
  lg: "h-20 w-20 text-xl rounded-2xl",
};

/**
 * Displays a user's avatar photo with an automatic initials fallback.
 */
export function UserAvatar({
  name,
  photoUrl,
  size = "sm",
  className = "",
}: UserAvatarProps) {
  const initials = name.trim().slice(0, 2).toUpperCase() || "U";
  const hasPhoto = Boolean(
    photoUrl && (photoUrl.startsWith("https://") || photoUrl.startsWith("http://"))
  );

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-accent/20 font-mono font-semibold text-accent ring-1 ring-accent/30 ${SIZE_CLASSES[size]} ${className}`}
    >
      <span>{initials}</span>
      {hasPhoto && (
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${encodeURI(photoUrl!)})` }}
        />
      )}
    </span>
  );
}
