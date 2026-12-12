import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { signInWithGoogleAction } from "@/app/actions/auth";
import { getSafeSession } from "@/auth";
import { JoinInviteClient } from "@/components/join-invite-client";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { getPrisma } from "@/lib/prisma";
import { isPlatformOwnerEmail, OWNER_EMAIL } from "@/lib/rbac";
import { isEmailAllowedForOrg } from "@/lib/validators";
import { parseOrgSettings } from "@/server/active-context";

function GooglePromptCard({
  title,
  message,
  buttonLabel,
  callbackPath,
}: {
  title: string;
  message: string;
  buttonLabel: string;
  callbackPath: string;
}) {
  return (
    <SpotlightCard
      beam
      className="mx-auto max-w-md p-7 text-center"
      contentClassName="space-y-5"
    >
      <div className="space-y-1.5">
        <h1 className="text-xl font-semibold tracking-tight text-ink">
          {title}
        </h1>
        <p className="text-sm text-ink-muted">{message}</p>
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
          {buttonLabel}
        </button>
      </form>
    </SpotlightCard>
  );
}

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
      organization: { select: { name: true, settings: true } },
      role: { select: { name: true } },
    },
  });
  const emailInv = link
    ? null
    : await prisma.emailInvite.findUnique({
        where: { token },
        include: {
          organization: { select: { name: true, settings: true } },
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

  const session = await getSafeSession();
  const dbUser = session?.user?.id
    ? await prisma.user.findUnique({
        where: { id: session.user.id },
        select: {
          email: true,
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
      })
    : null;

  // Redirect already-active members straight into the workspace before checking used status.
  if (dbUser && dbUser.memberships.length > 0) {
    redirect("/dashboard");
  }

  const now = new Date();
  const isAcceptedEmailUnauthenticated =
    Boolean(emailInv) &&
    emailInv!.status === "ACCEPTED" &&
    emailInv!.expiresAt >= now &&
    !dbUser;

  const isInvalid = link
    ? !link.active ||
      Boolean(link.expiresAt && link.expiresAt < now) ||
      Boolean(link.maxUses !== null && link.usedCount >= link.maxUses)
    : (!isAcceptedEmailUnauthenticated && emailInv!.status !== "PENDING") ||
      emailInv!.expiresAt < now;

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

  if (!session?.user?.id || !session.user.email || !dbUser) {
    const staleSession = Boolean(session?.user?.id && !dbUser);
    return (
      <GooglePromptCard
        title={`You're invited to ${invite.organization.name}`}
        message={
          staleSession
            ? `Your previous session expired or was reset. Sign in with Google as ${invite.role.name} to continue.`
            : emailInv
              ? `Role: ${invite.role.name} · Sign in with Google (${emailInv.email}) to accept.`
              : `Role: ${invite.role.name} · Sign in with Google to accept.`
        }
        buttonLabel="Continue with Google"
        callbackPath={callbackPath}
      />
    );
  }

  if (emailInv && emailInv.email.toLowerCase() !== dbUser.email.toLowerCase()) {
    return (
      <GooglePromptCard
        title="Switch Google Account"
        message={`This invitation was sent to ${emailInv.email}, but you're currently signed in as ${dbUser.email}.`}
        buttonLabel={`Sign in with ${emailInv.email}`}
        callbackPath={callbackPath}
      />
    );
  }

  const settings = parseOrgSettings(invite.organization.settings);
  if (!isEmailAllowedForOrg(dbUser.email, settings.allowedEmailDomains)) {
    return (
      <GooglePromptCard
        title="Allowed Email Domain Required"
        message={`Only ${settings.allowedEmailDomains.join(", ")} Google accounts can join ${invite.organization.name}. You're currently signed in as ${dbUser.email}.`}
        buttonLabel="Switch Google Account"
        callbackPath={callbackPath}
      />
    );
  }

  if (invite.role.name === "Owner" && !isPlatformOwnerEmail(dbUser.email)) {
    return (
      <SpotlightCard className="mx-auto max-w-md p-7 text-center">
        <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-rose-500/15 text-rose-400">
          <ShieldAlert className="h-5 w-5" />
        </span>
        <h1 className="text-lg font-semibold text-ink">
          Owner Role Restricted
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          The Owner role is reserved exclusively for {OWNER_EMAIL}.
        </p>
      </SpotlightCard>
    );
  }

  return (
    <div className="mx-auto max-w-lg">
      <JoinInviteClient
        token={token}
        organizationName={invite.organization.name}
        roleName={invite.role.name}
        scopeType={invite.scopeType}
        needsUsername={!dbUser.username}
        initialName={dbUser.name}
        userEmail={dbUser.email}
      />
    </div>
  );
}
