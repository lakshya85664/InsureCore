import express from "express";
import pg from "pg";
import { createClient } from "redis";
import { randomUUID, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { execute } from "./domain.mjs";
import { fail } from "./engine.mjs";
import { advisory, webhook, evidence } from "./advisory.mjs";
pg.types.setTypeParser(1082, (s) => s);
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 3000,
  statement_timeout: 8000,
});
pool.on("error", () => console.warn("Database disconnected"));
const cache = createClient({
  url: process.env.REDIS_URL,
  disableOfflineQueue: true,
  socket: { connectTimeout: 2500 },
});
cache.on("error", () => console.warn("Session service unavailable"));
export async function init() {
  await cache.connect();
}
export async function close() {
  if (cache.isOpen) cache.destroy();
  await pool.end();
}
export const password = (name) =>
  createHmac("sha256", process.env.MASTER)
    .update(name)
    .digest("hex")
    .slice(0, 20);
export const app = express();
app.disable("x-powered-by");
app.use(
  (req, res, next) => {
    const rid = randomUUID();
    res.set({
      "x-request-id": rid,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.on("finish", () =>
      console.log(
        JSON.stringify({ rid, status: res.statusCode, method: req.method }),
      ),
    );
    if (
      req.method === "POST" &&
      (!req.is("application/json") || req.get("x-insurecore") !== "1")
    )
      return res.status(415).json({ error: "JSON request required" });
    next();
  },
  express.json({ limit: "64kb" }),
);
app.get("/health", (req, res) => res.json({ service: "insurecore" }));
app.get("/ready", async (req, res) => {
  await pool.query("select 1");
  await cache.ping();
  await rateProbe();
  res.json({ ok: true });
});
async function rateProbe() {
  if (
    !(
      await fetch(process.env.ENGINE + "/health", {
        signal: AbortSignal.timeout(2000),
      })
    ).ok
  )
    fail(503, "Dependency unavailable");
}
const api = express.Router();
app.use("/api/v1", api);
const options = {
  sameSite: "strict",
  httpOnly: true,
  secure: process.env.SECURE_COOKIE === "true",
  path: "/api/v1",
  maxAge: 1800000,
};
async function session(res, user) {
  const token = randomUUID();
  await cache.set("ic:" + token, JSON.stringify(user), { EX: 1800 });
  res.cookie("ic12", token, options).json(user);
}
api.post("/login", async (req, res) => {
  const { handle, password: pass } = z
    .strictObject({
      handle: z.string().regex(/^[a-z]{3,15}$/),
      password: z.string().max(80),
    })
    .parse(req.body);
  const bucket = "attempt:" + handle;
  const count = await cache.incr(bucket);
  if (count === 1) await cache.expire(bucket, 60);
  if (count > 20) fail(429, "Wait one minute");
  const user = (
    await pool.query("select * from parties where handle=$1", [handle])
  ).rows[0];
  const expected = Buffer.from(password(handle)),
    given = Buffer.from(pass);
  if (
    given.length !== expected.length ||
    !timingSafeEqual(expected, given) ||
    !user
  )
    fail(401, "Check account and password");
  await session(res, user);
});
webhook(api, pool);
api.use(async (req, res, next) => {
  const token = req.headers.cookie?.match(
    /(?:^|; *)ic12=([a-f0-9-]{36})(?:;|$)/,
  )?.[1];
  if (!token) fail(401, "Sign in again");
  req.key = "ic:" + token;
  req.user = JSON.parse(await cache.get(req.key));
  if (!req.user) fail(401, "Sign in again");
  next();
});
advisory(api, pool);
api.post("/logout", async (req, res) => {
  await cache.del(req.key);
  res.clearCookie("ic12", { path: options.path }).json({ ok: true });
});
api.post("/refresh", async (req, res) => {
  if (!(await cache.del(req.key))) fail(401, "Expired");
  await session(res, req.user);
});
api.post("/actions", async (req, res) => {
  const key = z.uuid().parse(req.get("idempotency-key"));
  const db = await pool.connect();
  try {
    await db.query("begin");
    const result = await execute(db, req.user, req.body, key);
    await db.query("commit");
    res.json(result);
  } catch (e) {
    await db.query("rollback");
    throw e;
  } finally {
    db.release();
  }
});
api.get("/documents/:id", async (req, res) => {
  const { role, handle } = req.user;
  if (!["claims", "holder"].includes(role)) fail(403, "Restricted evidence");
  const row = (
    await pool.query(
      "select d.id,d.content,d.digest from documents d join claims c on c.id=d.claim join policies p on p.id=c.policy where d.id=$1 and (p.owner=$2 or $3='claims')",
      [
        z.coerce.number().int().positive().max(2147483647).parse(req.params.id),
        handle,
        role,
      ],
    )
  ).rows[0];
  if (!row) fail(404, "Record unavailable");
  res.json({ content: await evidence(row) });
});
api.get("/desk", async (req, res) => {
  const { role, handle } = req.user;
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .max(100000)
    .parse(req.query.page ?? 1);
  const args = [role === "holder" ? handle : null, (page - 1) * 20];
  const policies = ["holder", "agent", "underwriter", "admin"].includes(role)
    ? (
        await pool.query(
          `select id,owner,plan,insured,premium,status,starts,ends,case when owner=$1 then nominee end as nominee from policies where ($1::text is null or owner=$1) order by id desc limit 20 offset $2`,
          args,
        )
      ).rows
    : [];
  const claims = ["holder", "claims", "finance", "admin"].includes(role)
    ? (
        await pool.query(
          `select c.*, p.owner, coalesce((select array_agg(d.id) from documents d where d.claim=c.id),'{}') as docs,(select reason from decisions where claim=c.id order by id desc limit 1) as reason from claims c join policies p on p.id=c.policy where ($1::text is null or owner=$1) order by c.id desc limit 20 offset $2`,
          args,
        )
      ).rows
    : [];
  const report =
    role === "admin"
      ? (
          await pool.query(
            "select status,count(*) as volume,round(avg(extract(epoch from closed-created))/3600,2) as hours,count(*) filter(where loss>=500000) as flagged from claims group by status",
          )
        ).rows
      : [];
  const audit =
    role === "admin"
      ? (
          await pool.query(
            "select actor,action,ref,recorded from audit order by seq desc limit 20 offset $1",
            [args[1]],
          )
        ).rows
      : [];
  res.json({ user: req.user, policies, claims, report, audit });
});
app.use((req, res) => res.status(404).json({ error: "Unknown route" }));
app.use((e, req, res, next) => {
  const status =
    e.safe ??
    (e instanceof z.ZodError || e.type === "entity.parse.failed"
      ? 400
      : e.code === "23505"
        ? 409
        : e.type === "entity.too.large"
          ? 413
          : 503);
  res.status(status).json({
    error: e.safe
      ? e.message
      : status === 409
        ? "Duplicate record"
        : status === 503
          ? "Service unavailable. Retry later."
          : "Invalid request",
  });
});
