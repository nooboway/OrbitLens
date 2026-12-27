"use client";
import Link from "next/link";
import { useState } from "react";

export function OrbitMark({ size = 26 }: { size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 44 44" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.6">
      <circle cx="22" cy="22" r="13" />
      <ellipse cx="22" cy="22" rx="20" ry="7" transform="rotate(-35 22 22)" />
      <circle cx="22" cy="22" r="3" fill="currentColor" />
    </svg>
  );
}

export function OrbitNav({ current }: { current: "home" | "experiment" | "workspace" }) {
  const [open, setOpen] = useState(false);

  return (
    <header className="o-header">
      <div className="o-wrap o-header-inner">
        <Link href="/" className="o-brand" aria-label="Orbit home">
          <OrbitMark size={26} />
          <span>Orbit</span>
        </Link>

        <nav className="o-nav o-nav-desktop" aria-label="Primary">
          <Link href="/demo" aria-current={current === "experiment" ? "page" : undefined}>Experiment</Link>
          <Link href="/#how">How it works</Link>
          <Link href="/demo#evidence">Evidence</Link>
          <Link href="/#developers">Developers</Link>
          <Link href="/orbit" aria-current={current === "workspace" ? "page" : undefined}>Workspace</Link>
        </nav>

        <div className="o-header-right">
          {current !== "experiment" && (
            <Link href="/demo" className="o-btn o-header-cta">
              Launch experiment
            </Link>
          )}
          <button
            type="button"
            className="o-menu-btn"
            aria-expanded={open}
            aria-controls="orbit-mobile-nav"
            aria-label={open ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setOpen((v) => !v)}
          >
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              {open ? (
                <>
                  <line x1="6" y1="6" x2="18" y2="18" />
                  <line x1="18" y1="6" x2="6" y2="18" />
                </>
              ) : (
                <>
                  <line x1="4" y1="7" x2="20" y2="7" />
                  <line x1="4" y1="12" x2="20" y2="12" />
                  <line x1="4" y1="17" x2="20" y2="17" />
                </>
              )}
            </svg>
          </button>
        </div>
      </div>

      {open && (
        <nav id="orbit-mobile-nav" className="o-mobile-drawer" aria-label="Mobile navigation">
          <div className="o-wrap o-mobile-links">
            <Link href="/demo" aria-current={current === "experiment" ? "page" : undefined} onClick={() => setOpen(false)}>Experiment</Link>
            <Link href="/#how" onClick={() => setOpen(false)}>How it works</Link>
            <Link href="/demo#evidence" onClick={() => setOpen(false)}>Evidence</Link>
            <Link href="/#developers" onClick={() => setOpen(false)}>Developers</Link>
            <Link href="/orbit" aria-current={current === "workspace" ? "page" : undefined} onClick={() => setOpen(false)}>Workspace</Link>
            {current !== "experiment" && (
              <Link href="/demo" className="o-btn" onClick={() => setOpen(false)}>
                Launch experiment
              </Link>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
