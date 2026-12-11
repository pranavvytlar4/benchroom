"use server";

import { signIn, signOut } from "@/auth";

export async function signInWithGoogleAction(redirectTo = "/") {
  await signIn("google", { redirectTo });
}

export async function signOutAction() {
  await signOut({ redirectTo: "/" });
}
