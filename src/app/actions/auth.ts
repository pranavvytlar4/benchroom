"use server";

import { AuthError } from "next-auth";
import { unstable_rethrow } from "next/navigation";
import { signIn, signOut } from "@/auth";
import { normalizeEmailInput, sanitizeRedirectPath } from "@/lib/validators";

export async function signInWithGoogleAction(redirectTo = "/") {
  await signIn("google", { redirectTo });
}

export async function signInWithPasswordAction(params: {
  email: string;
  password: string;
  redirectTo?: string;
}): Promise<{ error?: string }> {
  const email = normalizeEmailInput(params.email ?? "");
  const password = params.password ?? "";
  const redirectTo = sanitizeRedirectPath(params.redirectTo, "/dashboard");

  if (!email || !password) {
    return { error: "Enter both email and password." };
  }

  try {
    await signIn("credentials", {
      email,
      password,
      redirectTo,
    });
    return {};
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof AuthError) {
      return {
        error:
          "Invalid email or password, or no password has been set yet for this email.",
      };
    }
    return { error: "Unable to sign in right now. Please try again." };
  }
}

export async function signOutAction() {
  await signOut({ redirectTo: "/" });
}
