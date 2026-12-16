# Evidence flow

The independent HTTP buyer handles official Stellar payment challenges and reports allowlisted events through the typed SDK. The merchant performs protocol verification. Signing keys stay outside the collector. Next.js authenticates a source bearer digest, validates events and uses transactional PostgreSQL writes. Receipt hashes trigger testnet RPC retrieval. The shared assessment engine compares exact asset, recipient and amount, retaining ambiguity across competing claims. Event coordinates constrain allocations. Historical assessments remain in orbit.history.

The connected React workspace reads authenticated snapshots from /api/v1/traces and retrieves individual UUIDs on navigation. Refresh repeats reads without triggering payments. Public historical and external evidence are separate checked-in projections. The legacy SQLite adapter supports local demonstrations independently. See [release operations](status.md).
