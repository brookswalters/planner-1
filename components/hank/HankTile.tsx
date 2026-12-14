"use client";
import Link from "next/link";
import { nextUp } from "@/lib/hank";
import { prettyDate } from "@/lib/time";
import { useHank } from "./useHank";

/** Today: Hank's daily checklist and the next thing coming up. */
export function HankTile() {
  const h = useHank();
  if (!h.loaded) return null;
  if (!h.pet) {
    return (
      <Link href="/hank" className="card flex min-h-14 items-center justify-between border-dashed px-4 text-stone-600 dark:text-stone-400">
        <span>🐕 Set up Hank&apos;s page: daily checklist, meds, vet, weight</span>
        <span aria-hidden>→</span>
      </Link>
    );
  }
  const done = h.items.filter((i) => h.checked.has(i.id)).length;
  const coming = nextUp(h.meds, h.visits, h.today, (d) => prettyDate(d, h.today));
  return (
    <section className="card p-4" aria-label={`${h.pet.name} today`}>
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
          {h.pet.name}{" "}
          {h.items.length > 0 && (
            <span className="tnum normal-case">
              · {done}/{h.items.length}
            </span>
          )}
        </h2>
        <Link href="/hank" className="text-sm text-stone-500 underline-offset-2 hover:underline">
          Open
        </Link>
      </div>
      <div className="flex flex-wrap gap-2">
        {h.items.map((i) => {
          const on = h.checked.has(i.id);
          return (
            <button
              key={i.id}
              onClick={() => h.toggle(i.id)}
              aria-pressed={on}
              className={`min-h-11 rounded-full border px-4 text-sm font-medium transition ${
                on
                  ? "border-orange-500 bg-orange-500 text-white"
                  : "border-stone-300 text-stone-700 dark:border-stone-700 dark:text-stone-300"
              }`}
            >
              {on ? "✓ " : ""}
              {i.label}
            </button>
          );
        })}
      </div>
      {coming && <p className="mt-3 text-sm text-stone-600 dark:text-stone-400">{coming}</p>}
    </section>
  );
}
