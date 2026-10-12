import { ApiError, saleInput } from "./validation.js";
export const productRow = (row) => ({
  ...row,
  price: row.price_cents / 100,
  supplier: row.supplier || "",
});
export const saleRow = (row) => ({
  id: row.id,
  date: row.date,
  items: row.items,
  currency: row.currency,
  subtotal: Number(row.subtotal_cents) / 100,
  tax: Number(row.tax_cents) / 100,
  total: Number(row.total_cents) / 100,
  payment: row.payment,
});
export async function readState(pool, userId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const products = await client.query(
      "SELECT * FROM counter_pos.products WHERE user_id=$1 ORDER BY id",
      [userId],
    );
    const categories = await client.query(
      "SELECT name FROM counter_pos.categories WHERE user_id=$1 ORDER BY name",
      [userId],
    );
    const suppliers = await client.query(
      "SELECT * FROM counter_pos.suppliers WHERE user_id=$1 ORDER BY id",
      [userId],
    );
    const sales = await client.query(
      "SELECT * FROM counter_pos.sales WHERE user_id=$1 ORDER BY date",
      [userId],
    );
    await client.query("COMMIT");
    return {
      products: products.rows.map(productRow),
      categories: categories.rows.map((row) => row.name),
      suppliers: suppliers.rows,
      sales: sales.rows.map(saleRow),
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
export async function recordSale(pool, body, userId) {
  const request = saleInput(body),
    client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serialize retries with the same reference, including requests from other API processes.
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1 || $2,0))",
      [request.id, userId],
    );
    const previous = await client.query(
      "SELECT * FROM counter_pos.sales WHERE id=$1 AND user_id=$2",
      [request.id, userId],
    );
    if (previous.rows.length) {
      const saved = previous.rows[0];
      if (JSON.stringify(saleInput(saved.request)) !== JSON.stringify(request))
        throw new ApiError(
          409,
          "This sale reference was already used for different items or payment.",
        );
      await client.query("COMMIT");
      return saleRow(saved);
    }
    // Lock products in a consistent order; prices and stock always come from PostgreSQL.
    const result = await client.query(
      "SELECT * FROM counter_pos.products WHERE id=ANY($1::int[]) AND user_id=$2 ORDER BY id FOR UPDATE",
      [request.items.map((item) => item.id), userId],
    );
    let subtotal = 0;
    const items = request.items.map((line) => {
      const product = result.rows.find((row) => row.id === line.id);
      if (!product)
        throw new ApiError(
          409,
          "A product is no longer available. Refresh the register.",
        );
      if (product.stock < line.quantity)
        throw new ApiError(409, `Not enough stock for ${product.name}.`);
      subtotal += product.price_cents * line.quantity;
      if (!Number.isSafeInteger(subtotal) || subtotal > 1000000000000)
        throw new ApiError(400, "Sale total is too large.");
      return { ...productRow(product), quantity: line.quantity };
    });
    // Retain the column for historical sales; new sales have no added tax.
    const tax = 0;
    for (const item of items)
      await client.query(
        "UPDATE counter_pos.products SET stock=stock-$1 WHERE id=$2 AND user_id=$3",
        [item.quantity, item.id, userId],
      );
    const saved = await client.query(
      "INSERT INTO counter_pos.sales (id,items,subtotal_cents,tax_cents,total_cents,payment,request,user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
      [
        request.id,
        JSON.stringify(items),
        subtotal,
        tax,
        subtotal + tax,
        request.payment,
        JSON.stringify(request),
        userId,
      ],
    );
    await client.query("COMMIT");
    return saleRow(saved.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
