import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * Reset the dedicated E2E database: apply migrations, wipe data, seed the demo catalogue.
 * Refuses to touch anything that is not clearly an e2e database.
 */
export default function globalSetup() {
  const url = process.env.E2E_DATABASE_URL;
  if (!url || !/\/mnalesh_e2e(\?|$)/.test(url)) throw new Error("E2E_DATABASE_URL must point at the mnalesh_e2e database");
  const root = path.resolve(here, "../../..");
  const env = { ...process.env, DATABASE_URL: url, DIRECT_DATABASE_URL: url, NODE_ENV: "test", SEED_DEMO: "1" };
  const run = (cmd: string, cwd: string) => execSync(cmd, { cwd, env, stdio: "inherit" });
  run("npx prisma migrate deploy --schema prisma/schema.prisma", path.join(root, "packages/database"));
  run(
    `npx prisma db execute --schema prisma/schema.prisma --stdin <<'SQL'
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' LOOP
    EXECUTE 'TRUNCATE TABLE "' || r.tablename || '" CASCADE';
  END LOOP;
END $$;
SQL`,
    path.join(root, "packages/database"),
  );
  run("npx tsx src/database/seed.ts", path.join(root, "apps/api"));
}
