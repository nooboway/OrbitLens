"use client";
import { createContext, useState, useEffect } from "react";
import { usePathname } from "next/navigation";
export const Access = createContext({ token: "", version: 0 });
export function Session({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [session, set] = useState({ token: "", version: 0 });
  const [stale, mark] = useState(false);
  const active = session.token !== "";
  const archive = ["/", "/playground", "/developers"].includes(path);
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
  return (
    <Access.Provider value={session}>
      <div className="flexline">
        <strong>
          {active && !archive ? "Connected workspace" : "Historical demo"}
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
            <button type="button" className="action" onClick={() => change("")}>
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
      <div key={session.version + path}>{children}</div>
    </Access.Provider>
  );
}
