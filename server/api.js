import express from "express";
import { installAuth, passwordMatches } from "./auth.js";
import { fileURLToPath } from "node:url";
import { createPool } from "./db.js";
import { ApiError, integer, productInput, text } from "./validation.js";
import { readState, recordSale } from "./store.js";
import { entryInput, ledgerTotals } from "./customer-ledger.js";

const app = express();
app.disable("x-powered-by");
// Allow local development and the deployed Render app.
app.use((req, res, next) => {
  const host = req.headers.host?.split(":")[0];
  if (
    ![
      "localhost",
      "127.0.0.1",
      "192.168.1.233",
      "react-pos-l5f7.onrender.com",
    ].includes(host)
  )
    return res.status(403).json({ error: "Host not allowed." });
  const origin = req.headers.origin;
  if (origin) {
    try {
      if (
        !["localhost", "127.0.0.1"].includes(new URL(origin).hostname) &&
        origin !== "https://react-pos-l5f7.onrender.com"
      )
        throw new Error();
    } catch {
      return res.status(403).json({ error: "Origin not allowed." });
    }
  }
  res.set("Cache-Control", "no-store");
  next();
});
app.use((req, res, next) => {
  if (
    !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
    (req.get("Content-Type")?.split(";")[0].trim().toLowerCase() !==
      "application/json" ||
      req.headers["sec-fetch-site"] === "cross-site")
  )
    return res
      .status(403)
      .json({ error: "JSON requests from this app are required." });
  next();
});
app.use(express.json({ limit: "256kb" }));
let pool;
function database() {
  if (!pool) {
    try {
      pool = createPool();
      pool.on("error", (error) =>
        console.error(
          "Idle database connection failed:",
          error.code || "connection error",
        ),
      );
    } catch {
      throw new ApiError(
        503,
        "Database is not configured. Follow the Aiven setup instructions in README.md.",
      );
    }
  }
  return pool;
}
installAuth(app, database);
app.get("/api/state", async (req, res) =>
  res.json(await readState(database(), req.user.id)),
);
app.get("/api/customers", async (req, res) => {
  const result = await database().query(
    "SELECT id,name,phone,address FROM counter_pos.customers WHERE user_id=$1 ORDER BY lower(name),id",
    [req.user.id],
  );
  res.json(result.rows);
});
app.get("/api/customers/:id", async (req, res) => {
  const id = integer(Number(req.params.id), "customer ID", 1, 2147483647);
  const customer = await database().query(
    "SELECT id,name,phone,address FROM counter_pos.customers WHERE id=$1 AND user_id=$2",
    [id, req.user.id],
  );
  if (!customer.rowCount) throw new ApiError(404, "Customer not found.");
  const entries = await database().query(
    "SELECT id,type,amount_paisa,description,date FROM counter_pos.customer_entries WHERE customer_id=$1 AND user_id=$2 ORDER BY date DESC,id",
    [id, req.user.id],
  );
  res.json({
    customer: customer.rows[0],
    entries: entries.rows.map((entry) => ({
      ...entry,
      amount: entry.amount_paisa / 100,
    })),
    totals: ledgerTotals(entries.rows),
  });
});
app.post("/api/customers/:id/entries", async (req, res) => {
  const customerId = integer(
    Number(req.params.id),
    "customer ID",
    1,
    2147483647,
  );
  const entry = entryInput(req.body || {});
  const customer = await database().query(
    "SELECT id FROM counter_pos.customers WHERE id=$1 AND user_id=$2",
    [customerId, req.user.id],
  );
  if (!customer.rowCount) throw new ApiError(404, "Customer not found.");
  const result = await database().query(
    "INSERT INTO counter_pos.customer_entries (id,customer_id,type,amount_paisa,description,user_id,date) VALUES ($1,$2,$3,$4,$5,$6,COALESCE($7::timestamptz,now())) ON CONFLICT (user_id,id) DO NOTHING RETURNING id",
    [
      entry.id,
      customerId,
      entry.type,
      entry.amount_paisa,
      entry.description,
      req.user.id,
      entry.date,
    ],
  );
  if (!result.rowCount) {
    const previous = (
      await database().query(
        "SELECT customer_id,type,amount_paisa,description,date FROM counter_pos.customer_entries WHERE id=$1 AND user_id=$2",
        [entry.id, req.user.id],
      )
    ).rows[0];
    if (!previous)
      throw new ApiError(
        503,
        "The database did not confirm the entry. Retry with the same details.",
      );
    if (
      previous.customer_id !== customerId ||
      previous.type !== entry.type ||
      previous.amount_paisa !== entry.amount_paisa ||
      previous.description !== entry.description ||
      (entry.date && new Date(previous.date).toISOString() !== entry.date)
    )
      throw new ApiError(
        409,
        "This entry reference was already used. Reopen the form and try again.",
      );
  }
  res.status(result.rowCount ? 201 : 200).json({ ok: true });
});
app.put("/api/customers/:id/entries/:entryId", async (req, res) => {
  const customerId = integer(
    Number(req.params.id),
    "customer ID",
    1,
    2147483647,
  );
  const entry = entryInput({ ...req.body, id: req.params.entryId });
  if (!entry.date) throw new ApiError(400, "Enter a valid date and time.");
  const result = await database().query(
    "UPDATE counter_pos.customer_entries SET amount_paisa=$1,description=$2,date=$3 WHERE id=$4 AND customer_id=$5 AND user_id=$6 AND type=$7 RETURNING id",
    [
      entry.amount_paisa,
      entry.description,
      entry.date,
      entry.id,
      customerId,
      req.user.id,
      entry.type,
    ],
  );
  if (!result.rowCount) throw new ApiError(404, "Sale or payment not found.");
  res.json({ ok: true });
});
app.delete("/api/customers/:id/entries/:entryId", async (req, res) => {
  const customerId = integer(
    Number(req.params.id),
    "customer ID",
    1,
    2147483647,
  );
  const password = req.body?.password;
  if (typeof password !== "string" || password.length < 12 || password.length > 128)
    throw new ApiError(400, "Enter your account password.");
  const user = await database().query(
    "SELECT password_hash FROM counter_pos.users WHERE id=$1",
    [req.user.id],
  );
  if (
    !user.rowCount ||
    !user.rows[0].password_hash ||
    !(await passwordMatches(password, user.rows[0].password_hash))
  )
    throw new ApiError(403, "Account password is incorrect.");
  const result = await database().query(
    "DELETE FROM counter_pos.customer_entries WHERE id=$1 AND customer_id=$2 AND user_id=$3 RETURNING id",
    [req.params.entryId, customerId, req.user.id],
  );
  if (!result.rowCount) throw new ApiError(404, "Sale or payment not found.");
  res.json({ ok: true });
});
app.post("/api/customers", async (req, res) => {
  const data = [
    text(req.body?.name, "customer name"),
    text(req.body?.phone, "phone", 50, true),
    text(req.body?.address, "address", 300, true),
  ];
  const result = await database().query(
    "INSERT INTO counter_pos.customers (name,phone,address,user_id) VALUES ($1,$2,$3,$4) RETURNING id,name,phone,address",
    [...data, req.user.id],
  );
  res.status(201).json(result.rows[0]);
});
app.post("/api/categories", async (req, res) => {
  await database().query(
    "INSERT INTO counter_pos.categories (name,user_id) VALUES ($1,$2)",
    [text(req.body?.name, "category"), req.user.id],
  );
  res.status(201).json({ ok: true });
});
async function saveSupplier(req, res) {
  const data = [
    text(req.body?.name, "supplier"),
    text(req.body?.contact, "email", 254, true),
    text(req.body?.phone, "phone", 50, true),
  ];
  if (req.params.id) {
    const result = await database().query(
      "UPDATE counter_pos.suppliers SET name=$1,contact=$2,phone=$3 WHERE id=$4 AND user_id=$5",
      [
        ...data,
        integer(Number(req.params.id), "supplier ID", 1, 2147483647),
        req.user.id,
      ],
    );
    if (!result.rowCount) throw new ApiError(404, "Supplier not found.");
  } else
    await database().query(
      "INSERT INTO counter_pos.suppliers (name,contact,phone,user_id) VALUES ($1,$2,$3,$4)",
      [...data, req.user.id],
    );
  res.json({ ok: true });
}
async function saveProduct(req, res) {
  const data = productInput(req.body || {});
  if (req.params.id) {
    // Inventory edits use optimistic concurrency to avoid undoing a concurrent sale.
    const previousStock = integer(req.body.previousStock, "previous stock");
    const result = await database().query(
      "UPDATE counter_pos.products SET name=$1,sku=$2,category=$3,supplier=$4,price_cents=$5,stock=$6,unit=$7,emoji=$8,color=$9 WHERE id=$10 AND stock=$11 AND user_id=$12",
      [
        ...data,
        integer(Number(req.params.id), "product ID", 1, 2147483647),
        previousStock,
        req.user.id,
      ],
    );
    if (!result.rowCount)
      throw new ApiError(
        409,
        "Product stock changed. Close this form, refresh, and try again.",
      );
  } else
    await database().query(
      "INSERT INTO counter_pos.products (name,sku,category,supplier,price_cents,stock,unit,emoji,color,user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      [...data, req.user.id],
    );
  res.json({ ok: true });
}
app.post("/api/suppliers", saveSupplier);
app.put("/api/suppliers/:id", saveSupplier);
app.post("/api/products", saveProduct);
app.put("/api/products/:id", saveProduct);
app.delete("/api/products/:id", async (req, res) => {
  const id = integer(Number(req.params.id), "product ID", 1, 2147483647);
  const result = await database().query(
    "DELETE FROM counter_pos.products WHERE id=$1 AND user_id=$2",
    [id, req.user.id],
  );
  if (!result.rowCount) throw new ApiError(404, "Product not found.");
  res.json({ ok: true });
});
app.delete("/api/categories", async (req, res) => {
  const name = text(req.body?.name, "category");
  try {
    const result = await database().query(
      "DELETE FROM counter_pos.categories WHERE name=$1 AND user_id=$2",
      [name, req.user.id],
    );
    if (!result.rowCount) throw new ApiError(404, "Category not found.");
    res.json({ ok: true });
  } catch (error) {
    // The foreign key also protects against products added concurrently.
    if (error.code === "23503")
      throw new ApiError(
        409,
        "Move or delete the products in this category before deleting it.",
      );
    throw error;
  }
});
app.post("/api/sales", async (req, res) =>
  res
    .status(201)
    .json(await recordSale(database(), req.body || {}, req.user.id)),
);
app.use("/api", (_req, res) =>
  res.status(404).json({ error: "API endpoint not found." }),
);
app.use(
  express.static(fileURLToPath(new URL("../frontend/dist", import.meta.url))),
);
app.get("/{*path}", (_req, res) =>
  res.sendFile(
    fileURLToPath(new URL("../frontend/dist/index.html", import.meta.url)),
  ),
);
app.use((error, req, res, _next) => {
  if (error instanceof ApiError)
    return res.status(error.status).json({ error: error.message });
  if (error.type === "entity.parse.failed")
    return res.status(400).json({ error: "Invalid JSON." });
  if (error.type === "entity.too.large")
    return res.status(413).json({ error: "Request too large." });
  if (error.code === "23505")
    return res.status(409).json({ error: "That name or SKU already exists." });
  if (["23503", "23514", "22001", "22003"].includes(error.code))
    return res
      .status(400)
      .json({
        error:
          "Invalid data or missing category/supplier. Refresh and try again.",
      });
  console.error("Database request failed:", error.code || "unexpected error");
  res
    .status(503)
    .json({
      error:
        req.method === "GET"
          ? "Database unavailable. Please try again."
          : "The database could not confirm the save. Please retry with the same details.",
    });
});
const server = app.listen(Number(process.env.PORT || 3001), "0.0.0.0", () =>
  console.log(`POS API listening on http://127.0.0.1:${server.address().port}`),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () =>
    server.close(async () => {
      await pool?.end();
      process.exit(0);
    }),
  );
