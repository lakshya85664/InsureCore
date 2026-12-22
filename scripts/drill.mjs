import { spawnSync } from "node:child_process";
import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  appendFileSync,
} from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import { parseEnv } from "node:util";
import assert from "node:assert/strict";
import { pack, unpack, inspectStore } from "./vault.mjs";
const dir = "evidence/batch03",
  store = "private-backups",
  summary = dir + "/summary.txt";
mkdirSync(dir, { recursive: true });
mkdirSync(store, { recursive: true });
const env = parseEnv(readFileSync(".env", "utf8"));
const file = process.argv[2];
const source = readFileSync("scripts/manifest.sql", "utf8");
const tag = randomBytes(8).toString("hex"),
  scratch = "ic12_restore_" + tag;
function dc(args, input) {
  const result = spawnSync(
    "docker",
    ["compose", "-p", "insurecore12", "-f", "compose.yaml", ...args],
    {
      input,
      env: { ...process.env, ...env },
      maxBuffer: 128 * 1024 * 1024,
      timeout: 180000,
    },
  );
  if (result.status !== 0)
    throw Error(
      "Compose " +
        args.slice(0, 4).join(" ") +
        " failed. " +
        (result.error?.message || result.stderr?.toString().slice(-600)),
    );
  return result.stdout;
}
const pg = (args, input) => dc(["exec", "-T", "postgres", ...args], input);
const query = (sql, db = "insurecore") =>
  pg(
    ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-U", "ic", "-d", db],
    Buffer.from(sql),
  )
    .toString()
    .trim();
const manifest = (db) => JSON.parse(query(source, db));
function pass(name, info = "") {
  const line = "PASS " + name + " " + info;
  console.log(line);
  appendFileSync(summary, line + "\n");
}
function snapshot() {
  let data;
  const keyPath = store + "/recovery.key";
  if (!existsSync(keyPath))
    writeFileSync(keyPath, randomBytes(32), { flag: "wx", mode: 0o600 });
  const key = readFileSync(keyPath);
  assert.equal(key.length, 32);
  const output = store + "/ic12-" + tag + ".enc";
  try {
    console.log(
      "Briefly stopping only InsureCore worker and API for a consistent snapshot",
    );
    dc(["stop", "-t", "20", "worker"]);
    dc(["stop", "-t", "20", "api"]);
    const before = manifest();
    const dump = pg(["pg_dump", "-Fc", "-U", "ic", "-d", "insurecore"]);
    assert.equal(dump.subarray(0, 5).toString(), "PGDMP");
    pg(["pg_restore", "-l"], dump);
    const script = `const fs=require('node:fs'),db=new(require('node:sqlite').DatabaseSync)('/store/sandbox.db');const path='/tmp/${tag}.db';db.exec("vacuum into '"+path+"'");db.close();process.stdout.write(fs.readFileSync(path));fs.unlinkSync(path)`;
    const sqlite = dc(["exec", "-T", "sandbox", "node", "-e", script]);
    data = pack(key, dump, sqlite, before);
    writeFileSync(output, data, { flag: "wx", mode: 0o600 });
  } finally {
    dc([
      "up",
      "-d",
      "--no-build",
      "--pull",
      "never",
      "--wait",
      "--wait-timeout",
      "120",
      "api",
      "worker",
    ]);
  }
  pass("encrypted_snapshot", createHash("sha256").update(data).digest("hex"));
  console.log("Private snapshot saved to " + output);
  return output;
}
function restore(path) {
  const raw = readFileSync(path),
    key = readFileSync(store + "/recovery.key");
  const { pg: dump, objects, manifest: expected } = unpack(key, raw);
  raw[14] ^= 1;
  assert.throws(() => unpack(key, raw));
  pass("tamper_rejected");
  const n = inspectStore(
    objects,
    Buffer.from(env.ARCHIVE_KEY, "hex"),
    expected,
  );
  pass("sqlite_restore", n + " authenticated objects");
  pg(["createdb", "-U", "ic", "-T", "template0", scratch]);
  try {
    pg(
      [
        "pg_restore",
        "-U",
        "ic",
        "-d",
        scratch,
        "--exit-on-error",
        "--no-owner",
        "--no-privileges",
      ],
      dump,
    );
    const actual = manifest(scratch);
    for (const field of [
      "counts",
      "auditHash",
      "ledger",
      "archives",
      "confirmed",
      "badPayments",
      "badApprovals",
      "missingEvidence",
      "failed",
    ])
      assert.deepEqual(actual[field], expected[field], field + " mismatch");
    pass("postgres_restore", JSON.stringify(actual.counts));
    for (const name of [
      "badPayments",
      "badApprovals",
      "missingEvidence",
      "failed",
    ])
      assert.equal(actual[name], 0, name);
    pass("integrity_checks", "ledger and audit digest match");
  } finally {
    pg(["dropdb", "-U", "ic", scratch]);
  }
}
async function main() {
  if (file) {
    restore(file);
    return;
  }
  writeFileSync(
    summary,
    "InsureCore Batch 03 operations " + new Date().toISOString() + "\n",
  );
  const running = dc(["ps", "--status", "running", "--services"])
    .toString()
    .trim()
    .split(/\s+/);
  for (const name of [
    "api",
    "worker",
    "analytics",
    "web",
    "sandbox",
    "postgres",
    "redis",
  ])
    assert(running.includes(name), "Start " + name);
  pass("seven_services");
  const snap = snapshot();
  restore(snap);
  const state = manifest();
  assert.equal(state.aged, 0, "Overdue deliveries");
  writeFileSync(
    dir + "/metrics.json",
    JSON.stringify(
      {
        captured: new Date().toISOString(),
        counts: state.counts,
        failed: state.failed,
        overdue: state.aged,
        auditDigest: state.auditHash,
      },
      null,
      2,
    ),
  );
  const plan = query(
    "begin;set local enable_seqscan=off;explain (analyze,buffers) select id from claims where policy=1 order by id desc limit 20;rollback;explain (analyze,buffers) select id from claims where policy=1 order by id desc limit 20;",
  );
  writeFileSync(dir + "/plans.txt", plan);
  pass("metrics_and_plans");
  try {
    dc(["stop", "analytics"]);
    const probe = `fetch('http://127.0.0.1:4200/ready').then(r=>{if(r.status!==503)process.exit(1)})`;
    dc(["exec", "-T", "api", "node", "-e", probe]);
    pass("analytics_outage", "503");
  } finally {
    dc([
      "up",
      "-d",
      "--no-build",
      "--pull",
      "never",
      "--wait",
      "--wait-timeout",
      "150",
      "analytics",
    ]);
  }
  dc([
    "up",
    "-d",
    "--no-build",
    "--pull",
    "never",
    "--wait",
    "--wait-timeout",
    "180",
  ]);
  dc([
    "exec",
    "-T",
    "api",
    "node",
    "-e",
    "fetch('http://127.0.0.1:4200/ready').then(r=>{if(!r.ok)process.exit(1)})",
  ]);
  writeFileSync(dir + "/services.txt", dc(["ps"]));
  pass("recovery", "all services healthy");
  console.log("BATCH 03 LOCAL PASS");
}
main().catch((e) => {
  appendFileSync(summary, "FAIL " + e.message.slice(0, 220) + "\n");
  console.error(e.message);
  process.exitCode = 1;
});
