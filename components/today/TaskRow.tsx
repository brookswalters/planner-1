"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { showUndo } from "@/components/UndoToast";
import { IconCheck, IconStar } from "@/components/icons";
import { AREA_META } from "@/lib/areas";
import { DUE_TONE, dueLabel } from "@/lib/due";
import type { Task } from "@/lib/types";

const GROCERY_TASK = /\b(grocer(y|ies)|grocery (run|shopping)|shopping list)\b/i;
const REVEAL = 168; // px of actions behind a swiped row

export function CheckCircle({ done, onToggle, size = "md" }: { done: boolean; onToggle: () => void; size?: "md" | "lg" }) {
  const dim = size === "lg" ? "h-9 w-9" : "h-7 w-7";
  const [popped, setPopped] = useState(false); // only animate a check the person just made
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        setPopped(!done);
        onToggle();
      }}
      aria-label={done ? "Mark not done" : "Mark done"}
      aria-pressed={done}
      className="-m-2 flex min-h-11 min-w-11 shrink-0 items-center justify-center"
    >
      <span
        className={`flex ${dim} items-center justify-center rounded-full border-2 transition ${
          done ? `${popped ? "check-pop " : ""}border-green-600 bg-green-600 text-white` : "border-stone-400 dark:border-stone-500"
        }`}
      >
        {done && <IconCheck width={16} height={16} strokeWidth={3} />}
      </span>
    </button>
  );
}

/** A task row: tap circle = done, tap text = edit. Swipe right = done, short swipe left = actions,
 *  long swipe left = tomorrow (both with Undo). Long-press = edit. */
