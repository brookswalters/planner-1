"use client";
import { useEffect, type ReactNode } from "react";
import { IconX } from "./icons";

/** Bottom sheet on phones, centered dialog on bigger screens. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true">
      <button aria-label="Close" className="absolute inset-0 bg-black/40 backdrop-blur-[1px]" onClick={onClose} />
      <div
        className={`relative max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 pb-safe shadow-xl dark:bg-stone-900 sm:rounded-3xl ${
          wide ? "sm:max-w-2xl" : "sm:max-w-lg"
        }`}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="text-lg font-semibold">{title}</div>
          <button onClick={onClose} className="btn-ghost -mr-2 -mt-1 px-2" aria-label="Close">
            <IconX />
          </button>
        </div>
        {children}
        <div className="h-3" />
      </div>
    </div>
  );
}
