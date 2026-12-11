import { NextResponse } from "next/server";
import { getSafeSession } from "@/auth";
import { getEnvStatus } from "@/lib/env";
import { getDashboardContext } from "@/server/dashboard";

export async function GET() {
  if (!getEnvStatus().hasDatabase) {
    return NextResponse.json(
      { error: "Database is not configured." },
      { status: 503 }
    );
  }

  const session = await getSafeSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await getDashboardContext(session.user.id);
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  return NextResponse.json({ user });
}
