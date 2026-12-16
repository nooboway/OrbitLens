import { readFileSync } from "node:fs";
import Workspace from "../workspace";
export default async function Page({
	params,
}: {
	params: Promise<{ slug?: string[] }>;
}) {
	const { slug = [] } = await params;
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
