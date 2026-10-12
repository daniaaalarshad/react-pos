import test from "node:test";
import assert from "node:assert/strict";
import { passwordHash, passwordMatches } from "./auth.js";
test("passwords use independent salts and reject incorrect passwords", async () => {
  const password = "a sufficiently long password";
  const first = await passwordHash(password),
    second = await passwordHash(password);
  assert.notEqual(first, second);
  assert.equal(await passwordMatches(password, first), true);
  assert.equal(await passwordMatches("wrong password", first), false);
});
