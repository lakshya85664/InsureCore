import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
type Call = (path: string, body?: object) => Promise<any>;
type Review = {
  id: number;
  topic: string;
  checks: string[];
  sources: string[];
};
export function Assistant({ call, claim }: { call: Call; claim: number }) {
  const [review, set] = useState<Review | null>(null),
    [message, update] = useState(""),
    [busy, wait] = useState(false);
  async function handle(disposition?: string) {
    wait(true);
    update("");
    try {
      if (disposition) {
        await call("feedback", { id: review?.id, disposition });
        set(null);
        update("Feedback saved. Claim unchanged.");
      } else set(await call("assist", { id: claim }));
    } catch (e) {
      update((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="assistant">
      <button
        data-testid={"assist-" + claim}
        disabled={busy}
        onClick={() => handle()}
      >
        Review assistant
      </button>
      {message && <p>{message}</p>}
      {review && (
        <dialog
          aria-label="Review assistant"
          ref={(e) => {
            if (e && !e.open) e.showModal();
          }}
          onCancel={() => set(null)}
        >
          <article>
            <small>Advisory only · Claim #{claim}</small>
            <h2>Evidence topic · {review.topic}</h2>
            {review.checks.map((c) => (
              <p key={c}>{c}</p>
            ))}
            <b>Sources</b>
            <p>{review.sources.join(" • ")}</p>
            <p>
              Feedback records your review. Approval and settlement remain
              separate.
            </p>
            {message && <p role="alert">{message}</p>}
            <div className="actions">
              <button disabled={busy} onClick={() => handle("dismissed")}>
                Dismiss
              </button>
              <button disabled={busy} onClick={() => handle("acknowledged")}>
                Acknowledge
              </button>
            </div>
          </article>
        </dialog>
      )}
    </div>
  );
}
type Ops = {
  risk: {
    cause: string;
    volume: string;
    ratio: string;
    large: string;
    excess: string;
  }[];
  jobs: { kind: string; status: string; total: string }[];
  failed: { id: string; kind: string }[];
  receipts: { claim: number; receipt: string }[];
};
export function Operations({ call }: { call: Call }) {
  const { data, error, refetch } = useQuery<Ops>({
    queryKey: ["operations"],
    queryFn: () => call("operations"),
    refetchInterval: 15000,
    retry: false,
  });
  const [message, set] = useState("");
  if (error)
    return (
      <button onClick={() => refetch()}>Operations unavailable · Retry</button>
    );
  if (!data) return <p>Loading operations…</p>;
  return (
    <div data-testid="operations">
      <header>
        <h2>Risk indicators</h2>
        <button onClick={() => refetch()}>Update metrics</button>
      </header>
      <p>
        Average reported loss as a percentage of insured value. A large loss
        starts at ₹5 lakh.
      </p>
      <div className="stats">
        {data.risk.map((r) => (
          <article key={r.cause}>
            <small>
              {r.cause} · {r.volume} claims
            </small>
            <strong>{r.ratio}%</strong>
            <progress max="100" value={Math.min(100, Number(r.ratio))} />
            <p>
              {r.excess} over limit · {r.large} large
            </p>
          </article>
        ))}
      </div>
      <h2>Sandbox deliveries</h2>
      <div className="jobs">
        {data.jobs.map((j) => (
          <span
            key={j.kind + j.status}
            className={
              "badge " +
              (j.status === "done"
                ? "active"
                : j.status === "failed"
                  ? "declined"
                  : "")
            }
          >
            {j.kind} · {j.total} {j.status}
          </span>
        ))}
      </div>
      {data.failed.map((j) => (
        <button
          key={j.id}
          onClick={async () => {
            try {
              await call("recover", { id: Number(j.id) });
              set("Retry queued");
              await refetch();
            } catch (e) {
              set((e as Error).message);
            }
          }}
        >
          Retry {j.kind} #{j.id}
        </button>
      ))}
      <p>{message}</p>
      <h2>Confirmed payments</h2>
      {data.receipts.length === 0 && <p>No new confirmations yet.</p>}
      {data.receipts.map((r) => (
        <p key={r.claim}>
          Claim #{r.claim} · {r.receipt}
        </p>
      ))}
      <hr />
    </div>
  );
}
