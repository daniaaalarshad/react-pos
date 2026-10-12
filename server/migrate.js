import { readFile } from "node:fs/promises";
import { createPool } from "./db.js";
const pool = createPool();
try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(752421)");
    await client.query("CREATE SCHEMA IF NOT EXISTS counter_pos");
    await client.query(
      "CREATE TABLE IF NOT EXISTS counter_pos.migrations (name text PRIMARY KEY)",
    );
    const applied = await client.query(
      "SELECT name FROM counter_pos.migrations WHERE name='user-auth-v1'",
    );
    if (!applied.rowCount) {
      await client.query(
        await readFile(new URL("./schema.sql", import.meta.url), "utf8"),
      );
      await client.query(
        await readFile(new URL("./auth-schema.sql", import.meta.url), "utf8"),
      );
      await client.query(
        "INSERT INTO counter_pos.migrations(name) VALUES ('user-auth-v1')",
      );
    }
    const resets = await client.query(
      "SELECT name FROM counter_pos.migrations WHERE name='password-reset-v1'",
    );
    if (!resets.rowCount) {
      await client.query(
        await readFile(
          new URL("./password-reset-schema.sql", import.meta.url),
          "utf8",
        ),
      );
      await client.query(
        "INSERT INTO counter_pos.migrations(name) VALUES ('password-reset-v1')",
      );
    }
    await client.query("COMMIT");
    console.log("D-POS schema is ready.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
} catch (error) {
  console.error("Database setup failed:", error.code || error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
