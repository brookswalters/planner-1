"use client";
import Link from "next/link";
import { useState } from "react";
import { useData } from "@/components/DataProvider";
import { money } from "@/lib/money";
import { RADAR_DAYS, radarSum, type RadarKind } from "@/lib/radar";
import { daysBetween, prettyDate } from "@/lib/time";
import { useRadar } from "./useRadar";

export const RADAR_ICON: Record<RadarKind, string> = { bill: "🧾", subscription: "🔁", car: "🚗", refill: "💊", pet: "🐾", document: "📄" };
const FILTERS: { id: RadarKind | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "bill", label: "Bills" },
  { id: "subscription", label: "Subscriptions" },
  { id: "car", label: "Car" },
  { id: "refill", label: "Refills" },
  { id: "pet", label: "Pets" },
  { id: "document", label: "Documents" },
];

/** Everything coming due in the next 30 days, in one list. */
export function RadarView() {
  const { today } = useData();
  const items = useRadar();
  const [only, setOnly] = useState<RadarKind | "all">("all");
  const shown = (items ?? []).filter((i) => only === "all" || i.kind === only);
  const week = items ? radarSum(items, today, 7) : null;
  const month = items ? radarSum(items, today, RADAR_DAYS) : null;
  const groups: { label: string; rows: typeof shown }[] = [
    { label: "This week", rows: shown.filter((i) => daysBetween(today, i.day) <= 7) },
    { label: "Later this month", rows: shown.filter((i) => daysBetween(today, i.day) > 7) },
  ];
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Bills &amp; renewals</h1>
        <p className="text-stone-500">The next {RADAR_DAYS} days: bills, subscriptions, car dates, refills, pet meds, and warranties and IDs running out.</p>
      </header>
      {week && month && (
        <div className="grid grid-cols-2 gap-3">
          <div className="card p-4">
            <div className="text-sm text-stone-500">Next 7 days</div>
            <div className="tnum text-2xl font-semibold">{money(week.dollars)}</div>
            <div className="text-sm text-stone-500">
              {week.count} thing{week.count === 1 ? "" : "s"} due
            </div>
          </div>
          <div className="card p-4">
            <div className="text-sm text-stone-500">Next {RADAR_DAYS} days</div>
            <div className="tnum text-2xl font-semibold">{money(month.dollars)}</div>
            <div className="text-sm text-stone-500">
              {month.count} thing{month.count === 1 ? "" : "s"} due
            </div>
          </div>
        </div>
      )}
      <div className="flex gap-1 overflow-x-auto pb-1" role="group" aria-label="Show">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            aria-pressed={only === f.id}
            onClick={() => setOnly(f.id)}
            className={`min-h-10 shrink-0 rounded-full border px-3 text-sm ${only === f.id ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900" : "border-stone-300 text-stone-600 dark:border-stone-700 dark:text-stone-300"}`}
          >
            {f.label}
          </button>
        ))}
      </div>
      {items === null ? (
        <p className="text-stone-500">Loading…</p>
      ) : shown.length === 0 ? (
        <p className="card p-4 text-stone-500">
          Nothing due. Bills come from <Link href="/money" className="underline">Money</Link>, renewals from <Link href="/car" className="underline">Car</Link>, refills from{" "}
          <Link href="/health" className="underline">Health</Link> and <Link href="/pets" className="underline">Pets</Link>, expiry dates from{" "}
          <Link href="/documents" className="underline">Documents</Link>.
        </p>
      ) : (
        groups.map(
          (g) =>
            g.rows.length > 0 && (
              <section key={g.label} className="card p-0" aria-label={g.label}>
                <h2 className="px-4 pb-1 pt-3 text-sm font-semibold uppercase tracking-wide text-stone-500">{g.label}</h2>
                <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                  {g.rows.map((i) => (
                    <li key={i.key}>
                      <Link href={i.href} className="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-stone-50 dark:hover:bg-stone-900">
                        <span aria-hidden className="text-xl">
                          {RADAR_ICON[i.kind]}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{i.title}</span>
                          <span className="block truncate text-sm text-stone-500">
                            {prettyDate(i.day, today)}
                            {i.note ? ` · ${i.note}` : ""}
                          </span>
                        </span>
                        {i.amount != null && <span className="tnum shrink-0 font-medium">{money(i.amount)}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ),
        )
      )}
      <p className="text-xs text-stone-500">Worked out on this device from your own Money, Car, Health, Pets and Documents screens. None of it is sent anywhere.</p>
    </div>
  );
}
