import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { createPool } from "./db.js";
test(
  "registration, sessions and user isolation against PostgreSQL",
  { skip: process.env.INTEGRATION_TESTS !== "1", timeout: 120000 },
  async () => {
    const pool = createPool(),
      users = [],
      emails = [];
    const child = spawn(
      process.execPath,
      [
        new URL("./api.js", import.meta.url).pathname.replace(
          /^\/([A-Z]:)/,
          "$1",
        ),
      ],
      {
        env: { ...process.env, PORT: "0" },
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    const exited = new Promise((resolve) => child.once("exit", resolve));
    let timer;
    try {
      const base = await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error("Startup timeout")), 10000);
        let output = "";
        child.once("error", reject);
        child.once("exit", () => reject(new Error("Server exited")));
        child.stdout.on("data", (chunk) => {
          output += chunk;
          const match = output.match(/http:\/\/127\.0\.0\.1:\d+/);
          if (match) resolve(match[0]);
        });
        child.stderr.resume();
      });
      clearTimeout(timer);
      async function request(
        path,
        { cookie = "", method = "GET", body, expected = 200 } = {},
      ) {
        const response = await fetch(base + "/api" + path, {
          method,
          headers: { "Content-Type": "application/json", Cookie: cookie },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        const data = await response.json();
        assert.equal(
          response.status,
          expected,
          `${method} ${path}: ${JSON.stringify(data)}`,
        );
        return {
          data,
          cookie: response.headers.get("set-cookie")?.split(";")[0],
          headers: response.headers,
        };
      }
      await request("/state", { expected: 401 });
      const password = "integration-password-1234";
      const accounts = [];
      for (let i = 0; i < 2; i++) {
        const email = `test-${randomUUID()}@example.test`;
        emails.push(email);
        const result = await request("/auth/register", {
          method: "POST",
          body: {
            email,
            password,
            name: "Test admin",
            businessName: "Test business",
          },
          expected: 201,
        });
        users.push(result.data.user.id);
        accounts.push({ ...result, email });
        assert.match(result.headers.get("set-cookie"), /HttpOnly/);
        assert.match(result.headers.get("set-cookie"), /SameSite=Strict/i);
        assert.equal("password_hash" in result.data.user, false);
      }
      const [a, b] = accounts;
      await request("/auth/register", {
        method: "POST",
        body: {
          email: a.email.toUpperCase(),
          password,
          name: "Duplicate",
          businessName: "Duplicate",
        },
        expected: 409,
      });
      await request("/auth/login", {
        method: "POST",
        body: { email: a.email, password: "wrong-password-123" },
        expected: 401,
      });
      assert.equal(
        (await request("/auth/me", { cookie: a.cookie })).data.user.id,
        users[0],
      );
      const product = {
        name: "Milk",
        sku: "SKU-1",
        category: "Groceries",
        supplier: "Supplier",
        price: 50,
        stock: 10,
        unit: "each",
        emoji: "",
        color: "#edf2f8",
      };
      for (const account of accounts) {
        await request("/categories", {
          cookie: account.cookie,
          method: "POST",
          body: { name: "Groceries" },
          expected: 201,
        });
        await request("/suppliers", {
          cookie: account.cookie,
          method: "POST",
          body: { name: "Supplier", contact: "", phone: "" },
        });
        await request("/products", {
          cookie: account.cookie,
          method: "POST",
          body: { ...product, user_id: users[0] },
        });
      }
      const stateA = (await request("/state", { cookie: a.cookie })).data,
        stateB = (await request("/state", { cookie: b.cookie })).data;
      assert.equal(stateA.products.length, 1);
      assert.equal(stateB.products.length, 1);
      const productA = stateA.products[0],
        productB = stateB.products[0];
      assert.notEqual(productA.id, productB.id);
      assert.equal(productB.user_id, users[1]);
      await request(`/products/${productA.id}`, {
        cookie: b.cookie,
        method: "PUT",
        body: { ...product, previousStock: 10 },
        expected: 409,
      });
      await request(`/products/${productA.id}`, {
        cookie: b.cookie,
        method: "DELETE",
        expected: 404,
      });
      await request(`/suppliers/${stateA.suppliers[0].id}`, {
        cookie: b.cookie,
        method: "PUT",
        body: { name: "Stolen" },
        expected: 404,
      });
      const saleId = randomUUID();
      await request("/sales", {
        cookie: b.cookie,
        method: "POST",
        body: {
          id: saleId,
          payment: "Cash",
          items: [{ id: productA.id, quantity: 1 }],
        },
        expected: 409,
      });
      for (const [account, product] of [
        [a, productA],
        [b, productB],
      ]) {
        const body = {
          id: saleId,
          payment: "Cash",
          items: [{ id: product.id, quantity: 1 }],
        };
        await request("/sales", {
          cookie: account.cookie,
          method: "POST",
          body,
          expected: 201,
        });
        await request("/sales", {
          cookie: account.cookie,
          method: "POST",
          body,
          expected: 201,
        });
        const state = (await request("/state", { cookie: account.cookie }))
          .data;
        assert.equal(state.sales.length, 1);
        assert.equal(state.products[0].stock, 9);
      }
      const customer = (
        await request("/customers", {
          cookie: a.cookie,
          method: "POST",
          body: { name: "Private customer" },
          expected: 201,
        })
      ).data;
      assert.deepEqual(
        (await request("/customers", { cookie: b.cookie })).data,
        [],
      );
      await request(`/customers/${customer.id}`, {
        cookie: b.cookie,
        expected: 404,
      });
      const entry = {
        id: randomUUID(),
        type: "sale",
        amount: 100,
        description: "Private description\n".repeat(100),
      };
      await request(`/customers/${customer.id}/entries`, {
        cookie: b.cookie,
        method: "POST",
        body: entry,
        expected: 404,
      });
      await request(`/customers/${customer.id}/entries`, {
        cookie: a.cookie,
        method: "POST",
        body: entry,
        expected: 201,
      });
      await request(`/customers/${customer.id}/entries`, {
        cookie: a.cookie,
        method: "POST",
        body: entry,
      });
      assert.equal(
        (await request(`/customers/${customer.id}`, { cookie: a.cookie })).data
          .entries.length,
        1,
      );
      await request("/categories", {
        cookie: a.cookie,
        method: "DELETE",
        body: { name: "Groceries" },
        expected: 409,
      });
      const csrf = await fetch(base + "/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "text/plain", Cookie: a.cookie },
        body: "{}",
      });
      assert.equal(csrf.status, 403);
      await request("/auth/logout", {
        cookie: a.cookie,
        method: "POST",
        body: {},
      });
      await request("/state", { cookie: a.cookie, expected: 401 });
      const login = await request("/auth/login", {
        method: "POST",
        body: { email: a.email.toUpperCase(), password },
      });
      await request("/state", { cookie: login.cookie });
      await pool.query(
        "UPDATE counter_pos.sessions SET expires_at=now()-interval '1 second' WHERE user_id=$1",
        [users[0]],
      );
      await request("/state", { cookie: login.cookie, expected: 401 });
    } finally {
      clearTimeout(timer);
      child.kill();
      await exited;
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const ids = (
          await client.query(
            "SELECT id FROM counter_pos.users WHERE email=ANY($1::text[])",
            [emails],
          )
        ).rows.map((row) => row.id);
        for (const table of [
          "customer_entries",
          "customers",
          "sales",
          "products",
          "suppliers",
          "categories",
        ])
          await client.query(
            `DELETE FROM counter_pos.${table} WHERE user_id=ANY($1::uuid[])`,
            [ids],
          );
        await client.query(
          "DELETE FROM counter_pos.users WHERE id=ANY($1::uuid[])",
          [ids],
        );
        await client.query("COMMIT");
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
        await pool.end();
      }
    }
  },
);
