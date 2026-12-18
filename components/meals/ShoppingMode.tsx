"use client";
import { useEffect, useState } from "react";
import { useWakeLock } from "@/components/useWakeLock";
import { groupByAisle } from "@/lib/meals";
import type { MealsApi } from "./useMeals";

/** Full screen for the store: big rows by aisle, checked things drop into "In the cart", and the screen stays on. */
export function ShoppingMode({ m, onExit }: { m: MealsApi; onExit: () => void }) {
  useWakeLock();
  const [showCart, setShowCart] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onExit();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onExit]);

  const left = m.groceries.filter((g) => !g.checked);
  const cart = m.groceries.filter((g) => g.checked);
  const groups = groupByAisle(left);
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-stone-50 pb-safe pt-safe dark:bg-stone-950"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping mode"
    >
      <header className="flex items-center gap-3 border-b border-stone-200 px-4 py-3 dark:border-stone-800">
        <div className="min-w-0 flex-1">
          <div className="text-xl font-bold">🛒 Shopping</div>
          <div className="text-sm text-stone-500" aria-live="polite">
            {left.length ? `${left.length} to get · ${cart.length} in the cart` : "All done!"}
          </div>
        </div>
        <button className="btn-primary min-h-12 px-5 text-lg" onClick={onExit}>
          Done
        </button>
      </header>
      <div className="flex-1 overflow-y-auto px-4 pb-8">
        {left.length === 0 && (
          <p className="py-10 text-center text-2xl">{m.groceries.length ? "Everything's in the cart. 🎉" : "The list is empty."}</p>
        )}
        {groups.map(([aisle, items]) => (
          <section key={aisle} className="mt-4" aria-label={aisle}>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{aisle}</h2>
            <ul>
              {items.map((g) => (
                <li key={g.id} className="border-b border-stone-200 last:border-0 dark:border-stone-800">
                  <label className="flex min-h-16 cursor-pointer items-center gap-4 py-2 text-2xl">
                    <input type="checkbox" className="h-8 w-8 shrink-0 accent-amber-700" checked={false} onChange={() => void m.grocery.toggle(g)} />
                    <span className="min-w-0 flex-1">
                      {g.name}
                      {g.qty && <span className="tnum ml-2 text-lg text-stone-500">{g.qty}</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {cart.length > 0 && (
          <section className="mt-6" aria-label="In the cart">
            <button className="btn-ghost min-h-12 w-full justify-between text-base" aria-expanded={showCart} onClick={() => setShowCart(!showCart)}>
              <span>In the cart ({cart.length})</span>
              <span aria-hidden>{showCart ? "▴" : "▾"}</span>
            </button>
            {showCart && (
              <ul>
                {cart.map((g) => (
                  <li key={g.id}>
                    <label className="flex min-h-14 cursor-pointer items-center gap-4 text-xl text-stone-400 line-through">
                      <input type="checkbox" className="h-7 w-7 shrink-0 accent-amber-700" checked onChange={() => void m.grocery.toggle(g)} />
                      <span>{g.name}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
