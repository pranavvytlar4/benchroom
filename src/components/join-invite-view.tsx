import { redirect } from "next/navigation";
import { ShieldAlert, Sparkles } from "lucide-react";
import { signInWithGoogleAction } from "@/app/actions/auth";
import { getSafeSession } from "@/auth";
import { JoinInviteClient } from "@/components/join-invite-client";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { getPrisma } from "@/lib/prisma";

export async function JoinInviteView({
  token,
  callbackPath,
}: {
  token: string;
  callbackPath: string;
}) {
  const prisma = getPrisma();
  const link = await prisma.inviteLink.findUnique({
    where: { token },
    include: {
      organization: { select: { name: true } },
      role: { select: { name: true } },
    },
  });
  const emailInv = link
    ? null
    : await prisma.emailInvite.findUnique({
        where: { token },
        include: {
          organization: { select: { name: true } },
          role: { select: { name: true } },
        },
      });

  const invite = link ?? emailInv;
  if (!invite) {
    return (
      <SpotlightCard className="mx-auto max-w-md p-7 text-center">
        <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-rose-500/15 text-rose-400">
          <ShieldAlert className="h-5 w-5" />
        </span>
        <h1 className="text-lg font-semibold text-ink">Invalid Invitation</h1>
        <p className="mt-2 text-sm text-ink-muted">
          This invite link was not found or has been deleted.
        </p>
      </SpotlightCard>
    );
  }

  const now = new Date();
  const isInvalid = link
    ? !link.active ||
      Boolean(link.expiresAt && link.expiresAt < now) ||
      Boolean(link.maxUses !== null && link.usedCount >= link.maxUses)
    : emailInv!.status !== "PENDING" || emailInv!.expiresAt < now;

  if (isInvalid) {
    return (
      <SpotlightCard className="mx-auto max-w-md p-7 text-center">
        <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-amber-500/15 text-amber-400">
          <ShieldAlert className="h-5 w-5" />
        </span>
        <h1 className="text-lg font-semibold text-ink">
          Invitation Unavailable
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          This invitation for {invite.organization.name} has expired, reached
          its limit, or been disabled.
        </p>
      </SpotlightCard>
    );
  }

  const session = await getSafeSession();
  if (!session?.user?.id || !session.user.email) {
    return (
      <SpotlightCard
        beam
        className="mx-auto max-w-md p-7 text-center"
        contentClassName="space-y-5"
      >
        <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-accent/15 text-accent ring-1 ring-accent/30">
          <Sparkles className="h-5 w-5" />
        </span>
        <div className="space-y-1.5">
          <h1 className="text-xl font-semibold tracking-tight text-ink">
            You&apos;re invited to {invite.organization.name}
          </h1>
          <p className="text-sm text-ink-muted">
            Role: <span className="font-semibold text-ink">{invite.role.name}</span> · Sign in with Google to accept.
          </p>
        </div>
        <form
          action={async () => {
            "use server";
            await signInWithGoogleAction(callbackPath);
          }}
        >
          <button
            type="submit"
            className="inline-flex min-h-[46px] w-full items-center justify-center rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink shadow-[0_8px_24px_-8px_var(--glow)] transition hover:brightness-110"
          >
            Continue with Google
          </button>
        </form>
      </SpotlightCard>
    );
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      name: true,
      username: true,
      memberships: {
        where: {
          organizationId: invite.organizationId,
          status: "ACTIVE",
        },
        select: { id: true },
        take: 1,
      },
    },
  });

  if (dbUser && dbUser.memberships.length > 0) {
    redirect("/dashboard");
  }

  return (
    <div className="mx-auto max-w-lg">
      <JoinInviteClient
        token={token}
        organizationName={invite.organization.name}
        roleName={invite.role.name}
        scopeType={invite.scopeType}
        needsUsername={!dbUser?.username}
        initialName={dbUser?.name ?? session.user.name ?? ""}
        userEmail={session.user.email}
      />
    </div>
  );
}
