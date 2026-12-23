const url =
  process.env.HEALTH_URL ??
  process.argv[2] ??
  "https://orbitlens-gamma.vercel.app/api/v1/health";
const attempts = Math.max(
  1,
  Number.parseInt(process.env.HEALTH_ATTEMPTS ?? "3", 10) || 3,
);
const timeoutMs = Math.max(
  1000,
  Number.parseInt(process.env.HEALTH_TIMEOUT_MS ?? "10000", 10) || 10000,
);
const delayMs = Math.max(
  0,
  Number.parseInt(process.env.HEALTH_DELAY_MS ?? "5000", 10) || 5000,
);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function probe() {
  const response = await fetch(url, {
    cache: "no-store",
    redirect: "error",
    headers: { accept: "application/json", "cache-control": "no-cache" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  let body;
  try {
    body = await response.json();
  } catch {
    throw new Error(`HTTP ${response.status} returned a non-JSON body`);
  }
  if (response.status !== 200) {
    throw new Error(
      `HTTP ${response.status} (database=${body?.database ?? "unknown"}, status=${body?.status ?? "unknown"})`,
    );
  }
  if (
    body?.mode !== "postgres" ||
    body?.database !== "connected" ||
    body?.status !== "ok"
  ) {
    throw new Error(
      `HTTP 200 did not confirm PostgreSQL connectivity (mode=${body?.mode ?? "unknown"}, database=${body?.database ?? "unknown"}, status=${body?.status ?? "unknown"})`,
    );
  }
  const cacheControl = response.headers.get("cache-control") ?? "";
  if (!/\bno-store\b/i.test(cacheControl)) {
    throw new Error(
      `HTTP 200 response is cacheable (cache-control: ${cacheControl || "missing"})`,
    );
  }
  return cacheControl;
}

async function main() {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const cacheControl = await probe();
      console.log(
        `Production health verified: HTTP 200, postgres connected, cache-control=${cacheControl}`,
      );
      return 0;
    } catch (error) {
      lastError = error;
      const reason =
        error instanceof Error ? error.message : "unknown health check error";
      console.error(`Attempt ${attempt}/${attempts} failed: ${reason}`);
      if (attempt < attempts) await sleep(delayMs * attempt);
    }
  }
  const reason =
    lastError instanceof Error
      ? lastError.message
      : "unknown health check error";
  console.error(
    `::error title=Production health check failed::Database connectivity could not be verified after ${attempts} attempt(s): ${reason}`,
  );
  console.error(
    `Production health check FAILED after ${attempts} attempt(s): ${reason}`,
  );
  return 1;
}

process.exitCode = await main();
