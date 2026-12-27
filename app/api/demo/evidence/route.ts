import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const NO_STORE = { "Cache-Control": "no-store", "CDN-Cache-Control": "no-store" };

export async function GET() {
  const hardenedPath = resolve("docs/orbit/final-hardening/evidence/hardening-testnet-evidence.json");
  const legacyPath = resolve("docs/orbit/final/evidence/collective-testnet-evidence.json");
  const hardened = existsSync(hardenedPath) ? JSON.parse(readFileSync(hardenedPath, "utf8")) : null;
  const legacy = existsSync(legacyPath) ? JSON.parse(readFileSync(legacyPath, "utf8")) : null;

  if (!hardened && !legacy) {
    return Response.json(
      {
        available: false,
        mode: "controlled_testnet",
        note: "Controlled testnet evidence has not been generated in this checkout. Nothing is fabricated here.",
      },
      { status: 200, headers: NO_STORE },
    );
  }
  return Response.json(
    {
      available: true,
      mode: hardened ? "controlled_testnet_hardened" : "controlled_testnet",
      hardened,
      evidence: legacy ?? hardened,
      note: hardened
        ? "Genuine Stellar Testnet purchases via Orbit's server-observed execution path (x402 + MPP, Ed25519 merchant signatures, Soroban commitment registry on Stellar Testnet). Team-operated controlled experiment with distinct buyer/merchant/attester keypairs; not external commercial market validation."
        : "Genuine Stellar testnet purchases by controlled team merchant(s); client-submitted bytes then server-validated (labelled serverObserved:false).",
    },
    { headers: NO_STORE },
  );
}
