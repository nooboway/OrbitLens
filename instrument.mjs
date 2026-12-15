import { randomUUID } from "node:crypto";
export function observer(trace, protocol) {
  return async (observation) => {
    const response = await fetch("http://127.0.0.1:4318/api/v1/events", {
      method: "POST",
      headers: {
        authorization: "Bearer " + process.env.ORBIT_TOKEN,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        id: randomUUID(),
        at: new Date().toISOString(),
        trace,
        protocol,
        observation,
      }),
    });
    if (!response.ok)
      throw Error("OrbitLens ingestion HTTP " + response.status);
  };
}
