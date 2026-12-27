import { merchantObserver, responseDigest } from "../instrument.mjs";
import { Receipt } from "mppx";
import { createServer } from "node:http";
import { createHash, createPrivateKey, createPublicKey, randomBytes, sign as cryptoSign } from "node:crypto";
import { Store } from "mppx";
import { Mppx, stellar } from "@stellar/mpp/charge/server";
import { XLM_SAC_TESTNET as asset } from "@stellar/mpp";
import { createEd25519Signer } from "@x402/stellar";
import { ExactStellarScheme } from "@x402/stellar/exact/facilitator";
import * as wire from "@x402/core/http";

const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
let merchantSigner = null;
if (process.env.DEMO_MERCHANT_SIGNING_SEED && /^[0-9a-f]{64}$/i.test(process.env.DEMO_MERCHANT_SIGNING_SEED)) {
	const der = Buffer.concat([ED25519_PKCS8_PREFIX, Buffer.from(process.env.DEMO_MERCHANT_SIGNING_SEED, "hex")]);
	const privateKey = createPrivateKey({ key: der, format: "der", type: "pkcs8" });
	const spki = createPublicKey(privateKey).export({ format: "der", type: "spki" });
	merchantSigner = { privateKey, publicKeyHex: spki.subarray(spki.length - 32).toString("hex") };
}
function stableStr(v) {
	if (v === null || typeof v !== "object") return JSON.stringify(v);
	if (Array.isArray(v)) return `[${v.map(stableStr).join(",")}]`;
	return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableStr(v[k])}`).join(",")}}`;
}
const network = "stellar:testnet",
	recipient = process.env.DEMO_RECIPIENT;
const facilitator = new ExactStellarScheme([
	createEd25519Signer(process.env.DEMO_SPONSOR, network),
]);
const mpp = Mppx.create({
	secretKey: randomBytes(32).toString("hex"),
	methods: [
		stellar.charge({
			network,
			recipient,
			currency: asset,
			store: Store.memory(),
		}),
	],
});
const port = Number(process.env.DEMO_PORT ?? 4319);
const routes = new Set([
	...(process.env.DEMO_RESOURCE ? [process.env.DEMO_RESOURCE] : []),
	"/mpp/forecast",
	"/x402/forecast",
	"/mpp/invalid",
	"/x402/invalid",
]);
const origins = "http://127.0.0.1:" + port;
const server = createServer(async (req, res) => {
	try {
		if (req.method !== "GET" || !routes.has(req.url)) {
			res.writeHead(404).end();
			return;
		}
		const url = origins + req.url;
		const resource = () =>
			Response.json(
				req.url.endsWith("/invalid") ? {} : { temperature: 19, unit: "C" },
			);
		let response;
		if (req.url.startsWith("/mpp")) {
			const result = await mpp.charge({
				amount: process.env.DEMO_MPP_AMOUNT ?? "0.002",
				description: "Forecast",
				externalId: req.url,
			})(new Request(url, { headers: req.headers }));
			response =
				result.status === 402
					? result.challenge
					: result.withReceipt(resource());
		} else {
			const terms = {
				scheme: "exact",
				network,
				asset,
				amount: process.env.DEMO_X402_AMOUNT ?? "30000",
				payTo: recipient,
				maxTimeoutSeconds: 60,
				extra: facilitator.getExtra(network) ?? {},
			};
			const resourceInfo = {
				url,
				description: "Forecast",
				mimeType: "application/json",
			};
			const signed = req.headers["payment-signature"];
			if (!signed)
				response = new Response(null, {
					status: 402,
					headers: {
						"payment-required": wire.encodePaymentRequiredHeader({
							x402Version: 2,
							resource: resourceInfo,
							accepts: [terms],
						}),
					},
				});
			else {
				const payload = wire.decodePaymentSignatureHeader(signed);
				if (
					payload.resource?.url !== url ||
					!(await facilitator.verify(payload, terms)).isValid
				)
					throw Error("Unverified payment");
				const settled = await facilitator.settle(payload, terms);
				if (!settled.success) throw Error("Settlement failed");
				response = resource();
				response.headers.set(
					"payment-response",
					wire.encodePaymentResponseHeader(settled),
				);
			}
		}
		const bytes = Buffer.from(await response.arrayBuffer());
		const outHeaders = Object.fromEntries(response.headers);
		if (response.ok && merchantSigner) {
			try {
				const isMpp = req.url.startsWith("/mpp");
				const tx = isMpp
					? Receipt.fromResponse(response).reference
					: wire.decodePaymentResponseHeader(response.headers.get("payment-response")).transaction;
				const respDigest = createHash("sha256").update(bytes).digest("hex");
				const ct = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
				const payload = stableStr({
					scheme: "ed25519-header-v1",
					route: req.url,
					transaction: String(tx).toLowerCase(),
					responseDigest: respDigest.toLowerCase(),
					status: response.status,
					contentType: ct,
				});
				const sig = cryptoSign(null, Buffer.from(payload, "utf8"), merchantSigner.privateKey);
				outHeaders["x-orbit-merchant-pubkey"] = merchantSigner.publicKeyHex;
				outHeaders["x-orbit-merchant-signature"] = sig.toString("base64");
			} catch {}
		}
		res.writeHead(response.status, outHeaders);
		res.end(bytes);
		const trace = req.headers["orbit-trace-id"];
		if (response.ok && trace && process.env.ORBIT_MERCHANT_TOKEN) {
			try {
				const mpp = req.url.startsWith("/mpp");
				const transaction = mpp
					? Receipt.fromResponse(response).reference
					: wire.decodePaymentResponseHeader(
							response.headers.get("payment-response"),
						).transaction;
				const report = merchantObserver(trace, mpp ? "mpp" : "x402", {
					onError: console.error,
				});
				await report({
					kind: "response",
					resource: req.url,
					transaction,
					proof: responseDigest(bytes, response.headers.get("content-type")),
				});
			} catch {
				console.error("Merchant observation unavailable");
			}
		}
	} catch {
		res.writeHead(502).end("Payment processing failed");
	}
});
server.listen(port, "127.0.0.1", () => console.log("Demo merchant ready"));
