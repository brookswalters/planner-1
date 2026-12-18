"use client";
import { useCallback, useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import type { CardsResponse } from "@/lib/cards";
import { prettyDate } from "@/lib/time";

const FRESH_MS = 15 * 60_000; // Card Vault is asked at most every 15 minutes per device
const UNLINKED_MS = 24 * 60 * 60_000;
const BACK_MS = 60_000; // coming back to the app asks again if it's been a minute (you may have shipped in Card Vault)
type Cached = { at: number; data: CardsResponse };

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

function readCache(key: string): Cached | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as Cached | null;
  } catch {
    return null;
  }
}

/** Today: Card Vault's selling queue at a glance. Hidden for anyone without a Card Vault account. */
export function CardsTile() {
  const { userId, today } = useData();
  const key = userId ? `lifehub:cards:${userId}` : null;
  const [data, setData] = useState<CardsResponse | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  /** maxAge: how old the saved numbers may be before Card Vault is asked again (0 = ask now). */
  const load = useCallback(
    async (maxAge?: number) => {
      if (!key) return;
      const cached = readCache(key);
      if (cached) setData(cached.data);
      const limit = maxAge ?? (cached?.data.linked === false ? UNLINKED_MS : FRESH_MS);
      if (cached && Date.now() - cached.at < limit) return;
      setBusy(true);
      const res = await fetch("/api/cards").catch(() => null);
      setBusy(false);
      if (!res?.ok) {
        setError(!!cached?.data.linked);
        return;
      }
      const fresh = (await res.json()) as CardsResponse;
      localStorage.setItem(key, JSON.stringify({ at: Date.now(), data: fresh } satisfies Cached));
      setData(fresh);
      setError(false);
    },
    [key],
  );

  useEffect(() => {
    // Shows the saved numbers at once, then asks Card Vault if they're stale.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const changed = () => void load(0);
    // Back from Card Vault (another tab or app): pick up anything shipped there.
    const back = () => {
      if (document.visibilityState === "visible" && readCache(key ?? "")?.data.linked) void load(BACK_MS);
    };
    window.addEventListener("lifehub:cards-changed", changed);
    document.addEventListener("visibilitychange", back);
    return () => {
      window.removeEventListener("lifehub:cards-changed", changed);
      document.removeEventListener("visibilitychange", back);
    };
  }, [load, key]);

  if (!data?.linked) return null;
  const open = (path = "/selling") => (data.appUrl ? `${data.appUrl.replace(/\/$/, "")}${path}` : null);
  const stats = [
    { label: "To list", value: String(data.toList) },
    { label: "Listed", value: String(data.listed), sub: data.listed ? `${usd(data.asking)} asking` : undefined },
    { label: "To ship", value: String(data.toShip.length), warn: data.toShip.length > 0 },
    { label: "Sold this month", value: String(data.soldMonth), sub: data.soldMonth ? `${usd(data.netMonth)} net` : undefined },
  ];
  return (
    <section className="card p-4" aria-label="Sports cards">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
          <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-violet-600 align-middle" aria-hidden />
          Cards
        </h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void load(0)}
            disabled={busy}
            aria-label={busy ? "Refreshing cards" : "Refresh cards"}
            title="Refresh from Card Vault"
            className="-my-1 flex size-11 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100 disabled:opacity-60 dark:hover:bg-stone-800"
          >
            <span className={busy ? "inline-block animate-spin" : "inline-block"} aria-hidden>
              ↻
            </span>
          </button>
          {open() && (
            <a href={open()!} target="_blank" rel="noopener noreferrer" className="-my-3 inline-block py-3 text-sm text-stone-500 underline-offset-2 hover:underline">
              Card Vault ↗
            </a>
          )}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label}>
            <dt className="text-xs text-stone-500">{s.label}</dt>
            <dd className={`tnum text-2xl font-bold leading-tight ${s.warn ? "text-violet-700 dark:text-violet-400" : ""}`}>{s.value}</dd>
            {s.sub && <dd className="tnum text-xs text-stone-500">{s.sub}</dd>}
          </div>
        ))}
      </dl>
      {data.toShip.length > 0 && (
        <ul className="mt-3 divide-y divide-stone-100 border-t border-stone-100 text-sm dark:divide-stone-800 dark:border-stone-800">
          {data.toShip.slice(0, 4).map((i) => {
            const href = open(i.path);
            const late = !!i.sold_on && i.sold_on < today;
            const body = (
              <>
                <span className="min-w-0 flex-1 truncate">{i.title}</span>
                <span className={`shrink-0 text-xs ${late ? "font-medium text-red-700 dark:text-red-400" : "text-stone-500"}`}>
                  sold {i.sold_on ? prettyDate(i.sold_on, today).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase()) : ""}
                </span>
              </>
            );
            return (
              <li key={i.ref}>
                {href ? (
                  <a href={href} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-2">
                    {body}
                  </a>
                ) : (
                  <div className="flex min-h-11 items-center gap-2">{body}</div>
                )}
              </li>
            );
          })}
          {data.toShip.length > 4 && <li className="py-2 text-stone-500">+{data.toShip.length - 4} more</li>}
        </ul>
      )}
      {error && <p className="mt-2 text-xs text-stone-500">Couldn’t reach Card Vault. Showing the last numbers.</p>}
    </section>
  );
}
