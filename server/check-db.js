import { createPool } from "./db.js";

let pool;
try {
  pool = createPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const info = await client.query("SELECT current_database() AS database");
    console.log("Connected database:", info.rows[0].database);
    console.log(
      "Configured host is Aiven:",
      process.env.PGHOST.endsWith(".aivencloud.com"),
    );
    const tables = await client.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='counter_pos' ORDER BY table_name",
    );
    if (!tables.rows.length)
      console.log(
        "No counter_pos tables found. Database setup has not been run on this database.",
      );
    for (const name of ["categories", "suppliers", "products", "sales"]) {
      if (tables.rows.some((row) => row.table_name === name)) {
        const result = await client.query(
          `SELECT count(*) AS count FROM counter_pos.${name}`,
        );
        console.log(`counter_pos.${name}: ${result.rows[0].count} rows`);
      }
    }
    await client.query("COMMIT");
  } finally {
    client.release();
  }
} catch (error) {
  console.error(
    "Database check failed:",
    error.code || "Check environment values and CA certificate path.",
  );
  process.exitCode = 1;
} finally {
  await pool?.end();
}
