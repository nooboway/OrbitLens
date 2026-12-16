"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarChart, Bar, Tooltip, XAxis, ResponsiveContainer } from "recharts";
import archive from "../public/evidence.json";
import outside from "../public/external.json";
type Row = (typeof archive)[number];
const path = (r: Row) =>
  r.events.find((e) => e.observation.kind === "request")?.observation.resource;
const rail = (r: Row) => r.events[0].protocol;
const issue = (r: Row) =>
  r.integrity.financial !== "matched"
    ? "Missing settlement"
    : r.integrity.delivery === "invalid"
      ? "Invalid delivery"
      : r.integrity.delivery === "validated"
        ? "Validated"
        : "Delivery unknown";
const money = (digits?: string) =>
  digits
    ? (BigInt(digits) / 10000000n).toString() +
      "." +
      (BigInt(digits) % 10000000n)
        .toString()
        .padStart(7, "0")
        .replace(/0+$/, "")
        .padEnd(1, "0") +
      " XLM"
    : "—";
const color = (value: string) =>
  ["matched", "validated"].includes(value)
    ? "good"
    : value === "invalid"
      ? "bad"
      : "warn";
const selected =
  archive.find((r) => issue(r) === "Invalid delivery") ?? archive[0];
function Summary({ row: r }: { row: Row }) {
  return (
    <section className="box">
      <div className="label">Payment DNA　/　{rail(r)}</div>
      <h2>{path(r)}</h2>
      {Object.entries(r.integrity).map(([k, v]) => (
        <div className="row" key={k}>
          <span className="capitalize">{k} integrity</span>
          <code className={color(v)}>{v}</code>
        </div>
      ))}
      <p>
        {r.allocation
          ? "Stellar confirmed " + money(r.allocation.atomic) + ". "
          : "No matched transfer. "}
        {r.integrity.delivery === "invalid"
          ? "The forecast failed the client’s temperature and unit check."
          : r.integrity.delivery === "validated"
            ? "The client validated the forecast."
            : "No client delivery result was recorded."}
      </p>
    </section>
  );
}
function DNA({ row: r }: { row: Row }) {
  const ledger = r.evidence,
    terms = r.events.find(
      (e) => e.observation.kind === "challenge",
    )?.observation;
  const request = r.events.find((e) => e.observation.kind === "request");
  const offset =
    ledger && request
      ? Date.parse(request.at) - Date.parse(ledger.closedAt)
      : 0;
  return (
    <>
      <Link href="/payments">← All payments</Link>
      <h1>Payment DNA</h1>
      <code>{r.trace}</code>
      <div className="columns">
        <Summary row={r} />
        <section className="box">
          <h2>Transfer comparison</h2>
          <div className="row">
            Expected <b>{money(terms?.atomic)}</b>
          </div>
          <div className="row">
            Observed <b>{money(r.allocation?.atomic)}</b>
          </div>
          <small>Expected recipient</small>
          <br />
          <code>{terms?.recipient}</code>
          <p>
            Source · {r.source} / testnet
            <br />
            The receipt links the request to a transaction by client assertion.
          </p>
        </section>
      </div>
      {offset > 0 && (
        <p className="warn">
          Clock discrepancy · The ledger closed {(offset / 1000).toFixed(3)} s
          before the recorded request. The clocks disagree. Settlement latency
          is unknown.
        </p>
      )}
      <div className="columns">
        <section className="box">
          <h2>Application observations</h2>
          <p>Client clock · Expand each observation for its original fields.</p>
          {r.events.map((e) => (
            <details key={e.id} className="stage">
              <summary>
                <b className="capitalize">{e.observation.kind}</b>　
                {("result" in e.observation ? e.observation.result : null) ??
                  e.observation.resource ??
                  money(e.observation.atomic)}
                <small>{e.at} · Client reported</small>
              </summary>
              <pre>{JSON.stringify(e, null, 2)}</pre>
            </details>
          ))}
          <p>Authorization evidence was not retained.</p>
        </section>
        <section className="box">
          <h2>Independent Stellar evidence</h2>
          {ledger ? (
            <>
              <a
                className="good"
                href={
                  "https://stellar.expert/explorer/testnet/tx/" +
                  ledger.transaction
                }
              >
                Ledger {ledger.ledger} ↗
              </a>
              <p>
                <code>{ledger.transaction}</code>
              </p>
              <p>
                Closed {ledger.closedAt}
                <br />
                Retrieved {r.retrieved}
              </p>
              <details>
                <summary>Transfer event and XDR</summary>
                <pre>{JSON.stringify(ledger.transfers, null, 2)}</pre>
              </details>
            </>
          ) : (
            <p>No ledger evidence recorded.</p>
          )}
          <h2>Assessment reasons</h2>
          {Object.values(r.reasons).map((v) => (
            <div key={v}>
              <code>{v}</code>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
function Activity({ rows }: { rows: Row[] }) {
  const settled = rows.filter((r) => r.allocation);
  const minutes = [
    ...new Set(rows.map((r) => r.events[0].at.slice(0, 16))),
  ].sort();
  const values = minutes.map((m) => ({
    time: m.slice(11),
    attempts: rows.filter((r) => r.events[0].at.startsWith(m)).length,
  }));
  return (
    <>
      <div className="stats">
        {[
          ["Attempts", rows.length],
          [
            "Matched transactions",
            new Set(settled.map((r) => r.allocation?.transaction)).size,
          ],
          ...["validated", "invalid", "unknown"].map((k) => [
            k + " delivery",
            settled.filter((r) => r.integrity.delivery === k).length,
          ]),
        ].map(([k, n]) => (
          <div key={k}>
            <small className="capitalize">{k}</small>
            <b>{n}</b>
          </div>
        ))}
      </div>
      <div className="columns">
        <section className="box">
          <h3>Attempts by active minute · UTC</h3>
          <ResponsiveContainer width="100%" height={145}>
            <BarChart data={values}>
              <XAxis dataKey="time" fontSize={11} />
              <Tooltip contentStyle={{ background: "#171a22" }} />
              <Bar dataKey="attempts" fill="#a78bfa" radius={3} />
            </BarChart>
          </ResponsiveContainer>
        </section>
        <section className="box">
          <h3>
            Matched volume ·{" "}
            {money(
              settled
                .reduce((sum, r) => sum + BigInt(r.allocation?.atomic ?? 0), 0n)
                .toString(),
            )}
          </h3>
          {["x402", "mpp"].map((k) => (
            <div className="row" key={k}>
              {k === "mpp" ? "MPP Charge" : "x402 Exact"}
              <code>{rows.filter((r) => rail(r) === k).length} attempts</code>
            </div>
          ))}
          <small>Delivery counts cover matched purchases only.</small>
        </section>
      </div>
    </>
  );
}
export default function Workspace({ view, id }: { view: string; id?: string }) {
  const [q, search] = useState(""),
    [filters, set] = useState<Record<string, string>>({});
  const router = useRouter();
  if (view === "home")
    return (
      <div className="hero">
        <div>
          <span className="label">The machine economy, in focus.</span>
          <h1>
            Every request.
            <br />
            Every payment.
            <br />
            <span style={{ color: "#a78bfa" }}>Every settlement.</span>
          </h1>
          <p>
            Unified payment observability, transaction tracing and
            reconciliation for Stellar's machine economy.
          </p>
          <p>See when an agent paid for an API but received unusable data.</p>
          <div className="flexline">
            <Link className="action primary" href="/explorer">
              Explore payments
            </Link>
            <Link href={"/payments/" + selected.trace}>
              Inspect a payment discrepancy →
            </Link>
            <Link href="/developers">Integrate OrbitLens</Link>
          </div>
        </div>
        <Summary row={selected} />
      </div>
    );
  if (id) {
    const r = archive.find((x) => x.trace === id);
    return r ? (
      <DNA row={r} />
    ) : (
      <p>
        Trace unavailable. <Link href="/payments">Return to payments</Link>
      </p>
    );
  }
  if (view === "developers")
    return (
      <>
        <h1>Integrate OrbitLens</h1>
        <p>
          Build the source package with Node 24. Configure ORBIT_URL and
          ORBIT_TOKEN on the application server.
        </p>
        <pre>
          {
            "npm ci\nnpm run build\nnpm pack\n# In your buyer project\nnpm install /path/to/orbitlens-1.0.0.tgz"
          }
        </pre>
        <h2>Observe an existing buyer</h2>
        <pre>
          {
            'import { observer } from "orbitlens"\nconst emit = observer(crypto.randomUUID(), "x402")\nawait emit({kind:"request",resource:"/forecast"})\n// After settlement, pass the real transaction hash\nawait emit({kind:"receipt",transaction:hash})'
          }
        </pre>
        <p>
          Use mpp for Charge. Send only allowlisted fields. The SDK retries
          telemetry independently. See examples/client.mjs for both official
          payment integrations.
        </p>
        <h2>Testnet CLI</h2>
        <pre>
          {
            "orbitlens doctor\norbitlens pay http://127.0.0.1:4319/x402/forecast --protocol x402 --max 30000 --approve\norbitlens pay http://127.0.0.1:4319/mpp/forecast --protocol mpp --max 20000 --approve"
          }
        </pre>
        <p>
          Configure DEMO_PAYER and DEMO_RECIPIENT for the controlled merchant.
          Limits are in stroops. Only testnet native XLM is supported.
        </p>
        <h2>Collector API</h2>
        <p>
          Under /api/v1 use GET health or public without credentials. With a
          source bearer token POST events, GET traces?page=0, payments,
          analytics or evidence/UUID and POST reconcile/UUID. Ledger matches
          establish transfer facts. Protocol and delivery reports come from the
          client.
        </p>
      </>
    );
  const queue = view === "reconciliation";
  const base = archive.filter((r) => !queue || issue(r) !== "Validated");
  const rows = base
    .filter(
      (r) =>
        (!filters.Protocol || rail(r) === filters.Protocol) &&
        (!filters.Source || r.source === filters.Source) &&
        (!filters.Outcome || issue(r) === filters.Outcome) &&
        JSON.stringify(r).toLowerCase().includes(q.toLowerCase()),
    )
    .sort((a, b) => b.events[0].at.localeCompare(a.events[0].at));
  return (
    <>
      <div className="label">
        Historical evidence　/　
        {filters.Network === "Mainnet" ? "External" : "Controlled testnet"}
      </div>
      <h1 className="capitalize">{view}</h1>
      <div className="flexline">
        {Object.entries({
          Network: ["Testnet", "Mainnet"],
          Protocol: ["x402", "mpp"],
          Source: [...new Set(base.map((r) => r.source))],
          Outcome: [...new Set(base.map(issue))],
        }).map(([name, values]) => (
          <select
            aria-label={name}
            key={name}
            value={filters[name] ?? (name === "Network" ? "Testnet" : "")}
            onChange={(e) => set({ ...filters, [name]: e.target.value })}
          >
            {name !== "Network" && <option value="">All · {name}</option>}
            {values.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        ))}
        <input
          type="search"
          placeholder="Search traces or hashes"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {filters.Network === "Mainnet" ? (
        outside.map((x) => (
          <article key={x.hash}>
            <h2>Agent402 · {x.kind}</h2>
            <p>
              {x.protocol} · Horizon confirmed transaction success only.
              Commercial outcome unknown.
            </p>
            <a href={x.verification}>
              <code>{x.hash}</code>
            </a>
          </article>
        ))
      ) : (
        <>
          <p>
            {rows.length} controlled interactions · Updated{" "}
            {rows
              .map((r) => r.retrieved ?? r.events[0].at)
              .sort()
              .at(-1) ?? "—"}{" "}
            · Excludes public network activity.
          </p>
          {view === "explorer" && <Activity rows={rows} />}
          {view === "playground" && (
            <p>
              Choose an outcome and open any recorded interaction. This replay
              requires no wallet.
            </p>
          )}
          {!rows.length ? (
            <p>No matching traces. Adjust the filters or search.</p>
          ) : (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "Trace",
                      "Protocol",
                      "Resource",
                      "Expected",
                      "Settlement",
                      "Delivery",
                      "Protocol evidence",
                      "Merchant",
                      "UTC",
                      "Source",
                      "Reason",
                    ].map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr
                      key={r.trace}
                      onClick={() => router.push("/payments/" + r.trace)}
                    >
                      <td>
                        <Link className="label" href={"/payments/" + r.trace}>
                          {r.trace.slice(0, 8)} ↗
                        </Link>
                      </td>
                      <td>{rail(r)}</td>
                      <td>{path(r)}</td>
                      <td>
                        {money(
                          r.events.find((e) => e.observation.atomic)
                            ?.observation.atomic,
                        )}
                      </td>
                      <td className={color(r.integrity.financial)}>
                        {r.integrity.financial}
                      </td>
                      <td className={color(r.integrity.delivery)}>
                        {r.integrity.delivery}
                      </td>
                      <td>{r.integrity.protocol}</td>
                      <td>
                        {r.events
                          .find((e) => e.observation.recipient)
                          ?.observation.recipient?.slice(0, 9)}
                      </td>
                      <td>{r.events[0].at.slice(11, 19)}</td>
                      <td>{r.source}</td>
                      <td>{r.reasons.delivery}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}
