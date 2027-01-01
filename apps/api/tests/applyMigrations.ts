import { readFileSync, readdirSync } from "node:fs";
import type Database from "better-sqlite3";

// Use the actual tables, views, foreign keys and history triggers in memory.
export function applyMigrations(sqlite: Database.Database, through?: string) {
  const directory = new URL("../../worker/migrations/", import.meta.url);
  for (const name of readdirSync(directory)
    .filter((n) => n.endsWith(".sql"))
    .sort()) {
    if (through && name > through) break;
    sqlite.exec(readFileSync(new URL(name, directory), "utf8"));
  }
}
