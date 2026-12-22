export function fail(status, message) {
  throw Object.assign(new Error(message), { safe: status });
}
export async function rate(input, send = fetch) {
  for (let i = 0; i < 2; i++) {
    try {
      const res = await send(process.env.ENGINE + "/rate", {
        method: "POST",
        headers: {
          authorization: "Bearer " + process.env.ENGINE_KEY,
          "content-type": "application/json",
        },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(2500),
      });
      if (res.status === 422)
        fail(422, "Check incident date, coverage and deductible");
      if (res.ok) {
        const r = await res.json();
        if (
          r.version === "motor-1" &&
          /^\d+\.\d{2}$/.test(r.premium) &&
          Number.isInteger(r.payout) &&
          r.payout >= 0 &&
          r.payout <= input.limit
        )
          return r;
      }
    } catch (e) {
      if (e.safe) throw e;
    }
  }
  fail(503, "Rating service unavailable. Retry later.");
}
