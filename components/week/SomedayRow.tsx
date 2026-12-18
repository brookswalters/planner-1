"use client";
import { useRef, useState } from "react";
import { AREA_META } from "@/lib/areas";
import type { Task } from "@/lib/types";

/** A Someday row. Delete stays hidden until you press and hold the row, swipe it left, or turn on Edit. */
export function SomedayRow({
  task,
  editing,
  onOpen,
  onToday,
  onDelete,
}: {
  task: Task;
  editing: boolean;
  onOpen: () => void;
  onToday: () => void;
  onDelete: () => void;
}) {
  const [shown, setShown] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const swallow = useRef(false); // the click after a hold or swipe doesn't open the task
  const reveal = editing || shown;

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    start.current = { x: e.clientX, y: e.clientY };
    swallow.current = false;
    hold.current = setTimeout(() => {
      start.current = null;
      swallow.current = true;
      navigator.vibrate?.(10);
      setShown(true);
    }, 500);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s) return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;
    if (Math.abs(mx) > 8 || Math.abs(my) > 8) clearTimeout(hold.current);
    if (Math.abs(mx) > 40 && Math.abs(mx) > Math.abs(my) * 1.5) {
      start.current = null;
      swallow.current = true;
      setShown(mx < 0); // left shows Delete, right hides it
    }
  };
  const onPointerUp = () => {
    clearTimeout(hold.current);
    start.current = null;
  };

  return (
    <li
      className="flex min-h-14 touch-pan-y select-none items-center gap-2 [-webkit-touch-callout:none]"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onContextMenu={(e) => e.preventDefault()}
      onClickCapture={(e) => {
        if (!swallow.current) return;
        swallow.current = false;
        e.stopPropagation();
        e.preventDefault();
      }}
    >
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${AREA_META[task.area].dot}`} />
      <button className="min-h-11 min-w-0 flex-1 truncate text-left" onClick={() => (shown && !editing ? setShown(false) : onOpen())}>
        {task.title}
      </button>
      <button className="btn-outline min-h-10 shrink-0 px-3 text-sm" onClick={onToday}>
        → Today
      </button>
      {reveal && (
        <button className="btn-ghost min-h-10 shrink-0 px-3 text-sm text-red-600" onClick={onDelete} aria-label={`Delete ${task.title}`}>
          Delete
        </button>
      )}
    </li>
  );
}
