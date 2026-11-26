import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { Miniflare } from "miniflare";

export interface LocalD1Harness {
  db: D1Database;
  dispose: () => Promise<void>;
}

const MIGRATIONS_DIR = resolve(process.cwd(), "migrations");

function splitSqlStatements(sql: string): string[] {
  const withoutLineComments = sql
    .split("\n")
    .map((line) => (line.trimStart().startsWith("--") ? "" : line))
    .join("\n");

  return withoutLineComments
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}

export async function createLocalD1Harness(): Promise<LocalD1Harness> {
  const mf = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok'); } }",
    d1Databases: ["DB"],
  });

  const db = (await mf.getD1Database("DB")) as unknown as D1Database;

  const migrationFiles = readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort();

  for (const fileName of migrationFiles) {
    const sql = readFileSync(resolve(MIGRATIONS_DIR, fileName), "utf8");
    const statements = splitSqlStatements(sql);
    if (statements.length > 0) {
      await db.batch(statements.map((stmt) => db.prepare(stmt)));
    }
  }

  return {
    db,
    dispose: async () => {
      await mf.dispose();
    },
  };
}
