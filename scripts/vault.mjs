import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
} from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
export function pack(key, pg, objects, manifest) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = JSON.stringify({
    pg: pg.toString("base64"),
    objects: objects.toString("base64"),
    manifest,
  });
  cipher.setAAD(Buffer.from("IC12-v1"));
  return Buffer.concat([
    iv,
    cipher.update(data),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}
export function unpack(key, raw) {
  const d = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
  d.setAAD(Buffer.from("IC12-v1"));
  d.setAuthTag(raw.subarray(-16));
  const o = JSON.parse(
    Buffer.concat([d.update(raw.subarray(12, -16)), d.final()]).toString(),
  );
  return {
    pg: Buffer.from(o.pg, "base64"),
    objects: Buffer.from(o.objects, "base64"),
    manifest: o.manifest,
  };
}
export function inspectStore(bytes, archiveKey, manifest) {
  const dir = mkdtempSync(join(tmpdir(), "ic12-"));
  let db;
  try {
    const file = join(dir, "restore.db");
    writeFileSync(file, bytes, { mode: 0o600 });
    db = new DatabaseSync(file, { readOnly: true });
    assert.equal(
      db.prepare("pragma integrity_check").get().integrity_check,
      "ok",
    );
    const rows = db.prepare("select * from ledger").all();
    const seen = new Map();
    for (const { k, payload, receipt, fingerprint } of rows) {
      const v = Buffer.from(payload);
      const d = createDecipheriv("aes-256-gcm", archiveKey, v.subarray(0, 12));
      d.setAAD(Buffer.from(k));
      d.setAuthTag(v.subarray(-16));
      const raw = Buffer.concat([d.update(v.subarray(12, -16)), d.final()]);
      assert.equal(createHash("sha256").update(raw).digest("hex"), fingerprint);
      const data = JSON.parse(raw);
      assert.equal(data.key, k);
      seen.set(k, { data, receipt });
    }
    for (const [id, digest] of manifest.archives)
      assert.equal(
        createHash("sha256")
          .update(seen.get("archive:" + id).data.content)
          .digest("hex"),
        digest,
      );
    for (const [claim, receipt, amount] of manifest.confirmed) {
      const payment = seen.get("payment:" + claim);
      assert.equal(payment.receipt, receipt);
      assert.equal(payment.data.amount, amount);
    }
    return rows.length;
  } finally {
    db?.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
