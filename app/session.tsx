"use client";
import { createContext, useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
export const Access = createContext({ token: "", version: 0 });
export function Session({ children }: { children: React.ReactNode }) {
	const path = usePathname();
	const [session, set] = useState({ token: "", version: 0 });
	const [stale, mark] = useState(false);
	const active = session.token !== "";
	const archive =
		["/", "/playground", "/developers"].includes(path) ||
		path.startsWith("/playground/");
	useEffect(() => {
		if (!active || session.version === 0) return;
		const staleTimer = setTimeout(() => mark(true), 60000);
		const expire = setTimeout(
			() => set((s) => ({ token: "", version: s.version + 1 })),
			900000,
		);
		return () => {
			clearTimeout(staleTimer);
			clearTimeout(expire);
		};
	}, [active, session.version]);
	function change(token: string) {
		mark(false);
		set((s) => ({ token, version: s.version + 1 }));
	}
	if (path === "/" || path === "/about" || path === "/orbit" || path.startsWith("/orbit/") || path === "/demo" || path.startsWith("/demo/")) {
		return (
			<Access.Provider value={session}>
				<div key={session.version + path}>{children}</div>
			</Access.Provider>
		);
	}
	const home = path === "/" || path === "/about";
	const links = home
		? ["Explorer", "Developers", "Playground", "About"]
		: [
				"Explorer",
				"Payments",
				"Reconciliation",
				"Developers",
				"Playground",
				"About",
			];
	return (
		<Access.Provider value={session}>
			<div className={home ? "site" : "app"}>
				<header>
					<nav>
						<Link href="/" className="brand">
							<svg
								aria-hidden="true"
								viewBox="0 0 44 44"
								width="39"
								height="39"
								fill="none"
								stroke="currentColor"
								strokeWidth="2.5"
							>
								<circle cx="22" cy="22" r="14" />
								<ellipse
									cx="22"
									cy="22"
									rx="22"
									ry="7"
									transform="rotate(-39 22 22)"
								/>
								<circle cx="22" cy="22" r="3" fill="currentColor" />
							</svg>
							Orbit
						</Link>
						<div className="links">
							<Link href="/demo">Experiment</Link>
							<Link href="/demo#evidence">Evidence</Link>
							<Link href="/orbit">Workspace</Link>
							{links.map((n) => (
								<Link
									key={n}
									href={`/${n.toLowerCase()}`}
									aria-current={
										path.split("/")[1] === n.toLowerCase() ? "page" : undefined
									}
								>
									{n}
								</Link>
							))}
						</div>
						{home && (
							<Link className="outline" href="/demo">
								Launch experiment ↗
							</Link>
						)}
					</nav>
				</header>
				<main>
					{!home && (
						<div className="tools">
							<strong>
								{active && !archive
									? "Connected workspace"
									: path === "/developers"
										? "Developer guide"
										: "Historical demo"}
							</strong>
							{active ? (
								<>
									<button
										type="button"
										className="action"
										onClick={() => change(session.token)}
									>
										Refresh
									</button>
									<button
										type="button"
										className="action"
										onClick={() => change("")}
									>
										Sign out
									</button>
									{stale && (
										<span className="warn">
											Snapshot may be stale. Refresh for updates.
										</span>
									)}
								</>
							) : (
								!archive && (
									<form
										className="flexline"
										onSubmit={(e) => {
											e.preventDefault();
											const field = e.currentTarget.elements.namedItem(
												"token",
											) as HTMLInputElement;
											change(field.value);
											field.value = "";
										}}
									>
										<input
											type="password"
											autoComplete="off"
											name="token"
											aria-label="Source token"
											placeholder="Source token"
											required
										/>
										<button className="action" type="submit">
											Connect
										</button>
									</form>
								)
							)}
						</div>
					)}
					<div key={session.version + path}>{children}</div>
				</main>
				<footer>
					<Link href="/">Orbit</Link>{" "}
					<span>One agent learns. Every agent benefits.</span>{" "}
					<Link href="/demo">Experiment</Link>{" "}
					<Link href="/orbit">Workspace</Link>
				</footer>
			</div>
		</Access.Provider>
	);
}
