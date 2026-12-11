import "dotenv/config";
import { Pool } from "pg";

async function main() {
  const rawUrl = process.env.DATABASE_URL;
  const parsed = new URL(rawUrl);
  parsed.searchParams.delete("sslmode");

  const pool = new Pool({
    connectionString: parsed.toString(),
    max: 5,
    ssl: { rejectUnauthorized: false },
  });

  const t0 = performance.now();
  await pool.query("SELECT 1");
  console.log("Cold SELECT 1:", Math.round(performance.now() - t0), "ms");

  for (let i = 1; i <= 3; i++) {
    const t = performance.now();
    await pool.query("SELECT 1");
    console.log(`Warm SELECT 1 #${i}:`, Math.round(performance.now() - t), "ms");
  }

  const tDash = performance.now();
  await pool.query(`
    SELECT u.id, u.email, u.name
    FROM users u
    LIMIT 1
  `);
  console.log("Warm users SELECT:", Math.round(performance.now() - tDash), "ms");

  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
