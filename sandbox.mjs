import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import {
  randomUUID,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { digest, valid, sign } from "./signed.mjs";
const db = new DatabaseSync(process.env.STORE + "/sandbox.db");
db.exec(
  "create table if not exists ledger(k text primary key, fingerprint text, receipt text, payload blob)",
);
const key = Buffer.from(process.env.ARCHIVE_KEY, "hex");
function seal(k, s) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(k));
  return Buffer.concat([iv, c.update(s), c.final(), c.getAuthTag()]);
}
function open(k, v) {
  const d = createDecipheriv("aes-256-gcm", key, v.slice(0, 12));
  d.setAAD(Buffer.from(k));
  d.setAuthTag(v.slice(-16));
  return Buffer.concat([d.update(v.slice(12, -16)), d.final()]).toString();
}
createServer(async (req, res) => {
  function reply(status, data) {
    res.writeHead(status, {
      "content-type": "application/json",
      ...sign(data),
    });
    res.end(JSON.stringify(data));
  }
  if (req.url === "/health") return reply(200, { ok: true });
  try {
    if (req.method !== "POST" || req.url !== "/execute") return reply(404, {});
    let raw = "";
    req.setEncoding("utf8");
    for await (const part of req) {
      raw += part;
      if (raw.length > 90000) return reply(413, {});
    }
    const b = JSON.parse(raw);
    if (!valid(b, req.headers)) return reply(403, {});
    const { kind, key: k } = b,
      base = { ok: true, key: k, kind };
    if (kind === "identity")
      return reply(200, {
        ...base,
        verified: ["maya", "arun"].includes(b.owner),
      });
    const old = db.prepare("select * from ledger where k=?").get(k);
    if (kind === "read")
      return old && k.startsWith("archive:")
        ? reply(200, {
            ...base,
            content: JSON.parse(open(k, old.payload)).content,
          })
        : reply(404, {});
    if (
      !["payment", "archive", "email", "sms"].includes(kind) ||
      !k.startsWith(kind + ":")
    )
      return reply(400, {});
    if (
      kind === "payment" &&
      (!Number.isSafeInteger(b.amount) || b.amount <= 0)
    )
      return reply(422, {});
    const hash = digest(raw);
    if (old && hash !== old.fingerprint) return reply(409, {});
    const receipt = old?.receipt ?? randomUUID();
    if (!old)
      db.prepare("insert into ledger values(?,?,?,?)").run(
        k,
        hash,
        receipt,
        seal(k, raw),
      );
    const result = { ...base, receipt };
    if (kind === "payment") {
      const event = {
        claim: b.claim,
        amount: b.amount,
        receipt,
        reference: b.reference,
      };
      const response = await fetch(process.env.CALLBACK + "/api/v1/webhook", {
        method: "POST",
        headers: {
          ...sign(event),
          "x-insurecore": "1",
          "content-type": "application/json",
        },
        body: JSON.stringify(event),
        signal: AbortSignal.timeout(1200),
      });
      if (!response.ok) return reply(503, {});
    }
    reply(200, result);
  } catch {
    reply(503, {});
  }
}).listen(4300);
