# Dependency disposition • 16 December 2026

npm audit returned four affected package entries (three high, one moderate). Direct runtime @stellar/mpp 0.7.1 inherits findings from direct @stellar/stellar-sdk 15.1.0 and mppx 0.6.31. The SDK inherits high severity via transitive toml 3.0.0. The separate RPC SDK alias is 17.5.0.

| Package | Advisory | Severity | Finding | Affected range |
|---|---|---|---|---|
| mppx | [GHSA-vc9j-9wph-qghj](https://github.com/advisories/GHSA-vc9j-9wph-qghj) | moderate | mppx: Gas Draining with access list | <0.8.2 |
| mppx | [GHSA-727h-3vm5-qwq6](https://github.com/advisories/GHSA-727h-3vm5-qwq6) | moderate | mppx: Gas Draining with padding | <0.8.1 |
| toml | [GHSA-82x6-q7mm-w9cf](https://github.com/advisories/GHSA-82x6-q7mm-w9cf) | high | toml-node: Uncontrolled Recursion | <4.2.0 |
| toml | [GHSA-v5mp-jgw5-2x6j](https://github.com/advisories/GHSA-v5mp-jgw5-2x6j) | high | toml-node: Prototype Pollution Leads to `Object.prototype` Corruption via `__proto__` Key-Path Desynchronization | <4.1.2 |
| toml | [GHSA-4qx8-w7c3-pj3p](https://github.com/advisories/GHSA-4qx8-w7c3-pj3p) | high | toml-node: Quadratic-complexity DoS via many array-of-tables headers in toml.parse() | <=5.0.0 |
| toml | [GHSA-9j65-hcg3-gc64](https://github.com/advisories/GHSA-9j65-hcg3-gc64) | high | toml-node: Quadratic-complexity DoS via long dotted keys or table paths in toml.parse() | <=5.0.0 |
| toml | [GHSA-9qmh-m7c6-f92p](https://github.com/advisories/GHSA-9qmh-m7c6-f92p) | high | toml-node: Uncontrolled resource consumption (CPU DoS) via unbounded-length integer literals in toml.parse() | <=5.0.0 |
| toml | [GHSA-h895-cgqg-jf52](https://github.com/advisories/GHSA-h895-cgqg-jf52) | high | toml-node: Prototype pollution: parsing a TOML document can write to Object.prototype | <=5.0.0 |

The TOML parser findings matter when untrusted TOML is parsed. The controlled path uses fixed testnet settings and accepts no arbitrary federation domains or TOML documents. The mppx findings concern gas charging paths outside this native Stellar XLM demonstration. These restrictions reduce exposure and do not repair upstream code.

No compatible audit fix was offered. SDK 17.5.0 and mppx 0.8.2 fall outside the installed MPP peers ^15.1.0 and ^0.6.29. Retain the verified versions for this scope. Before broader use update MPP and its peers together and repeat both buyer, merchant and ledger decoding tests. This is a dependency review, not an independent security audit.


## Sprint recheck

Clean installation again reported three high and one moderate package entries. No dependency versions changed. The published @stellar/mpp 0.7.1 peer ranges still constrain the buyer SDK and mppx. A separate dry run with SDK 17.5.0, mppx 0.13.4 and viem 2.58.13 failed peer resolution because that viem expects optional mppx >=0.17.0. Repository development versions are not a published compatibility guarantee. No forced override was added. Repeat a coordinated upgrade when compatible releases are available.
