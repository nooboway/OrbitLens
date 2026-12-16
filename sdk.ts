import { event, type Event } from "./schema.ts";
export type Observation = Event["observation"];
export type Options = {
  url?: string;
  token?: string;
  timeout?: number;
  onError?: (message: string) => void;
};
export function observer(
  trace: string = crypto.randomUUID(),
  protocol: Event["protocol"] = "x402",
  options: Options = {},
) {
  const start = performance.now();
  const emit = async (observation: Observation) => {
    const data = event.safeParse({
      id: crypto.randomUUID(),
      trace,
      protocol,
      at: new Date().toISOString(),
      observation,
    });
    const error = (reason: string) => {
      try {
        options.onError?.(reason);
      } catch {}
      return { ok: false, reason, trace };
    };
    if (!data.success) return error("invalid observation");
    const body = JSON.stringify(data.data);
    const token = options.token ?? process.env.ORBIT_TOKEN;
    if (!token) return error("missing source credential");
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const target = new URL(
          "/api/v1/events",
          options.url ?? process.env.ORBIT_URL ?? "http://127.0.0.1:4318",
        );
        if (
          target.protocol !== "https:" &&
          !(
            target.protocol === "http:" &&
            ["localhost", "127.0.0.1"].includes(target.hostname)
          )
        )
          return error("unsafe collector");
        const result = await fetch(target, {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(options.timeout ?? 3000),
          headers: {
            authorization: "Bearer " + token,
            "content-type": "application/json",
          },
          body,
        });
        if (result.ok)
          return {
            ok: true,
            trace,
            id: data.data.id,
            elapsedMs: performance.now() - start,
          };
        if (result.status < 500)
          return error("collector HTTP " + result.status);
      } catch {}
    }
    return error("telemetry unavailable");
  };
  return Object.assign(emit, { trace });
}
