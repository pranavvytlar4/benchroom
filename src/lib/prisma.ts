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

  return {
    connectionString: parsed.toString(),
    max: 10,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    ...(needsSsl
      ? { ssl: { rejectUnauthorized: sslMode === "verify-full" } }
      : {}),
  };
}

function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. Add your PostgreSQL/Supabase connection string to .env."
    );
  }

  const config = buildPoolConfig(connectionString);
  const nextKey = `v3-batch:${config.connectionString}`;

  if (globalForPrisma.pgPool && globalForPrisma.poolKey !== nextKey) {
    void globalForPrisma.pgPool.end().catch(() => {});
    globalForPrisma.pgPool = undefined;
    globalForPrisma.prisma = undefined;
  }

  const pool = globalForPrisma.pgPool ?? new Pool(config);

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.pgPool = pool;
    globalForPrisma.poolKey = nextKey;
  }

  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

export function getPrisma(): PrismaClient {
  const currentUrl = process.env.DATABASE_URL;
  if (
    globalForPrisma.prisma &&
    currentUrl &&
    globalForPrisma.poolKey !== `v3-batch:${buildPoolConfig(currentUrl).connectionString}`
  ) {
    globalForPrisma.prisma = undefined;
  }

  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = createPrismaClient();
  }
  return globalForPrisma.prisma;
}
