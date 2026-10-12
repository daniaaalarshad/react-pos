import { randomBytes, createHash } from "node:crypto";
import { ApiError, text } from "./validation.js";
import { resetEmailConfig, sendResetEmail } from "./reset-email.js";
const digest = (token) => createHash("sha256").update(token).digest("hex");
export function installPasswordReset(
  app,
  database,
  limit,
  passwordHash,
  { config = resetEmailConfig, send = sendResetEmail } = {},
) {
  app.post("/api/auth/forgot-password", limit, async (req, res) => {
    const email = text(req.body?.email, "email", 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new ApiError(400, "Enter a valid email address.");
    let settings;
    try {
      settings = config();
    } catch {
      throw new ApiError(
        503,
        "Password reset is unavailable. Please contact your administrator.",
      );
    }
    const db = database(),
      token = randomBytes(32).toString("hex");
    // Atomic per-account cooldown also applies across server instances.
    const result = await db.query(
      `INSERT INTO counter_pos.password_resets(user_id,token_hash,expires_at)
   SELECT id,$2,now()+interval '30 minutes' FROM counter_pos.users WHERE email=$1 AND password_hash IS NOT NULL
   ON CONFLICT(user_id) DO UPDATE SET token_hash=EXCLUDED.token_hash,expires_at=EXCLUDED.expires_at,requested_at=now()
   WHERE counter_pos.password_resets.requested_at < now()-interval '1 minute' RETURNING user_id`,
      [email, digest(token)],
    );
    if (result.rowCount) {
      try {
        await send(email, token, settings);
      } catch {
        // Never log tokens, email addresses or provider response bodies.
        console.error(
          "Password reset email delivery failed. Check email provider configuration.",
        );
      }
    }
    res.json({
      message:
        "If an account exists for this email, you will receive a password reset link. Check your inbox and spam folder.",
    });
  });
  app.post("/api/auth/reset-password", limit, async (req, res) => {
    const { token, password } = req.body || {};
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token))
      throw new ApiError(
        400,
        "This reset link is invalid or expired. Request a new one.",
      );
    if (
      typeof password !== "string" ||
      password.length < 12 ||
      password.length > 128
    )
      throw new ApiError(400, "Use a password between 12 and 128 characters.");
    const hash = await passwordHash(password),
      client = await database().connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        "DELETE FROM counter_pos.password_resets WHERE token_hash=$1 AND expires_at>now() RETURNING user_id",
        [digest(token)],
      );
      if (!result.rowCount)
        throw new ApiError(
          400,
          "This reset link is invalid or expired. Request a new one.",
        );
      const id = result.rows[0].user_id;
      await client.query(
        "UPDATE counter_pos.users SET password_hash=$1 WHERE id=$2",
        [hash, id],
      );
      await client.query("DELETE FROM counter_pos.sessions WHERE user_id=$1", [
        id,
      ]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    res.clearCookie("pos_session", {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });
    res.json({
      message:
        "Your password has been changed. Sign in with your new password.",
    });
  });
}
