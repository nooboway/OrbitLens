import { randomUUID } from "node:crypto";
import { Mppx, stellar } from "@stellar/mpp/charge/client";
import { authorize, checkTerms } from "./payment-policy.mjs";
import { Challenge, Receipt, Credential } from "mppx";
import * as wire from "@x402/core/http";
import { ExactStellarScheme } from "@x402/stellar/exact/client";
import { createEd25519Signer } from "@x402/stellar";
import { observer, responseDigest } from "../instrument.mjs";
const [protocol, scenario] = process.argv.slice(2),
	network = "stellar:testnet";
const policy = scenario === "configured" ? JSON.parse(process.argv[4]) : null;
if (policy) authorize(policy, policy.url, process.argv[5]);
if (
	!policy &&
	(!["mpp", "x402"].includes(protocol) ||
		!["forecast", "invalid", "challenge", "unobserved"].includes(scenario))
)
	throw Error("Choose mpp|x402 and forecast|invalid|challenge");
const trace = randomUUID(),
	emit = observer(trace, protocol, {
		onError: (message) => console.error(message),
	}),
	path = policy
		? new URL(policy.url).pathname
		: "/" +
			protocol +
			"/" +
			(["challenge", "unobserved"].includes(scenario) ? "forecast" : scenario);
const url = policy?.url ?? "http://127.0.0.1:4319" + path,
	init = { redirect: "error" };
await emit({ kind: "request", resource: path });
const challenge = await fetch(url, init);
if (challenge.status !== 402) throw Error("Expected an HTTP 402 challenge");
const parsed =
	protocol === "mpp" ? Challenge.fromResponseList(challenge) : null;
if (
	parsed &&
	(parsed.length !== 1 ||
		parsed[0].method !== "stellar" ||
		parsed[0].intent !== "charge")
)
	throw Error("Unsupported MPP challenge");
const required = parsed
	? null
	: wire.decodePaymentRequiredHeader(challenge.headers.get("payment-required"));
if (
	required &&
	(required.x402Version !== 2 ||
		required.resource?.url !== url ||
		required.accepts.length !== 1)
)
	throw Error("Unexpected x402 challenge");
const r = parsed ? parsed[0].request : required.accepts[0];
checkTerms(
	protocol,
	r,
	policy?.recipient ?? process.env.DEMO_RECIPIENT,
	policy,
);
if (policy)
	console.log(
		JSON.stringify({
			resource: url,
			network,
			protocol,
			asset: policy.asset,
			recipient: policy.recipient,
			authorizedMax: policy.max,
			advertised: r.amount,
			trace,
			authorization: "local --approve",
		}),
	);
const recipient = r.recipient ?? r.payTo,
	currency = r.currency ?? r.asset;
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
		const credential = await client.createCredential(challenge);
		if (Credential.deserialize(credential).challenge.id !== parsed[0].id)
			throw Error("Credential challenge mismatch");
		headers = { Authorization: credential };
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
					description: required.resource.description,
					mimeType: required.resource.mimeType,
				},
			}),
		};
	}
	const requestStartedAt = new Date().toISOString();
	const paid = await fetch(url, {
		...init,
		headers: { ...headers, ...(policy || process.env.ORBIT_RESPONSE_MATERIAL === "1" ? { "orbit-trace-id": trace } : {}) },
	});
	const responseReceivedAt = new Date().toISOString();
	if (!paid.ok) throw Error("Payment response HTTP " + paid.status);
	const receipt =
		protocol === "mpp"
			? Receipt.fromResponse(paid)
			: wire.decodePaymentResponseHeader(paid.headers.get("payment-response"));
	if (
		protocol === "mpp"
			? receipt.method !== "stellar" ||
				receipt.status !== "success" ||
				(receipt.externalId !== undefined && receipt.externalId !== path)
			: !receipt.success || receipt.network !== network
	)
		throw Error("Unexpected receipt");
	const transaction = receipt.reference ?? receipt.transaction;
	await emit({
		kind: "receipt",
		transaction,
		check:
			protocol === "mpp" ? "mpp-credential-challenge" : "x402-accepted-terms",
	});
	let delivery = "unknown";
	const willValidate =
		scenario !== "unobserved" &&
		(!policy || (policy.validation ?? "none") !== "none");
	const captureMaterial = process.env.ORBIT_RESPONSE_MATERIAL === "1";
	let bytes = null;
	if (willValidate || captureMaterial) bytes = new Uint8Array(await paid.arrayBuffer());
	if (willValidate) {
		let data;
		try {
			data = JSON.parse(new TextDecoder().decode(bytes));
		} catch {}

		await emit({
			kind: "delivery",
			...(policy
				? { proof: responseDigest(bytes, paid.headers.get("content-type")) }
				: {}),
			result: (delivery =
				policy?.validation === "json"
					? data === undefined
						? "invalid"
						: "validated"
					: typeof data?.temperature === "number" && data?.unit === "C"
						? "validated"
						: "invalid"),
		});
	}
	const material = captureMaterial
		? {
				status: paid.status,
				contentType: paid.headers.get("content-type"),
				bodyText: new TextDecoder().decode(bytes),
				requestStartedAt,
				responseReceivedAt,
				latencyMs: Date.parse(responseReceivedAt) - Date.parse(requestStartedAt),
			}
		: undefined;
	console.log(
		JSON.stringify({
			trace,
			protocol,
			transaction,
			scenario,
			delivery,
			...(material ? { material } : {}),
			investigation: process.env.ORBIT_URL
				? new URL("/payments/" + trace, process.env.ORBIT_URL).href
				: undefined,
			financial: "receipt reported; see collector for ledger assessment",
		}),
	);
}
