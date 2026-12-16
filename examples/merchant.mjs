import {merchantObserver,responseDigest} from "../instrument.mjs";
import {Receipt} from "mppx";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { Store } from "mppx";
import { Mppx, stellar } from "@stellar/mpp/charge/server";
import { XLM_SAC_TESTNET as asset } from "@stellar/mpp";
import { createEd25519Signer } from "@x402/stellar";
import { ExactStellarScheme } from "@x402/stellar/exact/facilitator";
import * as wire from "@x402/core/http";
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
const port=Number(process.env.DEMO_PORT??4319);
const routes = new Set([...(process.env.DEMO_RESOURCE?[process.env.DEMO_RESOURCE]:[]),
  "/mpp/forecast",
  "/x402/forecast",
  "/mpp/invalid",
  "/x402/invalid",
]);
const origins = "http://127.0.0.1:"+port;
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
        amount: process.env.DEMO_MPP_AMOUNT??"0.002",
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
        amount: process.env.DEMO_X402_AMOUNT??"30000",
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
    const bytes=Buffer.from(await response.arrayBuffer())
    res.writeHead(response.status,Object.fromEntries(response.headers))
    res.end(bytes)
    const trace=req.headers["orbit-trace-id"]
    if(response.ok && trace && process.env.ORBIT_MERCHANT_TOKEN){
      try{
        const mpp=req.url.startsWith("/mpp")
        const transaction=mpp?Receipt.fromResponse(response).reference:wire.decodePaymentResponseHeader(response.headers.get("payment-response")).transaction
        const report=merchantObserver(trace,mpp?"mpp":"x402",{onError:console.error})
        await report({kind:"response",resource:req.url,transaction,proof:responseDigest(bytes,response.headers.get("content-type"))})
      }catch{console.error("Merchant observation unavailable")}
    }
  } catch {
    res.writeHead(502).end("Payment processing failed");
  }
});
server.listen(port, "127.0.0.1", () => console.log("Demo merchant ready"));
