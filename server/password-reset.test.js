import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createHash } from "node:crypto";
import { installPasswordReset } from "./password-reset.js";
import { passwordHash, passwordMatches } from "./auth.js";
import { resetEmailConfig } from "./reset-email.js";

test("reset links are hashed, expire, are single use, and revoke sessions", async (t) => {
  let record,
    storedHash,
    revoked = false,
    sent,
    failUpdate = false,
    snapshot;
  const db = {
    async connect() {
      return { ...this, release() {} };
    },
    async query(sql, args = []) {
      if (sql === "BEGIN") {
        snapshot = record;
        return { rows: [] };
      }
      if (sql === "ROLLBACK") {
        record = snapshot;
        return { rows: [] };
      }
      if (sql === "COMMIT") return { rows: [] };
      if (sql.startsWith("INSERT INTO counter_pos.password_resets")) {
        if (args[0] !== "member@example.com" || record)
          return { rows: [], rowCount: 0 };
        record = { hash: args[1], expired: false };
        return { rows: [{ user_id: "member" }], rowCount: 1 };
      }
      if (sql.startsWith("DELETE FROM counter_pos.password_resets")) {
        if (!record || record.expired || record.hash !== args[0])
          return { rows: [], rowCount: 0 };
        record = null;
        return { rows: [{ user_id: "member" }], rowCount: 1 };
      }
      if (sql.startsWith("UPDATE counter_pos.users")) {
        if (failUpdate) throw new Error("update failed");
        storedHash = args[0];
        return { rows: [] };
      }
      if (sql.startsWith("DELETE FROM counter_pos.sessions")) {
        revoked = true;
        return { rows: [] };
      }
      throw new Error("Unexpected SQL");
    },
  };
  const app = express();
  app.use(express.json());
  installPasswordReset(
    app,
    () => db,
    (_req, _res, next) => next(),
    passwordHash,
    {
      config: () => ({}),
      send: async (email, token) => {
        sent = { email, token };
      },
    },
  );
  app.use((error, req, res, next) =>
    res.status(error.status || 500).json({ error: error.message }),
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const request = async (path, body) => {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/auth/${path}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    return { status: response.status, body: await response.json() };
  };
  const unknown = await request("forgot-password", {
    email: "unknown@example.com",
  });
  assert.equal(sent, undefined);
  const known = await request("forgot-password", {
    email: "member@example.com",
  });
  assert.deepEqual(known, unknown);
  assert.equal(
    record.hash,
    createHash("sha256").update(sent.token).digest("hex"),
  );
  assert.notEqual(record.hash, sent.token);
  const token = sent.token;
  sent = null;
  await request("forgot-password", { email: "member@example.com" });
  assert.equal(sent, null);
  assert.equal(
    (
      await request("reset-password", {
        token: "bad",
        password: "new-password-123",
      })
    ).status,
    400,
  );
  assert.equal(
    (await request("reset-password", { token, password: "short" })).status,
    400,
  );
  record.expired = true;
  assert.equal(
    (await request("reset-password", { token, password: "new-password-123" }))
      .status,
    400,
  );
  assert.equal(revoked, false);
  record.expired = false;
  failUpdate = true;
  assert.equal(
    (await request("reset-password", { token, password: "new-password-123" }))
      .status,
    500,
  );
  assert.ok(record);
  failUpdate = false;
  assert.equal(
    (await request("reset-password", { token, password: "new-password-123" }))
      .status,
    200,
  );
  assert.ok(await passwordMatches("new-password-123", storedHash));
  assert.equal(revoked, true);
  assert.equal(
    (
      await request("reset-password", {
        token,
        password: "another-password-123",
      })
    ).status,
    400,
  );
});

test("missing email configuration fails closed", () => {
  const names = ["APP_URL", "BREVO_API_KEY", "RESET_EMAIL_FROM"],
    previous = names.map((name) => process.env[name]);
  try {
    for (const name of names) delete process.env[name];
    assert.throws(() => resetEmailConfig());
  } finally {
    names.forEach((name, i) => {
      if (previous[i] === undefined) delete process.env[name];
      else process.env[name] = previous[i];
    });
  }
});
