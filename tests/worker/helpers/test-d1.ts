import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { Miniflare } from "miniflare";
import { unstable_splitSqlQuery as splitSqlQuery } from "wrangler";

export interface LocalD1Harness {
  db: D1Database;
  /** Applies the migrations that `stopAfter` held back. */
  applyRemainingMigrations: () => Promise<void>;
  dispose: () => Promise<void>;
}

export interface LocalD1HarnessOptions {
  /** File name of the last migration to apply, so that a test can add data before the next one. */
  stopAfter?: string;
}

const MIGRATIONS_DIR = resolve(process.cwd(), "migrations");

/** Wrangler's own splitter keeps a trigger body in one piece, as `d1 migrations apply` does. */
async function applyMigration(db: D1Database, fileName: string): Promise<void> {
  const sql = readFileSync(resolve(MIGRATIONS_DIR, fileName), "utf8");
  await db.batch(splitSqlQuery(sql).map((statement) => db.prepare(statement)));
}

export async function createLocalD1Harness(
  options: LocalD1HarnessOptions = {},
): Promise<LocalD1Harness> {
  const pendingMigrations = readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  const { stopAfter = pendingMigrations.at(-1) } = options;
  if (stopAfter === undefined || !pendingMigrations.includes(stopAfter)) {
    throw new Error(`Migration "${stopAfter}" was not found in ${MIGRATIONS_DIR}.`);
  }

  const mf = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok'); } }",
    d1Databases: ["DB"],
  });

  const db = (await mf.getD1Database("DB")) as unknown as D1Database;

  const applyThrough = async (lastFileName: string | undefined) => {
    const count = lastFileName === undefined ? 0 : pendingMigrations.indexOf(lastFileName) + 1;
    for (const fileName of pendingMigrations.splice(0, count)) {
      await applyMigration(db, fileName);
    }
  };

  await applyThrough(stopAfter);

  return {
    db,
    applyRemainingMigrations: () => applyThrough(pendingMigrations.at(-1)),
    dispose: async () => {
      await mf.dispose();
    },
  };
}
