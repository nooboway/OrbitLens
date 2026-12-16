import { createHash } from "node:crypto";
import { event,merchantEvent,type MerchantObservation, type Event } from "./schema.ts";
export type Observation = Event["observation"];
export type Options = {
  url?: string;
  token?: string;
  timeout?: number;
  onError?: (message: string) => void;
};
export function responseDigest(bytes:Uint8Array,contentType:string|null) {
const type=contentType?.split(";")[0].trim().toLowerCase()
const media:"application/json"|"text/plain"|"other"=type==="application/json"||type==="text/plain"?type:"other"
return {sha256:createHash("sha256").update(bytes).digest("hex"),bytes:bytes.byteLength,media}
}
export function observer(trace:string=crypto.randomUUID(),protocol:Event["protocol"]="x402",options:Options={}){
return emitter<Observation>(false,trace,protocol,options)
}
export function merchantObserver(trace:string,protocol:Event["protocol"],options:Options){
return emitter<MerchantObservation>(true,trace,protocol,options)
}
function emitter<T>(merchant:boolean,
  trace: string = crypto.randomUUID(),
  protocol: Event["protocol"] = "x402",
  options: Options = {},
) {
  const start = performance.now();
  const emit = async (observation: T) => {
    const data = (merchant?merchantEvent:event).safeParse({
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
    const token = options.token ?? (merchant?process.env.ORBIT_MERCHANT_TOKEN:process.env.ORBIT_TOKEN);
    if (!token) return error("missing source credential");
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const target = new URL(
          merchant?"/api/v1/merchant":"/api/v1/events",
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
            authorization: `Bearer ${token}`,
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
          return error(`collector HTTP ${result.status}`);
      } catch {}
    }
    return error("telemetry unavailable");
  };
  return Object.assign(emit, { trace });
}
