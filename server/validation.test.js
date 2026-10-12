import test from "node:test";
import assert from "node:assert/strict";
import { productInput, saleInput } from "./validation.js";
const sale = {
  id: "ee30f866-5a51-47e9-83ce-b02812489a77",
  payment: "Cash",
  items: [{ id: 1, quantity: 2 }],
};
test("sale input ignores client prices and totals", () => {
  assert.deepEqual(
    saleInput({ ...sale, total: 0, items: [{ id: 1, quantity: 2, price: 0 }] }),
    sale,
  );
});
test("sale input rejects empty, duplicate, negative, and fractional quantities", () => {
  for (const items of [
    [],
    [{ id: 1, quantity: 0 }],
    [{ id: 1, quantity: -1 }],
    [{ id: 1, quantity: 1.5 }],
    [
      { id: 1, quantity: 1 },
      { id: 1, quantity: 1 },
    ],
  ])
    assert.throws(
      () => saleInput({ ...sale, items }),
      (error) => error.status === 400,
    );
  assert.throws(() => saleInput({ ...sale, payment: "Unknown" }));
  assert.throws(() => saleInput({ ...sale, id: "invalid" }));
});
test("product input preserves cents and rejects invalid inventory values", () => {
  const product = {
    name: "Milk",
    sku: "M-1",
    category: "Dairy",
    price: 3.99,
    stock: 10,
    unit: "1 L",
  };
  assert.equal(productInput(product)[4], 399);
  for (const price of [NaN, Infinity, -1, 3.999, "3.99"])
    assert.throws(() => productInput({ ...product, price }));
  for (const stock of [-1, 1.5, "10"])
    assert.throws(() => productInput({ ...product, stock }));
});
