import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
if (process.argv[2] !== "--authorize-disposable-testnet")
  throw Error("Authorization flag required");
process.env.ORBIT_URL="http://127.0.0.1:4318";
process.env.ORBIT_DB ??= "demo.sqlite";
process.env.ORBIT_TOKEN = randomBytes(32).toString("hex");
const api = spawn(process.execPath, ["dist/server.js"], {
  stdio: ["ignore", "pipe", "inherit"],
});
try {
  await new Promise((resolve, reject) => {
    api.stdout.once("data", resolve);
    api.once("exit", () => reject(Error("Collector startup failed")));
  });
  const run = spawn(
    process.execPath,
    ["examples/transport-demo.mjs", process.argv[2]],
    { stdio: "inherit" },
  );
  process.exitCode = await new Promise((resolve) =>
    run.once("exit", (code) => resolve(code ?? 1)),
  );
} finally {
  api.kill();
}
