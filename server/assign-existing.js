// Operator-only utility. Never expose legacy data assignment through registration.
import { createPool } from "./db.js";
const email = process.argv[2]?.trim().toLowerCase();
if (!email)
  throw new Error(
    "Usage: node assign-existing.js registered-admin@example.com",
  );
const pool = createPool(),
  legacy = "00000000-0000-4000-8000-000000000000";
const tables = [
  "categories",
  "suppliers",
  "products",
  "customers",
  "customer_entries",
  "sales",
];
try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `LOCK TABLE ${tables.map((table) => `counter_pos.${table}`).join(",")} IN EXCLUSIVE MODE`,
    );
    const result = await client.query(
      "SELECT id FROM counter_pos.users WHERE email=$1",
      [email],
    );
    if (!result.rowCount) throw new Error("Register this admin account first.");
    const id = result.rows[0].id;
    for (const table of tables) {
      const rows = await client.query(
        `SELECT 1 FROM counter_pos.${table} WHERE user_id=$1 LIMIT 1`,
        [id],
      );
      if (rows.rowCount)
        throw new Error(
          "The destination account must be empty. No records were moved.",
        );
    }
    // Defer composite foreign keys while both sides change owner together.
    await client.query(
      "ALTER TABLE counter_pos.products ALTER CONSTRAINT products_user_id_category_fkey DEFERRABLE INITIALLY DEFERRED",
    );
    await client.query(
      "ALTER TABLE counter_pos.products ALTER CONSTRAINT products_user_id_supplier_fkey DEFERRABLE INITIALLY DEFERRED",
    );
    await client.query(
      "ALTER TABLE counter_pos.customer_entries ALTER CONSTRAINT customer_entries_user_id_customer_id_fkey DEFERRABLE INITIALLY DEFERRED",
    );
    for (const table of tables)
      await client.query(
        `UPDATE counter_pos.${table} SET user_id=$1 WHERE user_id=$2`,
        [id, legacy],
      );
    await client.query("SET CONSTRAINTS ALL IMMEDIATE");
    await client.query(
      "ALTER TABLE counter_pos.products ALTER CONSTRAINT products_user_id_category_fkey NOT DEFERRABLE",
    );
    await client.query(
      "ALTER TABLE counter_pos.products ALTER CONSTRAINT products_user_id_supplier_fkey NOT DEFERRABLE",
    );
    await client.query(
      "ALTER TABLE counter_pos.customer_entries ALTER CONSTRAINT customer_entries_user_id_customer_id_fkey NOT DEFERRABLE",
    );
    await client.query("COMMIT");
    console.log("Existing records assigned to the registered admin.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
} catch (error) {
  console.error("Assignment failed:", error.code || error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
