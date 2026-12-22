"use client";
import { Assistant, Operations } from "./tools";
import { useState, FormEvent } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { z } from "zod";
import Status from "./status";
type RecordRow = {
  id: number;
  owner: string;
  status: string;
  plan?: string;
  insured?: number;
  premium?: string;
  ends?: string;
  nominee?: string;
  policy?: number;
  incident?: string;
  cause?: string;
  loss?: number;
  payout?: number;
  docs?: number[];
  reason?: string;
};
type Desk = {
  user: { handle: string; role: string };
  policies: RecordRow[];
  claims: RecordRow[];
  report: { status: string; volume: string; hours: string; flagged: string }[];
  audit: { actor: string; action: string; ref: number; recorded: string }[];
};
const client = new QueryClient();
const money = (x: number | string = 0) =>
  "₹" + Number(x).toLocaleString("en-IN");
async function request(path: string, body?: object) {
  const r = await fetch(
    "/api/v1/" + path,
    body
      ? {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-InsureCore": "1",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (r.status === 401 && path.startsWith("desk")) return null;
  const data = await r.json().catch(() => ({ error: "Gateway unavailable" }));
  if (!r.ok) throw Error(data.error);
  return data;
}
export default function Page() {
  return (
    <QueryClientProvider client={client}>
      <Workspace />
    </QueryClientProvider>
  );
}
const brand = (
  <strong className="brand">
    <svg width="34" height="38" viewBox="0 0 34 38" fill="none">
      <path d="M17 2L32 8V17Q32 29 17 36Q2 29 2 17V8Z" fill="#61e1bb" />
      <path d="M10 18L15 23L25 12" stroke="#102e34" strokeWidth="4" />
    </svg>
    InsureCore
  </strong>
);
function Workspace() {
  const [page, setPage] = useState(1),
    [tab, setTab] = useState("Overview"),
    [term, search] = useState(""),
    [modal, open] = useState(""),
    [id, choose] = useState(0),
    [msg, notify] = useState(""),
    [busy, wait] = useState(false),
    [doc, read] = useState("");
  const {
    data: d,
    isPending,
    error,
    refetch,
  } = useQuery<Desk | null>({
    queryKey: ["desk", page],
    queryFn: () => request("desk?page=" + page),
    retry: false,
  });
  const role = d?.user.role;
  function change(name: string) {
    setTab(name);
    setPage(1);
    search("");
    notify("");
  }
  function show(action: string, n = 0) {
    choose(n);
    open(action);
    notify("");
  }
  async function run(fn: () => Promise<void>) {
    wait(true);
    notify("");
    try {
      await fn();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    await run(async () => {
      const b: any = Object.fromEntries(form);
      if (!d) {
        await request("login", b);
        await refetch();
        return;
      }
      if (id) b.id = id;
      if (modal === "quote") {
        b.insured = z.coerce
          .number()
          .int()
          .min(50000)
          .max(2000000)
          .parse(b.insured);
        if (role === "holder") b.owner = d.user.handle;
      }
      if (modal === "file") b.loss = Number(b.loss);
      if (modal === "upload") {
        const file = form.get("attachment") as File;
        if (file.size > 12000 || !file.name.toLowerCase().endsWith(".txt"))
          throw Error("Choose a text file up to 12 KB");
        b.content = await file.text();
        delete b.attachment;
      }
      const result = await request("actions", { action: modal, ...b });
      if (modal === "quote") change("Policies");
      if (modal === "file") change("Claims");
      open("");
      notify("Saved · #" + result.id);
      await refetch();
    });
  }
  const feedback = msg && (
    <p
      data-testid="feedback"
      role={msg.startsWith("Saved") ? "status" : "alert"}
    >
      {msg}
    </p>
  );
  if (isPending) return <main>Loading workspace…</main>;
  if (error)
    return (
      <main>
        Connection unavailable. <button onClick={() => refetch()}>Retry</button>
      </main>
    );
  if (!d)
    return (
      <section className="login">
        <div>
          {brand}
          <small>MOTOR INSURANCE / SANDBOX</small>
          <h1>
            From first quote
            <br />
            to final claim.
          </h1>
          <p>One workspace for your motor cover.</p>
        </div>
        <form onSubmit={submit}>
          <h2>Sign in</h2>
          <p>Use your synthetic account.</p>
          <label>
            Account
            <input name="handle" required autoComplete="username" />
          </label>
          <label>
            Password
            <input
              type="password"
              name="password"
              required
              autoComplete="current-password"
            />
          </label>
          {feedback}
          <button disabled={busy}>Sign in</button>
        </form>
      </section>
    );
  const holder = role === "holder",
    admin = role === "admin";
  const tabs = [
    "Overview",
    ...(["holder", "agent", "underwriter", "admin"].includes(role!)
      ? ["Policies"]
      : []),
    ...(["holder", "claims", "finance", "admin"].includes(role!)
      ? ["Claims"]
      : []),
    ...(admin ? ["Reports"] : []),
  ];
  const rows =
    tab === "Policies"
      ? d.policies
      : tab === "Claims"
        ? d.claims
        : [...d.claims, ...d.policies];
  const filtered = rows.filter((r) =>
    [r.status, r.owner, r.plan, r.cause, "#" + r.id]
      .join(" ")
      .includes(term.toLowerCase()),
  );
  const btn = (a: string, n: number, label = a) => (
    <button key={a} data-testid={a + "-" + n} onClick={() => show(a, n)}>
      {label}
    </button>
  );
  return (
    <div className="shell">
      <aside>
        {brand}
        <nav>
          {tabs.map((t, i) => (
            <button key={t} aria-current={t === tab} onClick={() => change(t)}>
              <span>{["◫", "◇", "◎", "▥"][i]}</span>
              {t}
            </button>
          ))}
        </nav>
        <footer>
          <small>SESSION · {role}</small>
          <b>{d.user.handle}</b>
          <button
            onClick={() =>
              run(async () => {
                await request("logout", {});
                change("Overview");
                client.clear();
                location.reload();
              })
            }
          >
            Sign out
          </button>
        </footer>
      </aside>
      <main>
        <header>
          <div>
            <small>WORKSPACE / MOTOR</small>
            <h1>{tab}</h1>
          </div>
          {(holder || role === "agent") && btn("quote", 0, "+ New quote")}
        </header>
        {tab === "Overview" && (
          <section className="stats">
            {[
              [
                "Active policies",
                d.policies.filter((p) => p.status === "active").length,
              ],
              [
                "Open claims",
                d.claims.filter(
                  (c) => !["settled", "declined"].includes(c.status),
                ).length,
              ],
              [
                "Quoted",
                d.policies.filter((p) => p.status === "quoted").length,
              ],
              [
                "Settled",
                money(
                  d.claims.reduce(
                    (s, c) => s + (c.status === "settled" ? c.payout! : 0),
                    0,
                  ),
                ),
              ],
            ]
              .filter((_, i) => tabs.includes(i % 2 ? "Claims" : "Policies"))
              .map(([label, value]) => (
                <article key={label}>
                  <small>{label}</small>
                  <strong>{value}</strong>
                  <p>On this page</p>
                </article>
              ))}
          </section>
        )}
        {!modal && feedback}
        {tab === "Reports" ? (
          <section className="panel">
            <Operations call={request} />
            <h2>Claims by status</h2>
            {d.report.map((r) => (
              <p key={r.status}>
                {r.status} · {r.volume} claims · {r.hours ?? "—"} mean hours to
                close · {r.flagged} losses ≥ ₹5 lakh
              </p>
            ))}
            <h2>Audit trail</h2>
            {d.audit.map((a, i) => (
              <p key={i}>
                {a.recorded} · {a.actor} · {a.action} #{a.ref}
              </p>
            ))}
          </section>
        ) : (
          <section className="panel">
            <header>
              <h2>{tab === "Overview" ? "Your records" : tab + " register"}</h2>
              <input
                aria-label="Search records"
                placeholder="Search this page…"
                value={term}
                onChange={(e) => search(e.target.value)}
              />
            </header>
            {!filtered.length && (
              <div className="empty">
                <b>No matching records</b>
                <p>
                  {holder
                    ? "Start with a quote or change your search."
                    : "Refresh to check for new work."}
                </p>
              </div>
            )}
            {filtered.map((r) => (
              <div
                className="row"
                key={(r.plan ? "p" : "c") + r.id}
                data-testid={(r.plan ? "policy-" : "claim-") + r.id}
              >
                <div>
                  <b>
                    {r.plan ? "Policy" : "Claim"} #{r.id} · {r.plan || r.cause}
                  </b>
                  <p>
                    {r.owner} ·{" "}
                    {r.plan
                      ? "Ends " + r.ends
                      : "Policy #" + r.policy + " · " + r.incident}
                  </p>
                  {r.nominee && <p>Nominee · {r.nominee}</p>}
                  {r.reason && <p>{r.reason}</p>}
                </div>
                <div>
                  <b>{money(r.insured ?? r.loss)}</b>
                  <p>
                    {r.plan
                      ? "Premium " + money(r.premium)
                      : "Eligible " + money(r.payout)}
                  </p>
                </div>
                <Status value={r.status} />
                <div className="actions">
                  {role === "underwriter" &&
                    r.plan &&
                    (r.status === "quoted"
                      ? btn("issue", r.id)
                      : btn("renew", r.id))}
                  {holder && r.status === "active" && (
                    <>
                      {btn("endorse", r.id)}
                      {btn("file", r.id, "File claim")}
                    </>
                  )}
                  {holder &&
                    ["filed", "appealed", "declined"].includes(r.status) &&
                    btn("upload", r.id)}
                  {holder && r.status === "declined" && btn("appeal", r.id)}
                  {(holder || role === "claims") &&
                    r.docs?.map((n) => (
                      <button
                        key={n}
                        onClick={() =>
                          run(async () => {
                            read((await request("documents/" + n)).content);
                            show("evidence", r.id);
                          })
                        }
                      >
                        Doc {n}
                      </button>
                    ))}
                  {role === "claims" &&
                    ["filed", "appealed"].includes(r.status) &&
                    btn("assign", r.id)}
                  {role === "claims" && r.status === "review" && (
                    <>
                      <Assistant call={request} claim={r.id} />
                      {btn("approve", r.id)}
                      {btn("decline", r.id)}
                    </>
                  )}
                  {role === "finance" &&
                    r.status === "approved" &&
                    btn("settle", r.id)}
                </div>
              </div>
            ))}
          </section>
        )}
        <div className="pager">
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>{" "}
          Page {page}{" "}
          <button
            disabled={
              Math.max(d.policies.length, d.claims.length, d.audit.length) < 20
            }
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
          <button onClick={() => refetch()}>Refresh</button>
        </div>
      </main>
      {modal && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => show("")}
        >
          <form onSubmit={submit}>
            <h2>
              {modal} {id ? "#" + id : ""}
            </h2>
            {modal === "quote" && (
              <>
                {!holder && (
                  <label>
                    Customer
                    <select name="owner">
                      <option>maya</option>
                      <option>arun</option>
                    </select>
                  </label>
                )}
                <label>
                  Motor plan
                  <select name="plan">
                    <option value="plus">
                      Plus · collision & theft · 2.5%
                    </option>
                    <option value="essential">
                      Essential · collision · 1.8%
                    </option>
                  </select>
                </label>
                <label>
                  Sum insured (₹)
                  <input
                    type="number"
                    name="insured"
                    defaultValue={500000}
                    min={50000}
                    max={2000000}
                    required
                  />
                </label>
                <p>
                  365 days from issue. Deductible ₹1,000 for Plus or ₹2,500 for
                  Essential. Wear excluded.
                </p>
              </>
            )}
            {modal === "file" && (
              <>
                <label>
                  Incident date
                  <input name="incident" type="date" required />
                </label>
                <label>
                  Cause
                  <select name="cause">
                    <option>collision</option>
                    <option>theft</option>
                  </select>
                </label>
                <label>
                  Loss (₹)
                  <input
                    name="loss"
                    type="number"
                    min="1"
                    max="10000000"
                    required
                  />
                </label>
              </>
            )}
            {modal === "upload" && (
              <label>
                Synthetic evidence (.txt, 12 KB)
                <input type="file" name="attachment" accept=".txt" required />
              </label>
            )}
            {modal === "endorse" && (
              <label>
                Nominee
                <input name="nominee" minLength={2} maxLength={70} required />
              </label>
            )}
            {["approve", "decline", "appeal"].includes(modal) && (
              <label>
                Reason
                <textarea
                  name="reason"
                  minLength={5}
                  maxLength={500}
                  required
                />
              </label>
            )}
            {modal === "evidence" ? (
              <pre>{doc}</pre>
            ) : (
              <p>Confirm this sandbox action?</p>
            )}
            {feedback}
            <div className="actions">
              <button type="button" onClick={() => show("")}>
                Cancel
              </button>
              {modal !== "evidence" && <button disabled={busy}>Confirm</button>}
            </div>
          </form>
        </dialog>
      )}
    </div>
  );
}
