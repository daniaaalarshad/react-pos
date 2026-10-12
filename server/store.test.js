import test from "node:test";
import assert from "node:assert/strict";
import { recordSale } from "./store.js";
const request = {
  id: "ee30f866-5a51-47e9-83ce-b02812489a77",
  payment: "Cash",
  items: [{ id: 1, quantity: 2 }],
};
// Transaction-aware double; actual PostgreSQL locking needs a live integration check.
function database({ stock = 5, existing = null, failInsert = false } = {}) {
  let pendingStock = stock,
    pendingSale = existing;
  const state = { stock, sale: existing, released: false };
  const client = {
    release() {
      state.released = true;
    },
    async query(sql, args) {
      if (sql === "BEGIN") {
        pendingStock = state.stock;
        pendingSale = state.sale;
        return {};
      }
      if (sql === "COMMIT") {
        state.stock = pendingStock;
        state.sale = pendingSale;
        return {};
      }
      if (sql === "ROLLBACK") {
        pendingStock = state.stock;
        pendingSale = state.sale;
        return {};
      }
      if (sql.includes("pg_advisory")) return { rows: [] };
      if (sql.startsWith("SELECT * FROM counter_pos.sales"))
        return { rows: state.sale ? [state.sale] : [] };
      if (sql.startsWith("SELECT * FROM counter_pos.products"))
        return {
          rows: [
            {
              id: 1,
              name: "Milk",
              price_cents: 399,
              stock: pendingStock,
              supplier: null,
              currency: "PKR",
            },
          ],
        };
      if (sql.startsWith("UPDATE counter_pos.products")) {
        pendingStock -= args[0];
        return { rowCount: 1 };
      }
      if (sql.startsWith("INSERT INTO counter_pos.sales")) {
        if (failInsert) throw new Error("Insert failed");
        pendingSale = {
          currency: "PKR",
          id: args[0],
          items: JSON.parse(args[1]),
          subtotal_cents: args[2],
          tax_cents: args[3],
          total_cents: args[4],
          payment: args[5],
          request: JSON.parse(args[6]),
        };
        return { rows: [pendingSale] };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  return { state, connect: async () => client };
}
test("sale uses server prices and deducts stock once across retries", async () => {
  const db = database();
  const first = await recordSale(db, { ...request, total: 0 });
  assert.equal(first.currency, "PKR");
  assert.equal(first.items[0].currency, "PKR");
  assert.equal(first.subtotal, 7.98);
  assert.equal(first.tax, 0);
  assert.equal(first.total, 7.98);
  assert.equal(db.state.stock, 3);
  assert.deepEqual(await recordSale(db, request), first);
  assert.equal(db.state.stock, 3);
  await assert.rejects(
    recordSale(db, { ...request, payment: "Card" }),
    (error) => error.status === 409,
  );
  assert.equal(db.state.stock, 3);
  assert.equal(db.state.released, true);
});
test("insufficient stock does not save a sale or change inventory", async () => {
  const db = database({ stock: 1 });
  await assert.rejects(
    recordSale(db, request),
    (error) => error.status === 409,
  );
  assert.equal(db.state.stock, 1);
  assert.equal(db.state.sale, null);
  assert.equal(db.state.released, true);
});
test("failure saving the sale rolls back inventory deduction", async () => {
  const db = database({ failInsert: true });
  await assert.rejects(recordSale(db, request), /Insert failed/);
  assert.equal(db.state.stock, 5);
  assert.equal(db.state.sale, null);
  assert.equal(db.state.released, true);
});
