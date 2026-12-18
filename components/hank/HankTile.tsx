"use client";
import Link from "next/link";
import { nextUp, petEmoji } from "@/lib/hank";
import { prettyDate } from "@/lib/time";
import { useHank } from "./useHank";

type H = ReturnType<typeof useHank>;

/** One pet's row: today's checklist and the next thing coming up. */
function PetRow({ h }: { h: H }) {
  if (!h.pet) return null;
  const done = h.items.filter((i) => h.checked.has(i.id)).length;
  const coming = nextUp(h.meds, h.visits, h.today, (d) => prettyDate(d, h.today));
  return (
    <div className="py-3 first:pt-0 last:pb-0" aria-label={`${h.pet.name} today`} role="group">
      <div className="mb-2 flex items-baseline justify-between">
        <Link href={`/pets?pet=${h.pet.id}`} className="-my-3 inline-block py-3 font-semibold underline-offset-2 hover:underline">
          {petEmoji(h.pet)} {h.pet.name}
          {h.items.length > 0 && (
            <span className="tnum ml-1 text-sm font-normal text-stone-500">
              {done}/{h.items.length}
            </span>
          )}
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
              aria-label={`${h.pet!.name}: ${i.label}`}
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
      {coming && <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">{coming}</p>}
    </div>
  );
}

function OtherPet({ id }: { id: string }) {
  const h = useHank({ petId: id });
  return h.loaded ? <PetRow h={h} /> : null;
}

/** Today: every pet's daily checklist (first pet's data comes with the pet list). */
export function HankTile() {
  const h = useHank();
  if (!h.loaded) return null;
  if (!h.pet) {
    return (
      <Link href="/pets" className="card flex min-h-14 items-center justify-between border-dashed px-4 text-stone-600 dark:text-stone-400">
        <span>🐾 Set up your pets: daily checklist, meds, vet, weight</span>
        <span aria-hidden>→</span>
      </Link>
    );
  }
  return (
    <section className="card p-4" aria-label="Pets today">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{h.pets.length > 1 ? "Pets" : h.pet.name}</h2>
        <Link href="/pets" className="-my-3 inline-block px-1 py-3 text-sm text-stone-500 underline-offset-2 hover:underline">
          Open
        </Link>
      </div>
      <div className="divide-y divide-stone-100 dark:divide-stone-800">
        <PetRow h={h} />
        {h.pets.slice(1).map((p) => (
          <OtherPet key={p.id} id={p.id} />
        ))}
      </div>
    </section>
  );
}
