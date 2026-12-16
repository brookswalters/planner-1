"use client";
import Link from "next/link";
import { countdowns, upcomingPlans } from "@/lib/us";
import { daysBetween, formatClock, prettyDate } from "@/lib/time";
import { useUs } from "./useUs";

/** Today: the next date to count down to (within 30 days), the next plan (within a week), and what's on you. Only once paired. */
export function UsTile() {
  const u = useUs();
  if (!u.loaded || !u.paired) return null;
  const cd = countdowns(u.dates, u.today).find((x) => x.c.days <= 30);
  const plan = upcomingPlans(u.items, u.today).find((p) => p.day && daysBetween(u.today, p.day) <= 7);
  const mine = u.items.filter((i) => i.kind === "handle" && !i.done && i.who === u.userId).length;
  if (!cd && !plan && !mine) return null;
  return (
    <section className="card space-y-1 p-4" aria-label="Us">
      <Link href="/us" className="font-semibold underline-offset-2 hover:underline">
        🫶 You &amp; {u.partner}
      </Link>
      <ul className="space-y-0.5 text-sm text-stone-600 dark:text-stone-300">
        {cd && (
          <li>
            {cd.d.title}: <span className="font-medium">{cd.c.label}</span>
          </li>
        )}
        {plan && (
          <li>
            {plan.title} · {prettyDate(plan.day!, u.today)}
            {plan.start_time ? ` ${formatClock(+plan.start_time.slice(0, 2) * 60 + +plan.start_time.slice(3, 5))}` : ""}
          </li>
        )}
        {mine > 0 && (
          <li>
            {mine} thing{mine === 1 ? "" : "s"} on you
          </li>
        )}
      </ul>
    </section>
  );
}
