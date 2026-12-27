import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const NO_STORE = { "Cache-Control": "no-store", "CDN-Cache-Control": "no-store" };

export async function GET() {
  const path = resolve("docs/orbit/final/evidence/collective-testnet-evidence.json");
  if (!existsSync(path)) {
    return Response.json({ available: false, mode: "controlled_testnet", note: "Controlled testnet evidence has not been generated in this checkout. Run npm run e2e:orbit:collective with testnet assets; nothing is fabricated here." }, { status: 200, headers: NO_STORE });
  }
  try {
    const data = JSON.parse(readFileSync(path, "utf8"));
    return Response.json({ available: true, mode: "controlled_testnet", evidence: data, note: "Genuine Stellar testnet purchases by controlled team merchant(s), same wallet for multiple buyer identities where disclosed; independent settlement verification and server-validated response material (client-submitted bytes, labelled serverObserved:false, not proven server-observed origin). Not external market evidence." }, { headers: NO_STORE });
  } catch {
    return Response.json({ available: false, mode: "controlled_testnet", note: "Evidence file unreadable; no simulated data substituted." }, { status: 503, headers: NO_STORE });
  }
}
