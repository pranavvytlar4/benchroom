import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSafeSession } from "@/auth";
import { ensureUserProvisioned } from "@/server/auto-provision";

async function AccessPendingRedirect() {
  const session = await getSafeSession();
  if (!session?.user?.id || !session.user.email) {
    return redirect("/");
  }

  const result = await ensureUserProvisioned(session.user.id);
  return redirect(result.provisioned ? "/dashboard" : "/");
}

export default function AccessPendingPage() {
  return (
    <Suspense fallback={null}>
      <AccessPendingRedirect />
    </Suspense>
  );
}
