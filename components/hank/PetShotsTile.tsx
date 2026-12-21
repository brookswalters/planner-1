"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import type { Pet } from "@/lib/hank";
import { shotItems, shotLine, type PetShot, type ShotItem } from "@/lib/pet-shots";
import { supabaseBrowser } from "@/lib/supabase/client";
import { prettyDateYear } from "@/lib/time";

const seenKey = (uid: string) => `lifehub:petshot-seen:${uid}`;
const mark = (i: ShotItem) => `${i.due}:${i.state}`;
function readSeen(uid: string): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(seenKey(uid)) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

/** Today: pet vaccines and checkups due in the next 30 days or already due, for every pet. Got it hides one until it's due. */
export function PetShotsTile() {
  const { userId, today, tasksVersion } = useData();
  const [rows, setRows] = useState<ShotItem[] | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    const sb = supabaseBrowser();
    Promise.all([sb.from("pets").select("id, name"), sb.from("pet_shots").select("*")]).then(([p, s]) => {
      if (!live || s.error) return;
      const seen = readSeen(userId);
      const items = shotItems((s.data ?? []) as PetShot[], (p.data ?? []) as Pet[], today).filter((i) => (i.state === "due" || i.state === "soon") && seen[i.shot.id] !== mark(i));
      setRows(items);
    });
    return () => {
      live = false;
    };
  }, [userId, today, tasksVersion]);

  if (!rows?.length || !userId) return null;
  const gotIt = (i: ShotItem) => {
    const seen = readSeen(userId);
    seen[i.shot.id] = mark(i);
    localStorage.setItem(seenKey(userId), JSON.stringify(seen));
    setRows((rs) => (rs ?? []).filter((x) => x.shot.id !== i.shot.id));
  };
  const shown = rows.slice(0, 3);
  return (
    <section className="card p-4" aria-label="Pet vaccines">
      <p className="font-semibold">Pet vaccines & checkups</p>
      <ul className="mt-1 space-y-2">
        {shown.map((i) => (
          <li key={i.shot.id} className="flex items-center gap-2">
            <Link className="min-w-0 flex-1" href={`/pets?pet=${i.shot.pet_id}`}>
              <p className="truncate font-medium">
                {i.pet?.name ?? "Pet"}: {i.shot.name}
              </p>
              <p className="text-sm text-stone-500">{shotLine(i, (d) => prettyDateYear(d, today))}</p>
            </Link>
            <button className="btn-ghost min-h-10 px-2 text-sm" onClick={() => gotIt(i)} aria-label={`Got it: ${i.pet?.name ?? "Pet"} ${i.shot.name}`}>
              Got it
            </button>
          </li>
        ))}
      </ul>
      {rows.length > shown.length && <p className="mt-2 text-sm text-stone-500">And {rows.length - shown.length} more on Pets.</p>}
    </section>
  );
}
