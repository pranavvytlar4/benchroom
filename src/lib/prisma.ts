import { PrismaPg } from "@prisma/adapter-pg";
import { Pool, type PoolConfig } from "pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pgPool?: Pool;
  poolKey?: string;
};

function buildPoolConfig(rawUrl: string): PoolConfig {
  const parsed = new URL(rawUrl);
  const sslMode = parsed.searchParams.get("sslmode");
  const isSupabase =
    parsed.hostname.includes(".supabase.co") ||
    parsed.hostname.includes(".supabase.com");

  const needsSsl =
    isSupabase || (sslMode !== null && sslMode !== "disable");

  // Strip sslmode unless verify-full so pg-connection-string does not
  // override `ssl` with verify-full against Supavisor's pooler chain.
  if (needsSsl && sslMode && sslMode !== "verify-full") {
    parsed.searchParams.delete("sslmode");
  }

  const isServerless = Boolean(process.env.VERCEL);

  return {
    connectionString: parsed.toString(),
    max: isServerless ? 3 : 10,
    idleTimeoutMillis: isServerless ? 5_000 : 30_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: isServerless,
    ...(needsSsl
      ? { ssl: { rejectUnauthorized: sslMode === "verify-full" } }
      : {}),
  };
}

function createPrismaClient(connectionString: string, poolKey: string): PrismaClient {
  if (globalForPrisma.pgPool && globalForPrisma.poolKey !== poolKey) {
    void globalForPrisma.pgPool.end().catch(() => {});
    globalForPrisma.pgPool = undefined;
    globalForPrisma.prisma = undefined;
  }

  const pool =
    globalForPrisma.pgPool ?? new Pool(buildPoolConfig(connectionString));

  globalForPrisma.pgPool = pool;
  globalForPrisma.poolKey = poolKey;

  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

export function getPrisma(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. Add your PostgreSQL/Supabase connection string to .env."
    );
  }

  const nextKey = `v4-pooled:${connectionString}`;
  if (globalForPrisma.prisma && globalForPrisma.poolKey === nextKey) {
    return globalForPrisma.prisma;
  }

  globalForPrisma.prisma = createPrismaClient(connectionString, nextKey);
  return globalForPrisma.prisma;
}
