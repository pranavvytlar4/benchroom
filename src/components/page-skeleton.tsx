export function PageSkeleton() {
  return (
    <div className="min-h-[100svh] bg-bg p-4 sm:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div className="h-9 w-56 animate-pulse rounded-xl bg-bg-subtle" />
          <div className="h-9 w-36 animate-pulse rounded-full bg-bg-subtle" />
        </div>
        <div className="h-36 animate-pulse rounded-2xl border border-line bg-bg-elev/80" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="h-28 animate-pulse rounded-2xl border border-line bg-bg-elev/80" />
          <div className="h-28 animate-pulse rounded-2xl border border-line bg-bg-elev/80" />
          <div className="h-28 animate-pulse rounded-2xl border border-line bg-bg-elev/80" />
          <div className="h-28 animate-pulse rounded-2xl border border-line bg-bg-elev/80" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="h-52 animate-pulse rounded-2xl border border-line bg-bg-elev/80" />
          <div className="h-52 animate-pulse rounded-2xl border border-line bg-bg-elev/80" />
        </div>
      </div>
    </div>
  );
}
