import { XLM_SAC_TESTNET } from "@stellar/mpp";
export function checkTerms(protocol, r, recipient, policy) {
	const mpp = protocol === "mpp";
	if (
		!["mpp", "x402"].includes(protocol) ||
		!recipient ||
		(mpp ? r.methodDetails?.network : r.network) !== "stellar:testnet" ||
		(policy
			? policy.protocol !== protocol ||
				policy.recipient !== recipient ||
				policy.asset !== XLM_SAC_TESTNET ||
				policy.network !== "stellar:testnet" ||
				typeof r.amount !== "string" ||
				!/^[1-9][0-9]{0,18}$/.test(r.amount) ||
				BigInt(r.amount) > BigInt(policy.max)
			: r.amount !== (mpp ? "20000" : "30000")) ||
		(mpp ? r.currency : r.asset) !== XLM_SAC_TESTNET ||
		(mpp ? r.recipient : r.payTo) !== recipient ||
		(!mpp && r.scheme !== "exact")
	)
		throw Error("Rejected testnet payment terms");
}

export function authorize(policy, target, approval) {
	const u = new URL(target);
	if (
		approval !== "--approve" ||
		policy.url !== target ||
		u.href !== target ||
		(u.protocol !== "https:" &&
			!(u.protocol === "http:" && u.hostname === "127.0.0.1")) ||
		u.username ||
		u.password ||
		u.search ||
		u.hash ||
		!/^\/[A-Za-z0-9_/-]{1,100}$/.test(u.pathname) ||
		!["x402", "mpp"].includes(policy.protocol) ||
		policy.network !== "stellar:testnet" ||
		policy.asset !== XLM_SAC_TESTNET ||
		!/^G[A-Z2-7]{55}$/.test(policy.recipient) ||
		typeof policy.max !== "string" ||
		!/^[1-9][0-9]{0,18}$/.test(policy.max) ||
		BigInt(policy.max) > 9223372036854775807n ||
		!["forecast", "json", "none"].includes(policy.validation ?? "none")
	)
		throw Error("Unauthorized checkout policy");
	return policy;
}
