"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { money, num } from "@/lib/money";

type Paid = { entryId: string; name: string; amount: number; category: string; account: string | null; on: string };

// After a "Pay <bill>" task is checked off, offer a one-tap "log payment" that writes the transaction.
export function MoneyPaidToast() {
  const [supabase] = useState(supabaseBrowser);
  const [paid, setPaid] = useState<Paid | null>(null);
  const [amount, setAmount] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  useEffect(() => {
    const onPaid = async (e: Event) => {
      const entryId = (e as CustomEvent<{ entryId: string }>).detail?.entryId;
      if (!entryId) return;
      const { data } = await supabase
        .from("money_entries")
        .select("id, name, amount, kind, on_date, money_recurring(category)")
        .eq("id", entryId)
        .maybeSingle();
      if (!data) return;
      const rec = data.money_recurring as unknown as { category: string | null } | null;
      const amt = Math.abs(num(data.amount));
      setPaid({ entryId, name: data.name, amount: amt, category: data.kind === "card" ? "Credit Card Payment" : rec?.category || "Bills", account: null, on: data.on_date });
      setAmount(amt ? amt.toFixed(2) : "");
      setState("idle");
    };
    window.addEventListener("lifehub:bill-paid", onPaid);
    return () => window.removeEventListener("lifehub:bill-paid", onPaid);
  }, [supabase]);

  useEffect(() => {
    if (state !== "saved") return;
    const t = setTimeout(() => setPaid(null), 1800);
    return () => clearTimeout(t);
  }, [state]);

  if (!paid) return null;
  const amt = Math.abs(Number(amount));
  const log = async () => {
    if (!amt) return;
    setState("saving");
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
    const { error } = await supabase.from("transactions").insert({
      posted_on: today,
      description: paid.name,
      category: paid.category,
      amount: -amt,
      account: paid.account,
      source: "bill",
      import_key: `bill|${paid.entryId}`,
    });
    if (!error && amt !== paid.amount) await supabase.from("money_entries").update({ amount: -amt }).eq("id", paid.entryId);
    setState(error ? "error" : "saved");
  };

  return (
    <div className="fixed inset-x-3 bottom-20 z-40 mx-auto max-w-md md:bottom-6" role="status" data-testid="money-paid-toast">
      <div className="card flex flex-wrap items-center gap-2 p-3 shadow-lg">
        {state === "saved" ? (
          <p className="flex-1 text-sm">Logged {money(amt, { cents: true })} for {paid.name}.</p>
        ) : (
          <>
            <p className="min-w-0 flex-1 text-sm">
              Paid <b>{paid.name}</b>? Log it:
            </p>
            <label className="flex items-center gap-1 text-sm">
              $
              <input
                className="input w-24! tnum"
                inputMode="decimal"
                aria-label="Amount paid"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <button className="btn btn-primary" disabled={!amt || state === "saving"} onClick={log}>
              Log {amt ? money(amt, { cents: true }) : ""} payment
            </button>
            <button className="btn btn-ghost" onClick={() => setPaid(null)} aria-label="Dismiss">
              Not now
            </button>
            {state === "error" && <p className="w-full text-sm text-red-600">Couldn’t save. Try again.</p>}
          </>
        )}
      </div>
    </div>
  );
}
