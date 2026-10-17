import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import express from "express";
import { installAuth, passwordHash } from "./auth.js";

test("mobile and browser sessions support registration, login, restore and logout", async (t) => {
  const password = "test-password-123";
  const users = [
    {
      id: "existing",
      name: "Test",
      business_name: "Shop",
      email: "test@example.com",
      password_hash: await passwordHash(password),
    },
  ];
  const sessions = new Map();
  const digest = (value) => createHash("sha256").update(value).digest("hex");
  const db = {
    async connect() {
      return { ...this, release() {} };
    },
    async query(sql, args = []) {
      let rows = [];
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql))
        return { rows, rowCount: 0 };
      if (sql.startsWith("INSERT INTO counter_pos.users")) {
        const [id, business_name, name, email, password_hash] = args;
        const user = { id, business_name, name, email, password_hash };
        users.push(user);
        rows = [user];
      } else if (sql.startsWith("SELECT * FROM counter_pos.users"))
        rows = users.filter((user) => user.email === args[0]);
      else if (
        sql.startsWith("DELETE FROM counter_pos.sessions WHERE expires_at")
      ) {
      } else if (sql.startsWith("INSERT INTO counter_pos.sessions"))
        sessions.set(args[0], args[1]);
      else if (
        sql.startsWith("DELETE FROM counter_pos.sessions WHERE token_hash")
      )
        sessions.delete(args[0]);
      else if (sql.startsWith("SELECT u.* FROM counter_pos.sessions"))
        rows = users.filter((user) => user.id === sessions.get(args[0]));
      else throw new Error(`Unexpected SQL: ${sql}`);
      return { rows, rowCount: rows.length };
    },
  };
  const app = express();
  app.use(express.json());
  installAuth(app, () => db);
  app.use((error, req, res, next) =>
    res.status(error.status || 500).json({ error: error.message }),
  );
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  t.after(
    () =>
      new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  );
  const base = `http://127.0.0.1:${server.address().port}/api/auth`;
  async function request(path, { body, headers = {}, status = 200 } = {}) {
    const response = await fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return { data, cookie: response.headers.get("set-cookie") };
  }
  const native = { "X-Gurrai-Client": "native" };
  const credentials = { email: users[0].email, password };
  const login = await request("/login", { body: credentials, headers: native });
  assert.match(login.data.token, /^[a-f0-9]{64}$/);
  assert.equal(login.cookie, null);
  assert.equal(sessions.get(digest(login.data.token)), "existing");
  assert.equal(sessions.has(login.data.token), false);

  const bearer = { Authorization: `Bearer ${login.data.token}` };
  assert.equal(
    (await request("/me", { headers: bearer })).data.user.id,
    "existing",
  );
  const browser = await request("/login", { body: credentials });
  assert.equal(browser.data.token, undefined);
  assert.match(browser.cookie, /HttpOnly/i);
  const cookie = { Cookie: browser.cookie.split(";")[0] };
  assert.equal(
    (await request("/me", { headers: cookie })).data.user.id,
    "existing",
  );
  await request("/me", {
    headers: { ...cookie, Authorization: "Bearer invalid" },
    status: 401,
  });
  await request("/me", {
    headers: { Authorization: `Bearer ${"f".repeat(64)}` },
    status: 401,
  });
  await request("/login", {
    body: { ...credentials, password: "incorrect-password" },
    headers: native,
    status: 401,
  });
  const renewed = await request("/login", {
    body: credentials,
    headers: { ...native, ...bearer },
  });
  await request("/me", { headers: bearer, status: 401 });
  const renewedBearer = { Authorization: `Bearer ${renewed.data.token}` };
  await request("/logout", { body: {}, headers: renewedBearer });
  await request("/me", { headers: renewedBearer, status: 401 });
  await request("/me", { headers: cookie });
  await request("/logout", { body: {}, headers: cookie });
  await request("/me", { headers: cookie, status: 401 });
  for (const mobile of [true, false]) {
    const registered = await request("/register", {
      body: {
        email: `new-${mobile}@example.com`,
        password,
        name: "New user",
        businessName: "New shop",
      },
      headers: mobile ? native : {},
      status: 201,
    });
    assert.equal(registered.data.user.businessName, "New shop");
    if (mobile) {
      assert.match(registered.data.token, /^[a-f0-9]{64}$/);
      assert.equal(registered.cookie, null);
      await request("/me", {
        headers: { Authorization: `Bearer ${registered.data.token}` },
      });
    } else {
      assert.equal(registered.data.token, undefined);
      assert.match(registered.cookie, /pos_session=/);
      await request("/me", {
        headers: { Cookie: registered.cookie.split(";")[0] },
      });
    }
  }
});
