import { sign, provider } from "./signed.mjs";
import { it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { app, pool, init, close, password } from "./api.mjs";
import { rate } from "./engine.mjs";
import { randomUUID } from "node:crypto";
beforeAll(init);
afterAll(close);
const post = (a, path, body, key = randomUUID()) =>
  a
    .post("/api/v1/" + path)
    .set("x-insurecore", "1")
    .set("idempotency-key", key)
    .send(body);
async function login(handle) {
  const a = request.agent(app);
  await post(a, "login", { handle, password: password(handle) }).expect(200);
  return a;
}
const act = (a, action, data, key) =>
  post(a, "actions", { action, ...data }, key);
it("handles timeouts, malformed replies and upstream failures consistently", async () => {
  for (const reply of [
    () => Promise.reject(Error("timeout")),
    () => Response.json({}, { status: 500 }),
    () => Response.json({ premium: "1" }),
  ]) {
    let calls = 0;
    await expect(
      rate({}, () => {
        calls++;
        return reply();
      }),
    ).rejects.toMatchObject({ safe: 503 });
    expect(calls).toBe(2);
  }
});
it("revokes and rotates sessions", async () => {
  const a = await login("arun");
  await post(a, "refresh", {}).expect(200);
  await post(a, "logout", {}).expect(200);
  await a.get("/api/v1/desk").expect(401);
});
it("enforces ownership, eligibility, appeal, concurrent approval and payout uniqueness", async () => {
  const [h, other, agent, u, c, f, admin] = await Promise.all(
    ["maya", "arun", "agent", "underwriter", "claims", "finance", "admin"].map(
      login,
    ),
  );
  const q = { owner: "maya", plan: "plus", insured: 500000 };
  await act(other, "quote", q).expect(404);
  await act(h, "quote", { ...q, insured: 2 }).expect(400);
  const policy = (await act(agent, "quote", q).expect(200)).body.id;
  const p = { id: policy };
  await act(h, "issue", p).expect(403);
  await act(u, "issue", p).expect(200);
  await act(h, "endorse", { ...p, nominee: "Sample Person" }).expect(200);
  await act(u, "renew", p).expect(409);
  const event = {
    ...p,
    incident: new Date().toISOString().slice(0, 10),
    loss: 45000,
    cause: "collision",
  };
  await act(h, "file", { ...event, cause: "wear" }).expect(422);
  const { id } = (await act(h, "file", event).expect(200)).body;
  await act(h, "file", event).expect(409);
  await act(c, "assign", { id }).expect(409);
  await act(h, "upload", { id, content: "Synthetic receipt" }).expect(200);
  const doc = (
    await pool.query("select id from documents where claim=$1", [id])
  ).rows[0].id;
  for (const [a, status] of [
    [other, 404],
    [f, 403],
    [c, 200],
    [h, 200],
  ])
    await a.get("/api/v1/documents/" + doc).expect(status);
  await act(c, "assign", { id }).expect(200);
  const decision = { id, reason: "Synthetic review" };
  await act(c, "decline", decision).expect(200);
  await act(h, "appeal", decision).expect(200);
  await act(c, "assign", { id }).expect(200);
  await act(f, "settle", { id }).expect(409);
  const race = async (fn) =>
    expect(
      (await Promise.all([fn(), fn()])).map((r) => r.status).sort(),
    ).toEqual([200, 409]);
  await post(h, "assist", { id }).expect(403);
  const suggestion = (await post(c, "assist", { id }).expect(200)).body;
  expect(suggestion.sources).toContain("Document #" + doc);
  await post(c, "feedback", {
    id: suggestion.id,
    disposition: "acknowledged",
  }).expect(200);
  await post(c, "feedback", {
    id: suggestion.id,
    disposition: "dismissed",
  }).expect(409);
  await race(() => act(c, "approve", decision));
  const key = randomUUID();
  const pair = await Promise.all([
    act(f, "settle", { id }, key),
    act(f, "settle", { id }, key),
  ]);
  expect(pair.map((r) => r.status)).toEqual([200, 200]);
  expect(pair.filter((r) => r.body.replayed)).toHaveLength(1);
  await act(f, "settle", { id }).expect(409);
  expect(
    (await pool.query("select amount from payments where claim=$1", [id])).rows,
  ).toEqual([{ amount: 44000 }]);
  await post(c, "assist", { id }).expect(404);
  await h.get("/api/v1/operations").expect(403);
  await admin.get("/api/v1/operations").expect(200);
  await post(admin, "recover", { id: 2147483647 }).expect(409);
  await expect
    .poll(
      async () =>
        (
          await pool.query(
            "select count(*) from confirmations where claim=$1",
            [id],
          )
        ).rows[0].count,
      { timeout: 15000 },
    )
    .toBe("1");
  await expect
    .poll(
      async () =>
        (await pool.query("select content from documents where id=$1", [doc]))
          .rows[0].content,
      { timeout: 5000 },
    )
    .toBeNull();
  expect(
    (await c.get("/api/v1/documents/" + doc).expect(200)).body.content,
  ).toBe("Synthetic receipt");
  await other.get("/api/v1/documents/" + doc).expect(404);
  const hookEvent = (
    await pool.query(
      "select p.claim,p.amount,p.receipt as reference,x.receipt from payments p join confirmations x using(claim) where claim=$1",
      [id],
    )
  ).rows[0];
  await post(c, "webhook", hookEvent).expect(403);
  await post(c, "webhook", hookEvent)
    .set(sign(hookEvent, Date.now() - 90000))
    .expect(403);
  expect(
    (await post(c, "webhook", hookEvent).set(sign(hookEvent)).expect(200)).body
      .replayed,
  ).toBe(true);
  await post(c, "webhook", { ...hookEvent, amount: 1 })
    .set(sign(hookEvent))
    .expect(403);
  await admin.get("/api/v1/desk").expect(200);
  await expect(pool.query("delete from audit where false")).rejects.toThrow(
    /Append only|permission denied/,
  );
}, 30000);
it("bounds provider retries and rejects unsigned success", async () => {
  let calls = 0;
  await expect(
    provider({ kind: "identity", key: "identity:1" }, async () => {
      calls++;
      return Response.json({ ok: true, kind: "identity", key: "identity:1" });
    }),
  ).rejects.toMatchObject({ safe: 503 });
  expect(calls).toBe(2);
});
it("deduplicates signed operations and rejects payload mutation", async () => {
  const data = {
    kind: "email",
    key: "email:" + randomUUID(),
    recipient: "maya",
    action: "quote",
  };
  const first = await provider(data);
  expect((await provider(data)).receipt).toBe(first.receipt);
  await expect(provider({ ...data, recipient: "arun" })).rejects.toMatchObject({
    safe: 503,
  });
});
it("rejects expired cover and permits only one renewal in the closing window", async () => {
  const h = await login("maya"),
    u = await login("underwriter");
  const policy = async (days) =>
    (
      await pool.query(
        "insert into policies(owner,plan,insured,premium,version,status,starts,ends) values('maya','essential',50000,900,'motor-1','active',current_date-365,current_date+$1::int) returning id",
        [days],
      )
    ).rows[0];
  const expired = await policy(-1);
  await act(h, "file", {
    ...expired,
    incident: new Date().toISOString().slice(0, 10),
    loss: 10000,
    cause: "collision",
  }).expect(409);
  await act(u, "renew", expired).expect(409);
  const closing = await policy(5);
  await act(u, "renew", closing).expect(200);
  await act(u, "renew", closing).expect(409);
});
it("admin can recover a synthetic failed notification once", async () => {
  const admin = await login("admin"),
    h = await login("maya");
  const quote = (
    await act(h, "quote", {
      plan: "essential",
      owner: "maya",
      insured: 150000,
    }).expect(200)
  ).body;
  const job = async () =>
    (
      await pool.query(
        "select d.id,d.status,d.receipt from deliveries d join audit a on d.ref=a.seq where a.action='quote' and a.ref=$1 and d.kind='email'",
        [quote.id],
      )
    ).rows[0];
  await expect
    .poll(async () => (await job()).status, { timeout: 7000 })
    .toBe("done");
  const row = await job();
  await pool.query(
    "update deliveries set status='failed',attempts=5 where id=$1",
    [row.id],
  );
  const id = Number(row.id);
  await post(h, "recover", { id }).expect(403);
  await post(admin, "recover", { id }).expect(200);
  await post(admin, "recover", { id }).expect(409);
  await expect
    .poll(
      async () =>
        (await pool.query("select status from deliveries where id=$1", [id]))
          .rows[0].status,
      { timeout: 8000 },
    )
    .toBe("done");
  expect((await job()).receipt).toBe(row.receipt);
}, 20000);
