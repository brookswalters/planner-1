"use client";
import { useEffect, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { TagPicker } from "@/components/work/Wins";
import { supabaseBrowser } from "@/lib/supabase/client";
import { isWorkday, type WinTag } from "@/lib/work";
import { useData } from "@/components/DataProvider";
import { AREA_META } from "@/lib/areas";
import { addDays } from "@/lib/time";
import { CheckCircle } from "./TaskRow";

type Fate = "tomorrow" | "someday" | "drop";
const STEPS = ["Done?", "The rest", "Goals", "Win", "Note"] as const;

/** 60-second end-of-day: check off, decide the rest, goals check-in, one line. */
export function Shutdown({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <ShutdownFlow onClose={onClose} /> : null;
}

function ShutdownFlow({ onClose }: { onClose: () => void }) {
  const { tasks, setDone, updateTask, goals, checkins, checkin, saveDayPlan, dayPlan, today } = useData();
  const [step, setStep] = useState(0);
  const [fates, setFates] = useState<Record<string, Fate>>({});
  const [note, setNote] = useState(dayPlan?.shutdown_note ?? "");
  const [more, setMore] = useState<string | null>(null); // the longer journal entry, once opened
  const [saving, setSaving] = useState(false);
  const [supabase] = useState(supabaseBrowser);
  const [win, setWin] = useState("");
  const [winTags, setWinTags] = useState<WinTag[]>([]);
  const [winsToday, setWinsToday] = useState<string[] | null>(null);
  const workday = isWorkday(today);

  // Workdays ask for one win (Work + Career). Show what's already logged today.
  useEffect(() => {
    if (!workday) return;
    let live = true;
    supabase
      .from("work_wins")
      .select("text")
      .eq("day", today)
      .then(({ data, error }) => live && setWinsToday(error ? null : (data ?? []).map((r) => r.text as string)));
    return () => {
      live = false;
    };
  }, [supabase, today, workday]);

  const unfinished = tasks.filter((t) => t.status !== "done");
  const steps = STEPS.filter((s) => (s !== "Goals" || goals.length > 0) && (s !== "Win" || (workday && winsToday !== null)));
  const current = steps[step];
  const last = step === steps.length - 1;

  const finish = async () => {
    setSaving(true);
    const tomorrow = addDays(today, 1);
    await Promise.all(
      unfinished.map((t) => {
        const fate = fates[t.id] ?? "tomorrow";
        if (fate === "tomorrow") return updateTask(t.id, { plan_date: tomorrow, start_at: null, rollover_count: t.rollover_count + 1 });
        if (fate === "someday") return updateTask(t.id, { plan_date: null, start_at: null });
        return updateTask(t.id, { status: "dropped" });
      }),
    );
    if (win.trim()) await supabase.from("work_wins").insert({ day: today, text: win.trim().slice(0, 500), tags: winTags });
    // The one line is tonight's journal line too (a longer entry only if one was written here).
    if (note.trim() || more?.trim())
      await supabase
        .from("journal")
        .upsert(
          {
            day: today,
            ...(note.trim() ? { line: note.trim().slice(0, 280) } : {}),
            ...(more?.trim() ? { entry: more.trim() } : {}),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,day" },
        );
    await saveDayPlan({ shutdown_done: true, shutdown_note: note.trim() || null });
    setSaving(false);
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title="Shutdown" wide>
      <div className="mb-4 flex gap-1" aria-label="Progress">
        {steps.map((s, i) => (
          <div
            key={s}
            className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-stone-900 dark:bg-white" : "bg-stone-200 dark:bg-stone-700"}`}
          />
        ))}
      </div>

      {current === "Done?" && (
        <div>
          <h3 className="mb-3 text-xl font-semibold">What got done today?</h3>
          {tasks.length === 0 && <p className="text-stone-500">No tasks today.</p>}
          <ul className="space-y-1">
            {tasks.map((t) => (
              <li key={t.id} className="flex min-h-12 items-center gap-3 rounded-xl px-2">
                <CheckCircle done={t.status === "done"} onToggle={() => setDone(t.id, t.status !== "done")} />
                <span className={`h-2 w-2 rounded-full ${AREA_META[t.area].dot}`} />
                <span className={t.status === "done" ? "text-stone-400 line-through" : ""}>{t.title}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {current === "The rest" && (
        <div>
          <h3 className="mb-1 text-xl font-semibold">Where does the rest go?</h3>
          <p className="mb-3 text-sm text-stone-500">Default is tomorrow. Be honest: dropping is allowed.</p>
          {unfinished.length === 0 && <p className="py-4 text-center text-lg">Everything&apos;s done. Nice.</p>}
          <ul className="space-y-3">
            {unfinished.map((t) => {
              const fate = fates[t.id] ?? "tomorrow";
              return (
                <li key={t.id}>
                  <div className="mb-1 flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${AREA_META[t.area].dot}`} />
                    <span className="font-medium">{t.title}</span>
                    {t.rollover_count >= 2 && <span className="text-xs text-amber-600">slipped {t.rollover_count}×</span>}
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-stone-100 p-1 dark:bg-stone-800">
                    {(["tomorrow", "someday", "drop"] as Fate[]).map((f) => (
                      <button
                        key={f}
                        onClick={() => setFates({ ...fates, [t.id]: f })}
                        className={`min-h-10 rounded-lg text-sm font-medium capitalize ${
                          fate === f ? "bg-white shadow dark:bg-stone-600" : "text-stone-500"
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {current === "Goals" && (
        <div>
          <h3 className="mb-3 text-xl font-semibold">Kept it today?</h3>
          <ul className="space-y-3">
            {goals.map((g) => {
              const c = checkins.find((x) => x.goal_id === g.id && x.day === today);
              return (
                <li key={g.id} className="rounded-xl border border-stone-200 p-3 dark:border-stone-700">
                  <div className="mb-2 font-medium">{g.name}</div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => checkin(g.id, true)}
                      className={`btn ${c?.kept === true ? "bg-green-600 text-white" : "bg-stone-100 dark:bg-stone-800"}`}
                    >
                      Kept it
                    </button>
                    <button
                      onClick={() => checkin(g.id, false)}
                      className={`btn ${c?.kept === false ? "bg-stone-700 text-white" : "bg-stone-100 dark:bg-stone-800"}`}
                    >
                      Slipped
                    </button>
                  </div>
                  {c?.kept === false && g.why && (
                    <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
                      Counter resets, that&apos;s all. Your why: <em>{g.why}</em>
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {current === "Win" && (
        <div className="space-y-3">
          <h3 className="text-xl font-semibold">One win from work today?</h3>
          {winsToday && winsToday.length > 0 && (
            <ul className="text-sm text-stone-600 dark:text-stone-400">
              {winsToday.map((t, i) => (
                <li key={i}>✓ {t}</li>
              ))}
            </ul>
          )}
          <input
            className="input text-lg"
            value={win}
            maxLength={500}
            onChange={(e) => setWin(e.target.value)}
            placeholder={winsToday?.length ? "Another one? (optional)" : "Fixed the pick-ticket report for the warehouse"}
            aria-label="Today's win"
            autoFocus
            onKeyDown={(e) => e.key === "Enter" && setStep(step + 1)}
          />
          <TagPicker tags={winTags} onChange={setWinTags} />
          <p className="text-sm text-stone-500">
            Small counts. It&apos;s what you&apos;ll bring to your 1:1. Skip if nothing comes to mind.
          </p>
        </div>
      )}

      {current === "Note" && (
        <div>
          <h3 className="mb-3 text-xl font-semibold">One line about today</h3>
          <input
            className="input text-lg"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Good day, tough meeting, Hank got a bath…"
            autoFocus
            onKeyDown={(e) => e.key === "Enter" && finish()}
            maxLength={280}
          />
          {more === null ? (
            <button className="mt-2 text-sm text-stone-500 underline" onClick={() => setMore("")}>
              Write more in your journal
            </button>
          ) : (
            <textarea
              className="input mt-2 min-h-32"
              value={more}
              onChange={(e) => setMore(e.target.value)}
              placeholder="Anything else about today…"
              aria-label="Journal entry"
              autoFocus
            />
          )}
          <p className="mt-2 text-xs text-stone-500">Saved to your private journal.</p>
        </div>
      )}

      <div className="mt-6 flex gap-2">
        {step > 0 && (
          <button className="btn-ghost flex-1" onClick={() => setStep(step - 1)}>
            Back
          </button>
        )}
        {last ? (
          <button className="btn-primary flex-[2]" onClick={finish} disabled={saving}>
            {saving ? "Wrapping up…" : "Close the day"}
          </button>
        ) : (
          <button className="btn-primary flex-[2]" onClick={() => setStep(step + 1)}>
            Next
          </button>
        )}
      </div>
    </Sheet>
  );
}
