"use client";
import Link from "next/link";
import { useData } from "@/components/DataProvider";
import { money } from "@/lib/money";
import { radarSum } from "@/lib/radar";
import { prettyDate } from "@/lib/time";
import { RADAR_ICON } from "./RadarView";
import { useRadar } from "./useRadar";

/** Today: what's due in the next 7 days (hidden when nothing is). */
export function RadarTile() {
  const { today } = useData();
  const items = useRadar(7);
  if (!items?.length) return null;
  const sum = radarSum(items, today, 7);
  return (
    <section className="card p-4" aria-label="Due this week">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <Link href="/radar" className="-my-3 inline-block py-3 font-semibold underline-offset-2 hover:underline">
          Due this week
        </Link>
        {sum.dollars > 0 && <span className="tnum text-sm text-stone-500">{money(sum.dollars)}</span>}
      </div>
      <ul className="space-y-1 text-sm">
        {items.slice(0, 4).map((i) => (
          <li key={i.key} className="flex items-center gap-2">
            <span aria-hidden>{RADAR_ICON[i.kind]}</span>
            <span className="min-w-0 flex-1 truncate">{i.title}</span>
            <span className="shrink-0 text-stone-500">{prettyDate(i.day, today)}</span>
          </li>
        ))}
      </ul>
      {items.length > 4 && (
        <Link href="/radar" className="mt-1 inline-block text-sm font-medium text-green-800 underline-offset-2 hover:underline dark:text-green-400">
          {items.length - 4} more →
        </Link>
      )}
    </section>
  );
}
