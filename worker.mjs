import pg from "pg";
import { provider } from "./signed.mjs";
import { setTimeout as sleep } from "node:timers/promises";
import { writeFileSync } from "node:fs";
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 3000,
  statement_timeout: 7000,
});
pool.on("error", () => console.warn("Worker disconnected"));
let stop = false;
process.on("SIGTERM", () => (stop = true));
while (!stop) {
  let db;
  try {
    db = await pool.connect();
    await db.query("begin");
    const one = async (sql, ...args) => (await db.query(sql, args)).rows[0];
    const job = await one(
      "select * from deliveries where status='queued' and due<=now() order by due,id limit 1 for update skip locked",
    );
    if (job) {
      const { kind, ref, id } = job;
      const data = await one(
        {
          archive: "select content from documents where id=$1",
          payment:
            "select claim,amount,receipt as reference from payments where claim=$1",
          email: notice(),
          sms: notice(),
        }[kind],
        ref,
      );
      let result;
      try {
        result = await provider({ kind, key: kind + ":" + ref, ...data });
      } catch {}
      if (result?.receipt) {
        if (kind === "archive")
          await one("update documents set content=null where id=$1", ref);
        await one(
          "update deliveries set status='done',receipt=$2,attempts=attempts+1 where id=$1",
          id,
          result.receipt,
        );
      } else
        await one(
          "update deliveries set attempts=attempts+1,status=case when attempts>=4 then 'failed' else 'queued' end,due=now()+interval '2 seconds'*power(2,attempts) where id=$1",
          id,
        );
    }
    await db.query("commit");
    writeFileSync("/tmp/heartbeat", String(Date.now()));
    if (!job) await sleep(350);
  } catch {
    await db?.query("rollback").catch(() => {});
    console.warn("Worker retry");
    await sleep(1200);
  } finally {
    db?.release();
  }
}
await pool.end();
function notice() {
  return "select a.action,a.ref,case when a.action in ('quote','issue','renew','endorse') then p.owner else cp.owner end as recipient from audit a left join policies p on p.id=a.ref left join claims c on c.id=a.ref left join policies cp on cp.id=c.policy where a.seq=$1";
}
