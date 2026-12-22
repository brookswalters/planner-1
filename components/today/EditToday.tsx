"use client";
import { Sheet } from "@/components/Sheet";
import { DEFAULT_LAYOUT, isDefault, move, tileInfo, toggle, type Layout } from "@/lib/today-layout";

/** Show, hide and reorder Today's tiles. Changes apply as you make them. */
export function EditToday({ layout, save, synced, onClose }: { layout: Layout; save: (l: Layout) => void; synced: boolean; onClose: () => void }) {
  const shown = layout.order.length - layout.hidden.length;
  return (
    <Sheet open onClose={onClose} title="Edit Today">
      <div className="space-y-3">
        <p className="text-sm text-stone-500">
          Top 3, the brain dump, the timeline and your tasks always stay. Untick a tile to hide it; the arrows move it. Most tiles only show up when they have something for you.
        </p>
        {!synced && (
          <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            Saved on this device only. Run <code>supabase/migrations/20270212000000_today_layout.sql</code> in Supabase to keep your phone and computer the same.
          </p>
        )}
        <ol className="divide-y divide-stone-100 rounded-xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800" aria-label="Today's tiles">
          {layout.order.map((id, i) => {
            const t = tileInfo(id);
            const on = !layout.hidden.includes(id);
            return (
              <li key={id} className={`flex items-center gap-2 px-3 py-2 ${on ? "" : "opacity-50"}`}>
                <label className="flex min-w-0 flex-1 items-center gap-3">
                  <input type="checkbox" className="h-5 w-5 shrink-0" checked={on} onChange={() => save(toggle(layout, id))} aria-label={`Show ${t.label}`} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      <span aria-hidden>{t.emoji}</span> {t.label}
                    </span>
                    <span className="block text-xs text-stone-500">{t.when}</span>
                  </span>
                </label>
                <button type="button" className="btn-ghost h-10 w-10 shrink-0 p-0" disabled={i === 0} onClick={() => save(move(layout, id, -1))} aria-label={`Move ${t.label} up`}>
                  ↑
                </button>
                <button type="button" className="btn-ghost h-10 w-10 shrink-0 p-0" disabled={i === layout.order.length - 1} onClick={() => save(move(layout, id, 1))} aria-label={`Move ${t.label} down`}>
                  ↓
                </button>
              </li>
            );
          })}
        </ol>
        <div className="flex items-center gap-2">
          <span className="mr-auto text-sm text-stone-500">
            {shown} of {layout.order.length} shown
          </span>
          {!isDefault(layout) && (
            <button type="button" className="btn-ghost" onClick={() => save(DEFAULT_LAYOUT)}>
              Reset to default
            </button>
          )}
          <button type="button" className="btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Sheet>
  );
}
