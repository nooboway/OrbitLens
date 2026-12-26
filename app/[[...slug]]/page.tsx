import { readFileSync } from "node:fs";
import Workspace from "../workspace";
import OrbitLanding from "../orbit/orbit-landing";
export default async function Page({
	params,
}: {
	params: Promise<{ slug?: string[] }>;
}) {
	const { slug = [] } = await params;
	if (slug.length === 0) return <OrbitLanding />;
	return (
		<Workspace
			example={
				slug[0] === "developers"
					? readFileSync(`${process.cwd()}/examples/client.mjs`, "utf8")
					: ""
			}
			view={slug[0] ?? "home"}
			id={slug[1]}
		/>
	);
}