export function TaskRow({
  task,
  onOpen,
  depth = 0,
  partOf = null,
  waitingOn = null,
  steps = null,
}: {
  task: Task;
  onOpen: (t: Task) => void;
  /** 1+ when shown right under the task it's a step of. */
  depth?: number;
  /** The task it's a step of, when that isn't shown just above. */
  partOf?: string | null;
  /** An unfinished task this one waits on. */
  waitingOn?: string | null;
  steps?: { done: number; total: number } | null;
}) {
  const { setDone, pushToTomorrow, deleteTask, moveToSomeday, dayPlan, updateTask, refresh, today } = useData();
  const [dx, setDx] = useState(0);
  const [open, setOpen] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const rowRef = useRef<HTMLLIElement>(null);
  const start = useRef<{ x: number; y: number; base: number; horizontal: boolean | null; w: number } | null>(null);
  const longPress = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fired = useRef(false);
  const dragged = useRef(false);
  const buzzed = useRef<"done" | "tomorrow" | null>(null);

  const done = task.status === "done";
  const inTop3 = dayPlan?.top3?.includes(task.id);
  const [w, setW] = useState(360); // row width, measured when a swipe starts
  const doneAt = Math.max(90, w * 0.3); // swipe right this far = done
  const tomorrowAt = Math.max(REVEAL + 50, w * 0.6); // swipe left this far = tomorrow

  const finish = async () => {
    const was = done;
    await setDone(task.id, !was);
    showUndo(was ? "Marked not done" : "Done", () => setDone(task.id, was));
  };
  const tomorrow = async () => {
    const prev = { plan_date: task.plan_date, start_at: task.start_at, rollover_count: task.rollover_count };
    await pushToTomorrow(task.id);
    showUndo("Moved to tomorrow", async () => {
      await updateTask(task.id, prev);
      await refresh();
    });
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const width = rowRef.current?.offsetWidth ?? 360;
    setW(width);
    start.current = { x: e.clientX, y: e.clientY, base: open ? -REVEAL : 0, horizontal: null, w: width };
    setTracking(true);
    fired.current = false;
    dragged.current = false;
    buzzed.current = null;
    longPress.current = setTimeout(() => {
      fired.current = true;
      start.current = null;
      navigator.vibrate?.(10);
      onOpen(task);
    }, 550);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s) return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;
    if (Math.abs(mx) > 6 || Math.abs(my) > 6) clearTimeout(longPress.current);
    if (s.horizontal === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) s.horizontal = Math.abs(mx) > Math.abs(my);
    if (!s.horizontal) return;
    const next = Math.min(s.w * 0.6, Math.max(-s.w, s.base + mx));
    setDx(next);
    // A tick when a release would act, so it's clear before letting go.
    const zone = next >= Math.max(90, s.w * 0.3) ? "done" : next <= -Math.max(REVEAL + 50, s.w * 0.6) ? "tomorrow" : null;
    if (zone && buzzed.current !== zone) navigator.vibrate?.(8);
    buzzed.current = zone;
  };
  const onPointerUp = () => {
    clearTimeout(longPress.current);
    const s = start.current;
    start.current = null;
    setTracking(false);
    if (!s || !s.horizontal) return;
    dragged.current = true; // swallow the click that follows a drag
    if (dx >= doneAt) {
      setDx(0);
      setOpen(false);
      void finish();
      return;
    }
    if (dx <= -tomorrowAt) {
      setLeaving(true);
      setDx(-w);
      setTimeout(() => void tomorrow(), 160);
      return;
    }
    const shouldOpen = dx < -REVEAL / 2;
    setOpen(shouldOpen);
    setDx(shouldOpen ? -REVEAL : 0);
  };

  const meta = AREA_META[task.area];
  const due = task.due_at && !done ? dueLabel(task.due_at, today) : null;
  const pastDone = dx >= doneAt;
  const pastTomorrow = dx <= -tomorrowAt;
  return (
    <li ref={rowRef} className={`relative overflow-hidden rounded-xl ${leaving ? "opacity-0 transition-opacity duration-200" : ""}`}>
      {/* swipe right: done */}
      {dx > 0 && (
        <div
          aria-hidden
          className={`absolute inset-0 flex items-center pl-5 text-sm font-semibold text-white transition-colors ${pastDone ? "bg-green-600" : "bg-green-600/60"}`}
        >
          <IconCheck width={20} height={20} strokeWidth={3} className={`mr-2 transition-transform ${pastDone ? "scale-125" : ""}`} />
          {done ? "Not done" : "Done"}
        </div>
      )}
      {/* swipe left: actions, or all the way for tomorrow */}
      {dx < 0 &&
        (pastTomorrow ? (
          <div aria-hidden className="absolute inset-0 flex items-center justify-end bg-amber-500 pr-5 text-sm font-semibold text-white">
            Tomorrow →
          </div>
        ) : (
          <div className="absolute inset-y-0 right-0 flex" style={{ width: REVEAL }}>
            <button className="flex-1 bg-amber-500 text-sm font-semibold text-white" onClick={() => void tomorrow()}>
              Tomorrow
            </button>
            <button className="flex-1 bg-red-600 text-sm font-semibold text-white" onClick={() => deleteTask(task.id)}>
              Delete
            </button>
          </div>
        ))}

      <div
        className="relative flex min-h-14 select-none items-center gap-3 bg-white px-3 py-2 transition-transform dark:bg-stone-900"
        style={{ transform: `translateX(${dx}px)`, touchAction: "pan-y", transitionDuration: tracking ? "0ms" : "180ms" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={(e) => {
          if (dragged.current) {
            dragged.current = false;
            e.stopPropagation();
            e.preventDefault();
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          onOpen(task);
        }}
      >
        {depth > 0 && (
          <span className="shrink-0 text-stone-400" style={{ marginLeft: (depth - 1) * 20 + 4 }} aria-hidden>
            ↳
          </span>
        )}
        <CheckCircle done={done} onToggle={() => void finish()} />
        <button
          className="min-w-0 flex-1 text-left"
          onClick={() => {
            if (fired.current) return;
            if (open) {
              setOpen(false);
              setDx(0);
              return;
            }
            onOpen(task);
          }}
        >
          <div className={`truncate text-[17px] leading-snug ${done ? "text-stone-400 line-through" : waitingOn ? "text-stone-500" : ""}`}>
            {task.title}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500">
            <span className={`inline-block h-2 w-2 rounded-full ${meta.dot}`} />
            {task.duration_min ? <span className="tnum">{task.duration_min}m</span> : null}
            {steps && (
              <span className="tnum" aria-label={`${steps.done} of ${steps.total} steps done`}>
                ☑ {steps.done}/{steps.total}
              </span>
            )}
            {due && <span className={`tnum rounded-full px-2 py-0.5 font-medium ${DUE_TONE[due.tone]}`}>⏰ {due.text}</span>}
            {partOf && <span className="max-w-48 truncate">↳ part of {partOf}</span>}
            {waitingOn && !done && (
              <span className="max-w-56 truncate rounded-full bg-violet-100 px-2 py-0.5 text-violet-900 dark:bg-violet-950 dark:text-violet-200">
                ⏳ Waiting on {waitingOn}
              </span>
            )}
            {task.priority === 1 && <span className="font-semibold text-red-600 dark:text-red-400">High</span>}
            {task.rollover_count >= 3 && !done && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                keeps slipping
              </span>
            )}
          </div>
        </button>
        {task.rollover_count >= 3 && !done && (
          <button
            className="min-h-11 shrink-0 rounded-full border border-amber-400 px-3 text-xs font-semibold text-amber-800 dark:text-amber-300"
            onClick={() => moveToSomeday(task.id)}
          >
            Someday
          </button>
        )}
        {GROCERY_TASK.test(task.title) && !done && (
          <Link
            href="/meals#groceries"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg hover:bg-stone-100 dark:hover:bg-stone-800"
            aria-label="Open the grocery list"
            onClick={(e) => e.stopPropagation()}
          >
            🛒
          </Link>
        )}
        {inTop3 && <IconStar filled width={18} height={18} className="shrink-0 text-amber-500" />}
      </div>
    </li>
  );
}
