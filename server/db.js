import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import pg from "pg";
const serverRoot = fileURLToPath(new URL(".", import.meta.url));
config({ path: resolve(serverRoot, ".env"), quiet: true });

export function createPool() {
  for (const key of [
    "PGHOST",
    "PGPORT",
    "PGDATABASE",
    "PGUSER",
    "PGPASSWORD",
    "PGSSLROOTCERT",
  ]) {
    if (!process.env[key])
      throw new Error(`Missing ${key}. Configure .env using .env.example.`);
  }
  return new pg.Pool({
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT),
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    ssl: {
      rejectUnauthorized: true,
      ca: readFileSync(resolve(serverRoot, process.env.PGSSLROOTCERT), "utf8"),
    },
    max: 5,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000,
    statement_timeout: 15000,
  });
}
