import { provider } from "./signed.mjs";
import { z } from "zod";
import { rate, fail } from "./engine.mjs";
import { randomUUID, createHash } from "node:crypto";
const id = z.number().int().positive().max(2147483647);
const reason = z.string().trim().min(5).max(500);
const commands = {
  quote: [
    "holder agent",
    {
      plan: z.enum(["plus", "essential"]),
      insured: id.min(50000).max(2000000),
      owner: z.enum(["maya", "arun"]),
    },
  ],
  issue: ["underwriter", { id }],
  renew: ["underwriter", { id }],
  endorse: ["holder", { id, nominee: z.string().trim().min(2).max(70) }],
  file: [
    "holder",
    {
      id,
      incident: z.iso.date(),
      cause: z.enum(["collision", "theft", "wear"]),
      loss: id.max(10000000),
    },
  ],
  upload: ["holder", { id, content: z.string().trim().min(1).max(12000) }],
  assign: ["claims", { id }],
  approve: ["claims", { id, reason }],
  decline: ["claims", { id, reason }],
  appeal: ["holder", { id, reason }],
  settle: ["finance", { id }],
};
export async function execute(db, user, body, key) {
  const { handle, role } = user;
  const action = z.enum(Object.keys(commands)).parse(body.action);
  const [roles, fields] = commands[action];
  if (!roles.split(" ").includes(role)) fail(403, "Role denied");
  const b = z
    .strictObject({ action: z.literal(action), ...fields })
    .parse(body);
  const hash = createHash("sha256").update(JSON.stringify(b)).digest("hex");
  const one = async (sql, ...args) => (await db.query(sql, args)).rows[0];
  await one("select pg_advisory_xact_lock(hashtext($1))", handle + key);
  const old = await one(
    "select ref,fingerprint from audit where actor=$1 and nonce=$2",
    handle,
    key,
  );
  if (old) {
    if (old.fingerprint !== hash) fail(409, "Request key already used");
    return { id: old.ref, replayed: true };
  }
  let ref = b.id;
  const guard = (record) => {
    if (!record || (role === "holder" && record.owner !== handle))
      fail(404, "Record unavailable");
  };
  const check = (value) => {
    if (!value)
      fail(
        409,
        "State changed or missing evidence. Refresh and check the record.",
      );
  };
  if (action === "quote") {
    guard(b);
    const day = new Date().toISOString().slice(0, 10);
    const r = await rate({
      plan: b.plan,
      limit: b.insured,
      start: day,
      end: day,
    });
    ref = (
      await one(
        "insert into policies(owner,plan,insured,premium,version,status,starts,ends) values($1,$2,$3,$4,$5,'quoted',current_date,current_date+364) returning id",
        b.owner,
        b.plan,
        b.insured,
        r.premium,
        r.version,
      )
    ).id;
  } else if (["issue", "renew", "endorse", "file"].includes(action)) {
    const p = await one("select * from policies where id=$1 for update", ref);
    guard(p);
    check(
      p.status === (action === "issue" ? "quoted" : "active") &&
        p.ends >= new Date().toISOString().slice(0, 10),
    );
    if (
      action === "issue" &&
      !(
        await provider({
          kind: "identity",
          key: "identity:" + ref,
          owner: p.owner,
        })
      ).verified
    )
      fail(422, "Identity check failed");
    if (action === "issue")
      await one(
        "update policies set status='active',starts=current_date,ends=current_date+364 where id=$1",
        ref,
      );
    if (action === "renew") {
      check(Date.parse(p.ends) - Date.now() < 30 * 86400000);
      await one("update policies set ends=ends+365 where id=$1", ref);
    }
    if (action === "endorse")
      await one("update policies set nominee=$2 where id=$1", ref, b.nominee);
    if (action === "file") {
      const r = await rate({
        plan: p.plan,
        limit: p.insured,
        start: p.starts,
        end: p.ends,
        incident: b.incident,
        cause: b.cause,
        loss: b.loss,
      });
      check(r.version === p.version && r.payout > 0);
      ref = (
        await one(
          "insert into claims(policy,incident,cause,loss,payout,status) values($1,$2,$3,$4,$5,'filed') returning id",
          ref,
          b.incident,
          b.cause,
          b.loss,
          r.payout,
        )
      ).id;
    }
  } else {
    const c = await one(
      "select c.*,p.owner from claims c join policies p on p.id=c.policy where c.id=$1 for update of c",
      ref,
    );
    guard(c);
    if (action === "upload") {
      check(["filed", "appealed", "declined"].includes(c.status));
      await one(
        "insert into documents(claim,content) values($1,$2)",
        ref,
        b.content,
      );
    } else {
      const [from, to] = {
        assign: [["filed", "appealed"], "review"],
        approve: [["review"], "approved"],
        decline: [["review"], "declined"],
        appeal: [["declined"], "appealed"],
        settle: [["approved"], "settled"],
      }[action];
      check(from.includes(c.status));
      if (action === "assign")
        check(await one("select id from documents where claim=$1", ref));
      if (["approve", "decline"].includes(action)) check(c.reviewer === handle);
      if (b.reason)
        await one(
          "insert into decisions(claim,actor,action,reason) values($1,$2,$3,$4)",
          ref,
          handle,
          action,
          b.reason,
        );
      if (action === "settle")
        await one(
          "insert into payments values($1,$2,$3)",
          ref,
          c.payout,
          randomUUID(),
        );
      await one(
        "update claims set status=$2, reviewer=case when $2='review' then $3 else reviewer end, closed=case when $2 in ('declined','settled') then now() else null end where id=$1",
        ref,
        to,
        handle,
      );
    }
  }
  await one(
    "insert into audit(actor,action,ref,nonce,fingerprint) values($1,$2,$3,$4,$5)",
    handle,
    action,
    ref,
    key,
    hash,
  );
  return { id: ref };
}
