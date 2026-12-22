import { createHmac, timingSafeEqual, createHash } from "node:crypto";
import { fail } from "./engine.mjs";
export const digest = (s) => createHash("sha256").update(s).digest("hex");
export function sign(body, time = Date.now()) {
  return {
    "x-time": String(time),
    "x-sign": createHmac("sha256", process.env.SIGN_KEY)
      .update(time + "." + JSON.stringify(body))
      .digest("hex"),
  };
}
export function valid(body, h) {
  const stamp = h["x-time"],
    value = h["x-sign"];
  return (
    /^\d{13}$/.test(stamp) &&
    Math.abs(Date.now() - Number(stamp)) < 60000 &&
    /^[0-9a-f]{64}$/.test(value) &&
    timingSafeEqual(
      Buffer.from(value),
      Buffer.from(sign(body, stamp)["x-sign"]),
    )
  );
}
export async function provider(body, send = fetch) {
  for (let i = 0; i < 2; i++)
    try {
      const r = await send(process.env.PROVIDER + "/execute", {
        method: "POST",
        headers: { ...sign(body), "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(2000),
      });
      if (r.ok) {
        const data = await r.json();
        if (
          valid(data, Object.fromEntries(r.headers)) &&
          data.key === body.key &&
          data.kind === body.kind &&
          data.ok === true
        )
          return data;
      }
    } catch {}
  fail(503, "Sandbox unavailable. Retry later.");
}
