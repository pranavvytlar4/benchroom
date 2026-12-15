import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { signInWithGoogleAction } from "@/app/actions/auth";
import { getSafeSession } from "@/auth";
import { AuthLoginPanel } from "@/components/auth-login-panel";
import { JoinInviteClient } from "@/components/join-invite-client";
import { OrgBanner } from "@/components/ui/org-banner";
import { OrgLogo } from "@/components/ui/org-logo";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { getEnvStatus } from "@/lib/env";
import { resolveOrgBrandingDisplayUrl } from "@/lib/org-branding";
import { getPrisma } from "@/lib/prisma";
import { isPlatformOwnerEmail, OWNER_EMAIL } from "@/lib/rbac";
import { isEmailAllowedForOrg } from "@/lib/validators";
import { parseOrgSettings } from "@/server/active-context";

function GooglePromptCard({
  title,
  message,
  buttonLabel,
  callbackPath,
  organizationName,
  logoUrl,
  bannerUrl,
}: {
  title: string;
  message: string;
  buttonLabel: string;
  callbackPath: string;
  organizationName: string;
  logoUrl?: string | null;
  bannerUrl?: string | null;
}) {
  return (
    <SpotlightCard beam className="mx-auto max-w-md overflow-hidden text-center">
      {bannerUrl && (
        <OrgBanner
          bannerUrl={bannerUrl}
          organizationName={organizationName}
          className="h-36 sm:h-44"
        />
      )}
      <div className="space-y-5 p-7">
        <div className="space-y-2">
          {logoUrl && (
            <div className="flex justify-center">
              <OrgLogo
                name={organizationName}
                logoUrl={logoUrl}
                size="md"
                className={
                  bannerUrl
                    ? "relative z-10 -mt-12 border-4 border-bg-elev shadow-md sm:-mt-14"
                    : ""
                }
              />
            </div>
          )}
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
      </div>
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
      organization: {
        select: {
          id: true,
          name: true,
          logoUrl: true,
          bannerUrl: true,
          settings: true,
        },
      },
      role: { select: { name: true } },
    },
  });
  const emailInv = link
    ? null
    : await prisma.emailInvite.findUnique({
        where: { token },
        include: {
          organization: {
            select: {
              id: true,
              name: true,
              logoUrl: true,
              bannerUrl: true,
              settings: true,
            },
          },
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

  const orgLogoUrl = resolveOrgBrandingDisplayUrl(
    invite.organization.id,
    invite.organization.logoUrl,
    "logo"
  );
  const orgBannerUrl = resolveOrgBrandingDisplayUrl(
    invite.organization.id,
    invite.organization.bannerUrl,
    "banner"
  );

  const env = getEnvStatus();
  const session = await getSafeSession();
  const dbUser = session?.user?.id
    ? await prisma.user.findUnique({
        where: { id: session.user.id },
        select: {
          email: true,
          name: true,
          username: true,
          passwordHash: true,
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
    : (!isAcceptedEmailUnauthenticated &&
        emailInv!.status !== "PENDING" &&
        emailInv!.status !== "FAILED") ||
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

  const unauthSettings = parseOrgSettings(invite.organization.settings);
  if (!session?.user?.id || !session.user.email || !dbUser) {
    if (isAcceptedEmailUnauthenticated) {
      return (
        <div className="mx-auto w-full max-w-4xl space-y-5 text-center">
          <div className="mx-auto max-w-md rounded-2xl border border-line bg-bg-elev/80 p-5">
            <h1 className="text-lg font-semibold text-ink">
              Invitation Already Accepted
            </h1>
            <p className="mt-1 text-xs text-ink-muted">
              Sign in with Google or your email &amp; password to open{" "}
              {invite.organization.name}.
            </p>
          </div>
          <AuthLoginPanel
            googleReady={env.isGoogleAuthReady}
            passwordReady={env.isPasswordAuthReady}
            googleRedirectTo="/dashboard"
            passwordRedirectTo="/dashboard"
          />
        </div>
      );
    }

    const staleSession = Boolean(session?.user?.id && !dbUser);
    return (
      <div className="mx-auto max-w-lg">
        <JoinInviteClient
          token={token}
          callbackPath={callbackPath}
          organizationName={invite.organization.name}
          organizationLogoUrl={orgLogoUrl}
          organizationBannerUrl={orgBannerUrl}
          roleName={invite.role.name}
          scopeType={invite.scopeType}
          authenticated={false}
          needsUsername={true}
          hasPassword={false}
          initialName=""
          userEmail={emailInv?.email ?? ""}
          invitedEmailHint={emailInv?.email ?? null}
          staleSession={staleSession}
          googleReady={env.isGoogleAuthReady}
          allowedEmailDomains={unauthSettings.allowedEmailDomains}
        />
      </div>
    );
  }

  if (emailInv && emailInv.email.toLowerCase() !== dbUser.email.toLowerCase()) {
    return (
      <GooglePromptCard
        title="Switch Google Account"
        message={`This invitation was sent to ${emailInv.email}, but you're currently signed in as ${dbUser.email}.`}
        buttonLabel={`Sign in with ${emailInv.email}`}
        callbackPath={callbackPath}
        organizationName={invite.organization.name}
        logoUrl={orgLogoUrl}
        bannerUrl={orgBannerUrl}
      />
    );
  }

  const settings = unauthSettings;
  if (
    !isPlatformOwnerEmail(dbUser.email) &&
    !isEmailAllowedForOrg(dbUser.email, settings.allowedEmailDomains)
  ) {
    return (
      <GooglePromptCard
        title="Allowed Email Domain Required"
        message={`Only ${settings.allowedEmailDomains.join(", ")} Google accounts can join ${invite.organization.name}. You're currently signed in as ${dbUser.email}.`}
        buttonLabel="Switch Google Account"
        callbackPath={callbackPath}
        organizationName={invite.organization.name}
        logoUrl={orgLogoUrl}
        bannerUrl={orgBannerUrl}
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
        callbackPath={callbackPath}
        organizationName={invite.organization.name}
        organizationLogoUrl={orgLogoUrl}
        organizationBannerUrl={orgBannerUrl}
        roleName={invite.role.name}
        scopeType={invite.scopeType}
        authenticated={true}
        needsUsername={!dbUser.username}
        hasPassword={Boolean(dbUser.passwordHash)}
        initialName={dbUser.name}
        userEmail={dbUser.email}
        googleReady={env.isGoogleAuthReady}
      />
    </div>
  );
}
