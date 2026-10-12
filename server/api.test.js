import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

test(
  "API starts without credentials and reports setup errors without exposing secrets",
  { timeout: 15000 },
  async () => {
    const child = spawn(process.execPath, ["server/api.js"], {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      windowsHide: true,
      env: { ...process.env, PORT: "0", PGHOST: "" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const exited = new Promise((resolve) => child.once("exit", resolve));
    let startupTimer;
    try {
      const base = await new Promise((resolve, reject) => {
        startupTimer = setTimeout(
          () => reject(new Error("API startup timed out")),
          10000,
        );
        child.once("error", reject);
        child.once("exit", (code) =>
          reject(new Error(`API exited before startup: ${code}`)),
        );
        let output = "";
        child.stdout.on("data", (chunk) => {
          output += chunk;
          const match = output.match(
            /POS API listening on (http:\/\/127\.0\.0\.1:\d+)/,
          );
          if (match) resolve(match[1]);
        });
        child.stderr.resume();
      });
      clearTimeout(startupTimer);
      const response = await fetch(`${base}/api/state`);
      assert.equal(response.status, 401);
      assert.deepEqual(await response.json(), { error: "Please sign in." });
      const unknown = await fetch(`${base}/api/missing`);
      assert.equal(unknown.status, 401);
      const crossOrigin = await fetch(`${base}/api/state`, {
        headers: { Origin: "https://example.com" },
      });
      assert.equal(crossOrigin.status, 403);
      const badJson = await fetch(`${base}/api/categories`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{",
      });
      assert.equal(badJson.status, 400);
    } finally {
      clearTimeout(startupTimer);
      child.kill();
      await exited;
    }
  },
);
