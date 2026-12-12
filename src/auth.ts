import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { getEnvStatus } from "@/lib/env";
import { getPrisma } from "@/lib/prisma";
import { normalizeDisplayName } from "@/lib/validators";
import { ensureUserProvisioned } from "@/server/auto-provision";

const fallbackSecret =
  process.env.NODE_ENV === "production"
    ? undefined
    : "student-hub-local-dev-secret-change-in-env";

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  secret: process.env.AUTH_SECRET || fallbackSecret,
  session: { strategy: "jwt" },
  pages: {
    signIn: "/",
  },
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID || "missing-google-client-id",
      clientSecret:
        process.env.AUTH_GOOGLE_SECRET || "missing-google-client-secret",
      authorization: {
        params: {
          prompt: "select_account",
        },
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (!user.email) return false;

      if (!getEnvStatus().hasDatabase) {
        return false;
      }

      const prisma = getPrisma();
      const googleId =
        account?.provider === "google" ? account.providerAccountId : undefined;
      const email = user.email.toLowerCase();
      const rawProfile = profile as
        | {
            picture?: unknown;
            given_name?: unknown;
            family_name?: unknown;
          }
        | undefined;
      const picture =
        (typeof rawProfile?.picture === "string"
          ? rawProfile.picture
          : user.image) ?? null;
      const cleanedName =
        normalizeDisplayName(
          user.name ?? "",
          typeof rawProfile?.given_name === "string"
            ? rawProfile.given_name
            : undefined,
          typeof rawProfile?.family_name === "string"
            ? rawProfile.family_name
            : undefined
        ) || email.split("@")[0];

      const dbUser = await prisma.user.upsert({
        where: { email },
        update: {
          ...(googleId ? { googleId } : {}),
          ...(picture ? { photoUrl: picture } : {}),
        },
        create: {
          email,
          googleId: googleId ?? null,
          name: cleanedName,
          photoUrl: picture,
          onboardingCompleted: false,
        },
        select: { id: true },
      });

      try {
        await ensureUserProvisioned(dbUser.id);
      } catch (err) {
        console.error("Failed to auto-provision user during sign-in:", err);
      }

      return true;
    },

    async jwt({ token, user, trigger }) {
      const email = (user?.email || token.email)?.toLowerCase();
      if (!email || !getEnvStatus().hasDatabase) {
        return token;
      }

      // Hydrate JWT claims on sign-in, explicit update, or if userId is unset
      if (user || trigger === "update" || !token.userId) {
        try {
          const prisma = getPrisma();
          const dbUser = await prisma.user.findUnique({
            where: { email },
            select: {
              id: true,
              name: true,
              username: true,
              photoUrl: true,
              onboardingCompleted: true,
            },
          });

          if (dbUser) {
            token.userId = dbUser.id;
            token.name = dbUser.name;
            token.username = dbUser.username;
            token.picture = dbUser.photoUrl ?? token.picture;
            token.onboardingCompleted = dbUser.onboardingCompleted;
          }
        } catch (err) {
          console.error("Failed to hydrate JWT from database:", err);
        }
      }

      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.userId ?? "";
        session.user.username = token.username ?? null;
        session.user.onboardingCompleted = Boolean(token.onboardingCompleted);
        if (token.name) {
          session.user.name = normalizeDisplayName(token.name) || token.name;
        }
        if (typeof token.picture === "string") session.user.image = token.picture;
      }
      return session;
    },
  },
});

/**
 * Safely resolves the current session without crashing when .env keys
 * have not yet been configured in a fresh environment.
 */
export async function getSafeSession() {
  await connection();
  if (!getEnvStatus().isAuthReady) {
    return null;
  }
  try {
    return await auth();
  } catch (err) {
    unstable_rethrow(err);
    return null;
  }
}
