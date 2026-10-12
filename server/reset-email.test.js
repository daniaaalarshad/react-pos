import test from "node:test";
import assert from "node:assert/strict";
import { sendResetEmail, resetEmailSender } from "./reset-email.js";

test("Brevo accepts a reset email with the correct API payload", async (t) => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://api.brevo.com/v3/smtp/email");
    assert.equal(options.method, "POST");
    assert.equal(options.headers["api-key"], "test-key");
    const body = JSON.parse(options.body);
    assert.deepEqual(body.sender, {
      name: "D-POS",
      email: "sender@example.com",
    });
    assert.deepEqual(body.to, [{ email: "member@example.net" }]);
    assert.ok(
      body.textContent.includes(
        "https://app.example.com/reset-password#token=test-token",
      ),
    );
    assert.equal(body.from, undefined);
    return { ok: true, json: async () => ({ messageId: "test-message" }) };
  };
  await sendResetEmail("member@example.net", "test-token", {
    key: "test-key",
    from: "D-POS <sender@example.com>",
    origin: "https://app.example.com",
  });
});

test("Brevo HTTP errors and unsuccessful delivery results reject", async (t) => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  const config = {
    key: "test-key",
    from: "sender@example.com",
    origin: "https://app.example.com",
  };
  for (const response of [
    { ok: false },
    { ok: true, json: async () => ({}) },
    { ok: true, json: async () => ({ data: { error: "rejected" } }) },
  ]) {
    globalThis.fetch = async () => response;
    await assert.rejects(
      sendResetEmail("member@example.net", "test-token", config),
      /Email delivery failed/,
    );
  }
});

test("Brevo sender accepts plain email and display names and rejects invalid senders", () => {
  assert.deepEqual(resetEmailSender("sender@example.com"), {
    email: "sender@example.com",
  });
  assert.deepEqual(resetEmailSender(" D-POS <sender@example.com> "), {
    name: "D-POS",
    email: "sender@example.com",
  });
  assert.throws(
    () => resetEmailSender("D-POS <invalid>"),
    /Invalid RESET_EMAIL_FROM/,
  );
});
