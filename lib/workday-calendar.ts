import { addDays } from "@/lib/time";
import { clock, mins, onCallDay, patchDays, type WorkSchedule } from "@/lib/workday";

/** All-day calendar items for on-call days and patching days in [from, to]. */
export function workCalendarItems(s: WorkSchedule, from: string, to: string) {
  const out: { id: string; day: string; title: string }[] = [];
  if (s.oncall_next || s.oncall_extra?.length)
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const oc = onCallDay(s, d);
      if (oc) out.push({ id: `oc:${d}`, day: d, title: oc === "starts" ? `📟 On call from ${clock(mins(s.oncall_start)!)}` : oc === "ends" ? "📟 On call (last day)" : "📟 On call" });
    }
  for (const d of patchDays(s, from, to))
    out.push({ id: `pt:${d}`, day: d, title: `🛠 Patching${s.patch_start ? ` ${clock(mins(s.patch_start)!)}${s.patch_end ? `–${clock(mins(s.patch_end)!)}` : ""}` : ""}` });
  return out;
}
