import test from "node:test";
import assert from "node:assert/strict";
import { entryInput, ledgerTotals } from "./customer-ledger.js";
const entry = {
  id: "abc12345-1234-4123-8123-123456789abc",
  type: "sale",
  amount: 10.25,
  description: "Goods",
};
test("customer ledger adds sales and subtracts payments in whole paisa", () => {
  assert.deepEqual(
    ledgerTotals([
      { type: "sale", amount_paisa: 1025 },
      { type: "sale", amount_paisa: 200 },
      { type: "payment", amount_paisa: 500 },
    ]),
    { sales: 12.25, payments: 5, balance: 7.25 },
  );
  assert.deepEqual(ledgerTotals([]), { sales: 0, payments: 0, balance: 0 });
  assert.equal(
    ledgerTotals([{ type: "payment", amount_paisa: 500 }]).balance,
    -5,
  );
});
test("customer entries validate money and require a sale description", () => {
  assert.equal(entryInput(entry).amount_paisa, 1025);
  for (const amount of [0, -1, 1.001, Infinity, NaN, 1000000, "10"])
    assert.throws(() => entryInput({ ...entry, amount }));
  assert.throws(() => entryInput({ ...entry, description: " " }));
  assert.throws(() => entryInput({ ...entry, type: "refund" }));
  assert.throws(() => entryInput({ ...entry, id: "bad" }));
  assert.equal(
    entryInput({ ...entry, type: "payment", description: "" }).description,
    "",
  );
});
test("sale descriptions accept long text with multiple lines", () => {
  const description = Array.from(
    { length: 50 },
    (_, i) => `Sale item ${i}: customer goods`,
  ).join("\n");
  assert.equal(entryInput({ ...entry, description }).description, description);
});
test("entry dates preserve the instant and reject invalid or ambiguous dates", () => {
  assert.equal(
    entryInput({ ...entry, date: "2026-10-07T12:30:00+02:00" }).date,
    "2026-10-07T10:30:00.000Z",
  );
  assert.equal(
    entryInput({ ...entry, date: "2026-10-07T10:30:00.123Z" }).date,
    "2026-10-07T10:30:00.123Z",
  );
  assert.equal(entryInput(entry).date, null);
  for (const date of [
    "",
    null,
    123,
    "invalid",
    "2026-10-07T12:30",
    "2026-99-07T12:30:00Z",
  ])
    assert.throws(() => entryInput({ ...entry, date }));
});
