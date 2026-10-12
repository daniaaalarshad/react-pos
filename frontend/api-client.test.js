import test from "node:test";
import assert from "node:assert/strict";
import { api } from "./src/api.js";

test("database errors are propagated instead of reporting a successful save", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        JSON.stringify({ error: "The database could not confirm the save." }),
        { status: 503 },
      ),
  );
  await assert.rejects(
    api("/customers/1/entries", { method: "POST", body: {} }),
    /database could not confirm/,
  );
});
test("network failures and timeouts explain that the save is unconfirmed", async (t) => {
  t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("Failed to fetch");
  });
  await assert.rejects(
    api("/customers/1/entries", { method: "POST", body: {} }),
    /Save could not be confirmed/,
  );
  await assert.rejects(api("/customers/1"), /Cannot load data/);
});
test("invalid server responses do not count as successful saves", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("not JSON", { status: 200 }),
  );
  await assert.rejects(
    api("/customers/1/entries", { method: "POST", body: {} }),
    /Cannot reach/,
  );
});
