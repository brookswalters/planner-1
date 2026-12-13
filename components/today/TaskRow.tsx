"use client";
import { useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { IconCheck, IconStar } from "@/components/icons";
import { AREA_META } from "@/lib/areas";
import type { Task } from "@/lib/types";

const REVEAL = 168; // px of actions behind a swiped row

export function CheckCircle({ done, onToggle, size = "md" }: { done: boolean; onToggle: () => void; size?: "md" | "lg" }) {
  const dim = size === "lg" ? "h-9 w-9" : "h-7 w-7";
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      aria-label={done ? "Mark not done" : "Mark done"}
      aria-pressed={done}
      className="-m-2 flex min-h-11 min-w-11 shrink-0 items-center justify-center"
    >
      <span
        className={`flex ${dim} items-center justify-center rounded-full border-2 transition ${
          done ? "border-green-600 bg-green-600 text-white" : "border-stone-400 dark:border-stone-500"
        }`}
      >
        {done && <IconCheck width={16} height={16} strokeWidth={3} />}
      </span>
    </button>
  );
}

/** A task row: tap circle = done, tap text = edit, swipe left or long-press = actions. */
export function TaskRow({ task, onOpen }: { task: Task; onOpen: (t: Task) => void }) {
  const { setDone, pushToTomorrow, deleteTask, moveToSomeday, dayPlan } = useData();
  const [dx, setDx] = useState(0);
  const [open, setOpen] = useState(false);
  const [tracking, setTracking] = useState(false);
  const start = useRef<{ x: number; y: number; base: number; horizontal: boolean | null } | null>(null);
  const longPress = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fired = useRef(false);

  const done = task.status === "done";
  const inTop3 = dayPlan?.top3?.includes(task.id);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    start.current = { x: e.clientX, y: e.clientY, base: open ? -REVEAL : 0, horizontal: null };
    setTracking(true);
    fired.current = false;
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
    if (s.horizontal) setDx(Math.min(0, Math.max(-REVEAL - 30, s.base + mx)));
  };
  const onPointerUp = () => {
    clearTimeout(longPress.current);
    const s = start.current;
    start.current = null;
    setTracking(false);
    if (!s || !s.horizontal) return;
    const shouldOpen = dx < -REVEAL / 2;
    setOpen(shouldOpen);
    setDx(shouldOpen ? -REVEAL : 0);
  };

  const meta = AREA_META[task.area];
  return (
    <li className="relative overflow-hidden rounded-xl">
      {/* actions revealed by swipe */}
      <div className={`absolute inset-y-0 right-0 flex ${dx < 0 ? "" : "invisible"}`} style={{ width: REVEAL }}>
        <button className="flex-1 bg-amber-500 text-sm font-semibold text-white" onClick={() => pushToTomorrow(task.id)}>
          Tomorrow
        </button>
        <button className="flex-1 bg-red-600 text-sm font-semibold text-white" onClick={() => deleteTask(task.id)}>
          Delete
        </button>
      </div>

      <div
        className="relative flex min-h-14 select-none items-center gap-3 bg-white px-3 py-2 transition-transform dark:bg-stone-900"
        style={{ transform: `translateX(${dx}px)`, touchAction: "pan-y", transitionDuration: tracking ? "0ms" : "180ms" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={(e) => {
          e.preventDefault();
          onOpen(task);
        }}
      >
        <CheckCircle done={done} onToggle={() => setDone(task.id, !done)} />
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
          <div className={`truncate text-[17px] leading-snug ${done ? "text-stone-400 line-through" : ""}`}>{task.title}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500">
            <span className={`inline-block h-2 w-2 rounded-full ${meta.dot}`} />
            {task.duration_min ? <span className="tnum">{task.duration_min}m</span> : null}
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
            className="shrink-0 rounded-full border border-amber-400 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300"
            onClick={() => moveToSomeday(task.id)}
          >
            Someday
          </button>
        )}
        {inTop3 && <IconStar filled width={18} height={18} className="shrink-0 text-amber-500" />}
      </div>
    </li>
  );
}
