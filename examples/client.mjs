import { randomUUID } from "node:crypto";
import { Mppx, stellar } from "@stellar/mpp/charge/client";
import { XLM_SAC_TESTNET as asset } from "@stellar/mpp";
import { Challenge, Receipt } from "mppx";
import * as wire from "@x402/core/http";
import { ExactStellarScheme } from "@x402/stellar/exact/client";
import { createEd25519Signer } from "@x402/stellar";
import { observer } from "../instrument.mjs";
const [protocol, scenario] = process.argv.slice(2),
  network = "stellar:testnet";
if (
  !["mpp", "x402"].includes(protocol) ||
  !["forecast", "invalid", "challenge"].includes(scenario)
)
  throw Error("Choose mpp|x402 and forecast|invalid|challenge");
const trace = randomUUID(),
  emit = observer(trace, protocol),
  path =
    "/" + protocol + "/" + (scenario === "challenge" ? "forecast" : scenario);
const url = "http://127.0.0.1:4319" + path,
  init = { redirect: "error" };
await emit({ kind: "request", resource: path });
const challenge = await fetch(url, init);
if (challenge.status !== 402) throw Error("Expected an HTTP 402 challenge");
const r =
  protocol === "mpp"
    ? Challenge.fromResponse(challenge).request
    : wire.decodePaymentRequiredHeader(
        challenge.headers.get("payment-required"),
      ).accepts[0];
const recipient = r.recipient ?? r.payTo,
  currency = r.currency ?? r.asset;
if (
  (r.network ?? r.methodDetails?.network) !== network ||
  r.amount !== "10000" ||
  currency !== asset ||
  recipient !== process.env.DEMO_RECIPIENT
)
  throw Error("Rejected payment terms");
await emit({ kind: "challenge", recipient, asset: currency, atomic: r.amount });
if (scenario === "challenge") {
  console.log(trace + " challenge only");
} else {
  let headers;
  if (protocol === "mpp") {
    const client = Mppx.create({
      polyfill: false,
      methods: [stellar.charge({ secretKey: process.env.DEMO_PAYER })],
    });
    headers = { Authorization: await client.createCredential(challenge) };
  } else {
    if (r.scheme !== "exact") throw Error("Unsupported scheme");
    const client = new ExactStellarScheme(
      createEd25519Signer(process.env.DEMO_PAYER, network),
    );
    const signed = await client.createPaymentPayload(2, r);
    headers = {
      "payment-signature": wire.encodePaymentSignatureHeader({
        ...signed,
        accepted: r,
        resource: {
          url,
          description: "Forecast",
          mimeType: "application/json",
        },
      }),
    };
  }
  const paid = await fetch(url, { ...init, headers });
  if (!paid.ok) throw Error("Payment response HTTP " + paid.status);
  const transaction =
    protocol === "mpp"
      ? Receipt.fromResponse(paid).reference
      : wire.decodePaymentResponseHeader(paid.headers.get("payment-response"))
          .transaction;
  await emit({ kind: "receipt", transaction });
  const data = await paid.json().catch(() => null);
  await emit({
    kind: "delivery",
    result:
      typeof data?.temperature === "number" && data?.unit === "C"
        ? "validated"
        : "invalid",
  });
  console.log(JSON.stringify({ trace, protocol, transaction, scenario }));
}
