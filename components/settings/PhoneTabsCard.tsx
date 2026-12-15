"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { TAB_OPTIONS, phoneTabs, readTabs, saveTabs } from "@/components/phoneTabs";

/** Settings: the three middle tabs of the phone tab bar. Saved on this device. */
export function PhoneTabsCard() {
  const { profile } = useData();
  const home = profile?.home === "lists" ? "/lists" : "/today";
  const [saved, setSaved] = useState<string[] | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setSaved(readTabs()), 0);
    return () => clearTimeout(t);
  }, []);
  const tabs = phoneTabs(home, saved);
  const homeLabel = TAB_OPTIONS.find((o) => o.href === home)?.label;

  const pick = (slot: number, href: string) => {
    const next = [...tabs];
    const other = next.indexOf(href);
    if (other !== -1) next[other] = next[slot]; // picking one that's already a tab swaps the two
    next[slot] = href;
    setSaved(next);
    saveTabs(next);
  };

  return (
    <section className="card space-y-3 p-4" aria-label="Phone tabs">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Phone tabs</h2>
      <p className="text-sm text-stone-500">
        The tab bar on your phone: {homeLabel} first, then these three, then More. Saved on this device.
      </p>
      <div className="grid grid-cols-3 gap-2">
        {tabs.map((h, i) => (
          <label key={i} className="text-sm">
            <span className="mb-1 block text-stone-500">Tab {i + 2}</span>
            <select className="input" value={h} onChange={(e) => pick(i, e.target.value)} aria-label={`Tab ${i + 2}`}>
              {TAB_OPTIONS.filter((o) => o.href !== home).map((o) => (
                <option key={o.href} value={o.href}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </section>
  );
}
