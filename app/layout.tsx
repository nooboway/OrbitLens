import "./style.css";
import { Session } from "./session";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import Link from "next/link";
export const metadata = { title: "OrbitLens · Stellar payment observability" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable + " " + GeistMono.variable}>
      <body>
        <header>
          <nav>
            <Link href="/" className="brand">
              <i />
              OrbitLens
            </Link>
            {[
              "Explorer",
              "Payments",
              "Reconciliation",
              "Developers",
              "Playground",
            ].map((n) => (
              <Link key={n} href={"/" + n.toLowerCase()}>
                {n}
              </Link>
            ))}
          </nav>
        </header>
        <main>
          <Session>{children}</Session>
        </main>
        <footer>
          OrbitLens　 /　 Stellar　 ·　 Source-scoped observations
        </footer>
      </body>
    </html>
  );
}
