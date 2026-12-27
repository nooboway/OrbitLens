import "./style.css";
import { Session } from "./session";
import localFont from "next/font/local";
const serif = localFont({
	src: "../node_modules/@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2",
	variable: "--book",
	display: "swap",
	weight: "300 700",
});
const sans = localFont({
	src: [
		{
			path: "../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2",
			weight: "400",
		},
		{
			path: "../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2",
			weight: "600",
		},
	],
	variable: "--ui",
	display: "swap",
});
export const metadata = { title: "Orbit | Collective procurement intelligence for autonomous agents" };
export default function Layout({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en" className={`${serif.variable} ${sans.variable}`}>
			<body>
				<Session>{children}</Session>
			</body>
		</html>
	);
}
