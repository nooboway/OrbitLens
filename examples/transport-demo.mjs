import { Keypair } from "@stellar/stellar-sdk";
import { spawn } from "node:child_process";
if (process.argv[2] !== "--authorize-disposable-testnet")
  throw Error("Testnet authorization required");
const recipient = Keypair.random(),
  payer = Keypair.random(),
  sponsor = Keypair.random();
for (const account of [recipient, payer, sponsor]) {
  const res = await fetch(
    "https://friendbot.stellar.org/?addr=" + account.publicKey(),
    { signal: AbortSignal.timeout(45000) },
  );
  if (!res.ok) throw Error("Friendbot HTTP " + res.status);
}
const env = { ...process.env, DEMO_RECIPIENT: recipient.publicKey() };
const { ORBIT_TOKEN: unusedCollectorToken, ...merchantEnv } = env;
const merchant = spawn(process.execPath, ["examples/merchant.mjs"], {
  env: { ...merchantEnv, DEMO_SPONSOR: sponsor.secret() },
  stdio: ["ignore", "pipe", "inherit"],
});
try {
  await new Promise((resolve, reject) => {
    merchant.stdout.once("data", resolve);
    merchant.once("exit", () => reject(Error("Merchant startup failed")));
  });
  for (const protocol of ["mpp", "x402"])
    for (const scenario of process.env.ORBIT_DEMO_CASE === "connected"
      ? [protocol === "mpp" ? "invalid" : "forecast"]
      : process.env.ORBIT_DEMO_CASE === "cli"
        ? ["forecast"]
        : process.env.ORBIT_DEMO_CASE === "unobserved"
          ? ["unobserved"]
          : ["challenge", "forecast", "invalid"]) {
      const client = spawn(
        process.execPath,
        process.env.ORBIT_DEMO_CASE === "cli"
          ? [
              "cli.mjs",
              "pay",
              "http://127.0.0.1:4319/" + protocol + "/forecast",
              "--protocol",
              protocol,
              "--max",
              "30000",
              "--approve",
            ]
          : ["examples/client.mjs", protocol, scenario],
        { env: { ...env, DEMO_PAYER: payer.secret() }, stdio: "inherit" },
      );
      if ((await new Promise((resolve) => client.once("exit", resolve))) !== 0)
        throw Error(
          "Client stopped. Inspect evidence before initiating another payment.",
        );
    }
} finally {
  merchant.kill();
}
