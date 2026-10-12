import {
  randomBytes,
  randomUUID,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { ApiError, text } from "./validation.js";
import { installPasswordReset } from "./password-reset.js";
const derive = promisify(scrypt);
const hashToken = (token) => createHash("sha256").update(token).digest("hex");
const cookieOptions = () => ({
  httpOnly: true,
  sameSite: "strict",
  secure: process.env.NODE_ENV === "production",
  path: "/",
});
export async function passwordHash(
  password,
  salt = randomBytes(16).toString("hex"),
) {
  const hash = await derive(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  });
  return `${salt}:${hash.toString("hex")}`;
}
export async function passwordMatches(password, stored) {
  const actual = await passwordHash(password, stored.split(":")[0]);
  return timingSafeEqual(Buffer.from(actual), Buffer.from(stored));
}
function credentials(body) {
  const email = text(body?.email, "email", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new ApiError(400, "Enter a valid email address.");
  const password = body?.password;
  if (
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128
  )
    throw new ApiError(400, "Use a password between 12 and 128 characters.");
  return { email, password };
}
function sessionToken(req) {
  const authorization = req.headers.authorization;
  if (authorization !== undefined)
    return /^Bearer ([a-f0-9]{64})$/i.exec(authorization)?.[1] || "";
  return (
    req.headers.cookie
      ?.split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("pos_session="))
      ?.slice(12) || ""
  );
}
const publicUser = (row) => ({
  id: row.id,
  name: row.name,
  businessName: row.business_name,
  email: row.email,
});
async function issueSession(db, userId, req, res) {
  const token = randomBytes(32).toString("hex");
  await db.query("DELETE FROM counter_pos.sessions WHERE expires_at < now()");
  await db.query(
    "INSERT INTO counter_pos.sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '12 hours')",
    [hashToken(token), userId],
  );
  return (user) => {
    if (req.headers["x-gurrai-client"] === "native")
      return { user: publicUser(user), token };
    res.cookie("pos_session", token, {
      ...cookieOptions(),
      maxAge: 12 * 60 * 60 * 1000,
    });
    return { user: publicUser(user) };
  };
}
export function installAuth(app, database) {
  const attempts = new Map();
  function limit(req, res, next) {
    const now = Date.now();
    for (const [key, value] of attempts)
      if (value.until < now) attempts.delete(key);
    const key = req.ip;
    const entry = attempts.get(key) || {
      count: 0,
      until: now + 15 * 60 * 1000,
    };
    if (attempts.size >= 10000 && !attempts.has(key))
      throw new ApiError(429, "Too many attempts. Try again later.");
    entry.count++;
    attempts.set(key, entry);
    if (entry.count > 30) {
      res.set("Retry-After", "900");
      throw new ApiError(429, "Too many attempts. Try again in 15 minutes.");
    }
    next();
  }
  installPasswordReset(app, database, limit, passwordHash);
  app.post("/api/auth/register", limit, async (req, res) => {
    const { email, password } = credentials(req.body);
    const business = text(req.body.businessName, "business name", 100),
      name = text(req.body.name, "name", 80);
    const hash = await passwordHash(password),
      id = randomUUID(),
      client = await database().connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        "INSERT INTO counter_pos.users(id,business_name,name,email,password_hash) VALUES($1,$2,$3,$4,$5) RETURNING *",
        [id, business, name, email, hash],
      );
      const sessionResponse = await issueSession(client, id, req, res);
      await client.query("COMMIT");
      res.status(201).json(sessionResponse(result.rows[0]));
    } catch (error) {
      await client.query("ROLLBACK");
      if (error.code === "23505")
        throw new ApiError(
          409,
          "An account with this email already exists. Sign in instead.",
        );
      throw error;
    } finally {
      client.release();
    }
  });
  app.post("/api/auth/login", limit, async (req, res) => {
    const { email, password } = credentials(req.body),
      db = database();
    const result = await db.query(
      "SELECT * FROM counter_pos.users WHERE email=$1",
      [email],
    );
    const user = result.rows[0];
    const stored =
      user?.password_hash || `${"0".repeat(32)}:${"0".repeat(128)}`;
    if (!(await passwordMatches(password, stored)) || !user)
      throw new ApiError(401, "Email or password is incorrect.");
    const previous = sessionToken(req);
    if (previous)
      await db.query("DELETE FROM counter_pos.sessions WHERE token_hash=$1", [
        hashToken(previous),
      ]);
    const sessionResponse = await issueSession(db, user.id, req, res);
    res.json(sessionResponse(user));
  });
  app.post("/api/auth/logout", async (req, res) => {
    const token = sessionToken(req);
    if (token)
      await database().query(
        "DELETE FROM counter_pos.sessions WHERE token_hash=$1",
        [hashToken(token)],
      );
    res.clearCookie("pos_session", cookieOptions());
    res.json({ ok: true });
  });
  app.use("/api", async (req, res, next) => {
    const token = sessionToken(req);
    if (!/^[a-f0-9]{64}$/.test(token))
      throw new ApiError(401, "Please sign in.");
    const result = await database().query(
      "SELECT u.* FROM counter_pos.sessions s JOIN counter_pos.users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()",
      [hashToken(token)],
    );
    if (!result.rowCount)
      throw new ApiError(401, "Your session expired. Please sign in.");
    req.user = publicUser(result.rows[0]);
    next();
  });
  app.get("/api/auth/me", (req, res) => res.json({ user: req.user }));
}
