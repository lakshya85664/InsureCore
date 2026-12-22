import { z } from "zod";
import { fail } from "./engine.mjs";
import { valid, provider, digest } from "./signed.mjs";
const id = z.number().int().positive().max(2147483647);
export function webhook(api, pool) {
  api.post("/webhook", async (req, res) => {
    if (!valid(req.body, req.headers)) fail(403, "Invalid event signature");
    const b = z
      .strictObject({
        claim: id,
        amount: id,
        receipt: z.uuid(),
        reference: z.uuid(),
      })
      .parse(req.body);
    const r = await pool.query(
      "insert into confirmations(claim,receipt) select claim,$4 from payments where claim=$1 and amount=$2 and receipt=$3 on conflict(claim) do nothing returning claim",
      [b.claim, b.amount, b.reference, b.receipt],
    );
    if (
      !r.rowCount &&
      !(
        await pool.query(
          "select 1 from confirmations x join payments p using(claim) where x.claim=$1 and x.receipt=$2 and p.amount=$3 and p.receipt=$4",
          [b.claim, b.receipt, b.amount, b.reference],
        )
      ).rowCount
    )
      fail(409, "Event mismatch");
    res.json({ ok: true, replayed: !r.rowCount });
  });
}
export async function evidence(row) {
  const text =
    row.content ??
    (await provider({ kind: "read", key: "archive:" + row.id })).content;
  if (typeof text !== "string" || digest(text) !== row.digest)
    fail(503, "Evidence unavailable");
  return text;
}
export function advisory(api, pool) {
  const gate = (req, role) => {
    if (req.user.role !== role) fail(403, "Role denied");
  };
  api.get("/operations", async (req, res) => {
    gate(req, "admin");
    const rows = async (sql) => (await pool.query(sql)).rows;
    res.json({
      jobs: await rows(
        "select kind,status,count(*) as total from deliveries group by kind,status order by kind,status",
      ),
      failed: await rows(
        "select id,kind,attempts from deliveries where status='failed' order by id limit 20",
      ),
      risk: await rows(
        "select cause,count(*) as volume,count(*) filter(where loss>insured) as excess,count(*) filter(where loss>=500000) as large, round(avg(100.0*loss/insured),1) as ratio from claims c join policies p on p.id=c.policy group by cause",
      ),
      receipts: await rows(
        "select claim,receipt,confirmed from confirmations order by confirmed desc limit 10",
      ),
    });
  });
  api.post("/recover", async (req, res) => {
    gate(req, "admin");
    const r = await pool.query(
      "with retry as (update deliveries set status='queued',due=now(),attempts=0 where id=$1 and status='failed' returning id) insert into recovery(delivery,actor) select id,$2 from retry",
      [id.parse(req.body.id), req.user.handle],
    );
    if (!r.rowCount) fail(409, "Only failed jobs can be retried");
    res.json({ ok: true });
  });
  api.post("/assist", async (req, res) => {
    gate(req, "claims");
    const claim = id.parse(req.body.id);
    const record = (
      await pool.query(
        "select c.cause,c.loss,c.payout,c.status,p.plan,p.insured,p.version from claims c join policies p on c.policy=p.id where c.id=$1 and c.reviewer=$2 and c.status='review'",
        [claim, req.user.handle],
      )
    ).rows[0];
    if (!record) fail(404, "Assigned review required");
    const docs = (
      await pool.query(
        "select id,content,digest from documents where claim=$1 order by id desc limit 3",
        [claim],
      )
    ).rows;
    if (!docs.length) fail(409, "Evidence required");
    const texts = await Promise.all(docs.map(evidence));
    let classification;
    try {
      const response = await fetch(process.env.ENGINE + "/classify", {
        method: "POST",
        headers: {
          authorization: "Bearer " + process.env.ENGINE_KEY,
          "content-type": "application/json",
        },
        body: JSON.stringify({ texts }),
        signal: AbortSignal.timeout(3000),
      });
      if (response.ok)
        classification = z
          .enum(["repair", "theft", "unclear"])
          .parse((await response.json()).topic);
    } catch {}
    if (!classification) fail(503, "Review assistant unavailable");
    const checks = [
      "Compare incident date and original evidence with the policy period.",
    ];
    if (record.loss > record.insured)
      checks.push("Claimed loss exceeds the policy limit. Check the cap.");
    if (record.loss >= 500000)
      checks.push("Large loss. Request a second review.");
    if (
      classification === "unclear" ||
      classification !== (record.cause === "collision" ? "repair" : "theft")
    )
      checks.push(
        "Confirm that the document topic matches the reported event.",
      );
    const suggestion = {
      claim,
      topic: classification,
      checks,
      sources: docs
        .map((d) => "Document #" + d.id)
        .concat([record.plan + " / " + record.version]),
      model: "topic-nb-1",
    };
    const r = await pool.query(
      "insert into reviews(claim,actor,suggestion) select id,$2,$3 from claims where id=$1 and status='review' and reviewer=$2 returning id",
      [claim, req.user.handle, suggestion],
    );
    if (!r.rowCount) fail(409, "Claim changed");
    res.json({ ...suggestion, id: r.rows[0].id });
  });
  api.post("/feedback", async (req, res) => {
    gate(req, "claims");
    const b = z
      .strictObject({ id, disposition: z.enum(["acknowledged", "dismissed"]) })
      .parse(req.body);
    const r = await pool.query(
      "update reviews set disposition=$1 where id=$2 and actor=$3 and disposition is null returning id",
      [b.disposition, b.id, req.user.handle],
    );
    if (!r.rowCount) fail(409, "Review unavailable");
    res.json({ ok: true });
  });
}
