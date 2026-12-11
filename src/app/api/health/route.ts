import { connection, NextResponse } from "next/server";
import { getEnvStatus } from "@/lib/env";
import { getPrisma } from "@/lib/prisma";

export async function GET() {
  await connection();
  const env = getEnvStatus();
  let databaseConnected = false;
  let databaseError: string | null = null;

  if (env.hasDatabase) {
    try {
      const prisma = getPrisma();
      await prisma.$queryRaw`SELECT 1`;
      databaseConnected = true;
    } catch (err) {
      databaseError =
        err instanceof Error ? err.message : "Database connection failed";
    }
  }

  return NextResponse.json(
    {
      status: env.isFullyConfigured && databaseConnected ? "ready" : "setup_needed",
      env,
      databaseConnected,
      databaseError,
    },
    { status: 200 }
  );
}
