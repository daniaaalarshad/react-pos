import { createPool } from "./db.js";
import {
  initialProducts,
  initialSuppliers,
  initialCategories,
} from "./seed-data.js";
const userId = process.argv[2];
if (!/^[0-9a-f-]{36}$/i.test(userId || ""))
  throw new Error("Provide a registered user ID: pnpm db:seed <user-id>");
const pool = createPool();
try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const user = await client.query(
      "SELECT id FROM counter_pos.users WHERE id=$1 AND email IS NOT NULL",
      [userId],
    );
    if (!user.rowCount) throw new Error("Registered user not found.");
    await client.query(
      "LOCK TABLE counter_pos.categories,counter_pos.suppliers,counter_pos.products,counter_pos.sales IN EXCLUSIVE MODE",
    );
    const existing = await client.query(
      "SELECT EXISTS(SELECT 1 FROM counter_pos.products WHERE user_id=$1 UNION ALL SELECT 1 FROM counter_pos.categories WHERE user_id=$1 UNION ALL SELECT 1 FROM counter_pos.suppliers WHERE user_id=$1 UNION ALL SELECT 1 FROM counter_pos.sales WHERE user_id=$1) AS populated",
      [userId],
    );
    if (existing.rows[0].populated)
      throw new Error("Seed skipped: the POS database already contains data.");
    for (const name of initialCategories)
      await client.query(
        "INSERT INTO counter_pos.categories (name,user_id) VALUES ($1,$2)",
        [name, userId],
      );
    for (const s of initialSuppliers)
      await client.query(
        "INSERT INTO counter_pos.suppliers (name,contact,phone,user_id) VALUES ($1,$2,$3,$4)",
        [s.name, s.contact, s.phone, userId],
      );
    for (const p of initialProducts)
      await client.query(
        "INSERT INTO counter_pos.products (name,sku,category,supplier,price_cents,stock,unit,emoji,color,user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [
          p.name,
          p.sku,
          p.category,
          p.supplier,
          Math.round(p.price * 100),
          p.stock,
          p.unit,
          p.emoji,
          p.color,
          userId,
        ],
      );
    await client.query("COMMIT");
    console.log("Sample grocery data added.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
} catch (error) {
  console.error("Seed failed:", error.code || error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
