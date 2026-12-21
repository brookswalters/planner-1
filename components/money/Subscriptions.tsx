"use client";
import { useMemo, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { money, shortDay, type Recurring } from "@/lib/money";
import {
  billName,
  findSubscriptions,
  foundMonthly,
  looksLikeCard,
  type Found,
} from "@/lib/money-merchants";
import type { MoneyApi } from "./useMoney";

const cents = (n: number) => money(n, { cents: true });

/** Bills: repeating charges in your transactions that aren't bills yet, and bills whose price changed. Worked out on this device. */
export function Subscriptions({
  api,
  today,
  onAdd,
}: {
  api: MoneyApi;
  today: string;
  onAdd: (draft: Partial<Recurring>) => void;
}) {
  const { found, changes } = useMemo(
    () => findSubscriptions(api.txns, api.recurring, api.merchants, today),
    [api.txns, api.recurring, api.merchants, today],
  );
  const [error, setError] = useState<string | null>(null);
  if (!found.length && !changes.length) return null;

  const notSub = async (f: Found) => {
    const err = await api.run((sb) =>
      sb
        .from("money_merchants")
        .upsert({ key: f.key, not_sub: true }, { onConflict: "user_id,key" }),
    );
    setError(err);
  };
  const add = (f: Found) =>
    onAdd({
      name: billName(f.name),
      amount: -f.amount,
      kind: "bill",
      freq: f.cadence,
      day: f.cadence === "monthly" ? Number(f.next.slice(8)) : null,
      anchor: f.cadence === "yearly" ? f.next : null,
      category: f.category === "Other" ? null : f.category,
      in_forecast: !looksLikeCard(f.account), // charged to a card: not paid from checking
    });
  const updatePrice = async (bill: Recurring, charged: number) => {
    const err = await api.run((sb) =>
      sb.from("money_recurring").update({ amount: -charged }).eq("id", bill.id),
    );
    setError(err);
  };

  return (
    <section className="card space-y-3 p-4" aria-label="Subscriptions found">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">Subscriptions found</h2>
        {found.length > 0 && (
          <span className="tnum text-sm text-stone-500">
            about {money(foundMonthly(found))} a month
          </span>
        )}
      </div>
      {changes.length > 0 && (
        <ul className="space-y-2">
          {changes.map((c) => (
            <li
              key={c.bill.id}
              className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-2 dark:bg-amber-950"
            >
              <span className="min-w-0 flex-1 text-sm">
                <strong>{c.bill.name}</strong> charged{" "}
                <span className="tnum">{cents(c.charged)}</span> on{" "}
                {shortDay(c.on)}; the bill says{" "}
                <span className="tnum">{cents(Math.abs(c.bill.amount))}</span>.
              </span>
              <button
                className="btn-outline shrink-0"
                onClick={() => void updatePrice(c.bill, c.charged)}
              >
                Update bill
              </button>
            </li>
          ))}
        </ul>
      )}
      {found.length > 0 && (
        <>
          <p className="text-sm text-stone-500">
            Repeating charges in your transactions that aren&apos;t in your
            bills yet.
          </p>
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {found.map((f) => (
              <li
                key={f.key}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">
                    {billName(f.name)}
                    {f.isNew && (
                      <span className="ml-2 inline-block whitespace-nowrap rounded bg-blue-50 px-1.5 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                        New
                      </span>
                    )}
                    {f.previous != null && f.amount > f.previous && (
                      <span className="ml-2 inline-block whitespace-nowrap rounded bg-red-50 px-1.5 py-0.5 text-xs font-medium text-red-700 dark:bg-red-950 dark:text-red-300">
                        Up from {cents(f.previous)}
                      </span>
                    )}
                  </span>
                  <span className="block text-sm text-stone-500">
                    <span className="tnum">{cents(f.amount)}</span>{" "}
                    {f.cadence === "monthly" ? "a month" : "a year"} · last{" "}
                    {shortDay(f.last)} · next about {shortDay(f.next)}
                    {f.account ? ` · ${f.account}` : ""}
                  </span>
                </span>
                <span className="flex shrink-0 gap-1">
                  {
                    <button
                      className="btn-outline"
                      onClick={() => add(f)}
                      aria-label={`Add ${billName(f.name)} to bills`}
                    >
                      + Bill
                    </button>
                  }
                  <button
                    className="btn-ghost"
                    onClick={() => void notSub(f)}
                    aria-label={`${billName(f.name)} isn't a subscription`}
                  >
                    Not one
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </section>
  );
}

/** Spending: your category rules and the merchants you said aren't subscriptions, each one undoable. */
export function MerchantRules({
  api,
  open,
  onClose,
}: {
  api: MoneyApi;
  open: boolean;
  onClose: () => void;
}) {
  const rules = api.merchants.filter((m) => m.category);
  const notSubs = api.merchants.filter((m) => m.not_sub);
  const clear = (key: string, field: "category" | "not_sub") => {
    const m = api.merchants.find((x) => x.key === key)!;
    const keep = field === "category" ? m.not_sub : !!m.category;
    return api.run((sb) =>
      keep
        ? sb
            .from("money_merchants")
            .update(
              field === "category" ? { category: null } : { not_sub: false },
            )
            .eq("key", key)
        : sb.from("money_merchants").delete().eq("key", key),
    );
  };
  const name = (k: string) => k.replace(/\b\w/g, (c) => c.toUpperCase());
  return (
    <Sheet open={open} onClose={onClose} title="Merchant rules">
      <div className="space-y-4">
        <section aria-label="Category rules">
          <h3 className="font-semibold">Category rules</h3>
          {rules.length === 0 ? (
            <p className="text-sm text-stone-500">
              None yet. Change a transaction&apos;s category and tick
              &ldquo;Always put … in …&rdquo;.
            </p>
          ) : (
            <ul className="divide-y divide-stone-100 dark:divide-stone-800">
              {rules.map((r) => (
                <li key={r.key} className="flex min-h-11 items-center gap-2">
                  <span className="flex-1">
                    {name(r.key)}{" "}
                    <span className="text-stone-500">→ {r.category}</span>
                  </span>
                  <button
                    className="flex h-11 w-11 items-center justify-center rounded-full text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
                    aria-label={`Remove rule for ${name(r.key)}`}
                    onClick={() => void clear(r.key, "category")}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-xs text-stone-500">
            Removing a rule leaves past transactions as they are; new imports
            keep Rocket Money&apos;s category.
          </p>
        </section>
        {notSubs.length > 0 && (
          <section aria-label="Not subscriptions">
            <h3 className="font-semibold">Not subscriptions</h3>
            <ul className="divide-y divide-stone-100 dark:divide-stone-800">
              {notSubs.map((r) => (
                <li key={r.key} className="flex min-h-11 items-center gap-2">
                  <span className="flex-1">{name(r.key)}</span>
                  <button
                    className="flex h-11 w-11 items-center justify-center rounded-full text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
                    aria-label={`Offer ${name(r.key)} again`}
                    onClick={() => void clear(r.key, "not_sub")}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Sheet>
  );
}
