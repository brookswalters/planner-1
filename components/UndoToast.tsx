"use client";
import { useEffect, useRef, useState } from "react";

type Undo = { id: number; text: string; undo: () => void | Promise<void> };
const EVENT = "lifehub:undo";
let seq = 0;

/** Show "<text> · Undo" for a few seconds. The newest one replaces any still showing. */
export function showUndo(text: string, undo: () => void | Promise<void>) {
  window.dispatchEvent(new CustomEvent<Undo>(EVENT, { detail: { id: ++seq, text, undo } }));
}

export function UndoToast() {
  const [item, setItem] = useState<Undo | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<Undo>).detail;
      clearTimeout(timer.current);
      setItem(d);
      timer.current = setTimeout(() => setItem((cur) => (cur?.id === d.id ? null : cur)), 5000);
    };
    window.addEventListener(EVENT, on);
    return () => {
      window.removeEventListener(EVENT, on);
      clearTimeout(timer.current);
    };
  }, []);

  if (!item) return null;
  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 md:bottom-6"
      role="status"
      aria-live="polite"
    >
      <div className="toast-in pointer-events-auto flex min-h-12 items-center gap-3 rounded-2xl bg-stone-900 pl-4 pr-1 text-white shadow-lg dark:bg-stone-100 dark:text-stone-900">
        <span className="text-sm">{item.text}</span>
        <button
          className="min-h-11 rounded-xl px-3 text-sm font-semibold text-amber-300 hover:bg-white/10 dark:text-amber-700 dark:hover:bg-black/5"
          onClick={async () => {
            const u = item;
            setItem(null);
            await u.undo();
          }}
        >
          Undo
        </button>
      </div>
    </div>
  );
}
