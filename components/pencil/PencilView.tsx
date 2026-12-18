"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { Sheet } from "@/components/Sheet";
import { ReviewTray } from "@/components/today/ReviewTray";
import { addPoint, compact, drawStroke, exportFrame, hitStrokes, INK_COLORS, INK_SIZES, pressureOf, type Stroke } from "@/lib/ink";
import type { MemoryDraft } from "@/lib/memories";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { DraftTask } from "@/lib/types";

const DRAFT_KEY = "lifehub:pencil-draft";
const ERASER_R = 14;

type Tool = "pen" | "eraser";
type Read = { page_id: string; tasks: DraftTask[]; memories: MemoryDraft[]; groceries: string[]; groceryTask: boolean };
type Page = { id: string; path: string; task_count: number; memory_count: number; created_at: string };

/** Full-screen page for Apple Pencil. "Process" sends a PNG to Claude and opens the same review tray as the brain dump. */
export function PencilView() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const live = useRef<Map<number, Stroke>>(new Map());
  const penSeen = useRef(false);
  const [count, setCount] = useState(0); // re-render on change (undo buttons, empty state)
  const [past, setPast] = useState<Stroke[][]>([]);
  const [future, setFuture] = useState<Stroke[][]>([]);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(INK_COLORS[0].key);
  const [size, setSize] = useState(INK_SIZES[1].size);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [read, setRead] = useState<Read | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pagesOpen, setPagesOpen] = useState(false);
  const toolRef = useRef({ tool, color, size });
  useEffect(() => {
    toolRef.current = { tool, color, size };
  }, [tool, color, size]);

  // ---- drawing ------------------------------------------------------------
  const redraw = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    for (const s of strokesRef.current) drawStroke(g, s);
    for (const s of live.current.values()) drawStroke(g, s);
  }, []);

  const resize = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(r.width * dpr);
    c.height = Math.round(r.height * dpr);
    redraw();
  }, [redraw]);

  const save = useCallback(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(compact(strokesRef.current)));
    } catch {}
  }, []);

  const commit = useCallback(
    (next: Stroke[]) => {
      // Read the ref now: the updater runs later, after the ref has moved on.
      const before = strokesRef.current;
      setPast((p) => [...p.slice(-49), before]);
      setFuture([]);
      strokesRef.current = next;
      setCount(next.length);
      redraw();
      save();
    },
    [redraw, save],
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) strokesRef.current = JSON.parse(raw) as Stroke[];
    } catch {}
    // Restoring the unsent page from this device's storage.
    setCount(strokesRef.current.length);
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [resize]);

  const pos = (e: PointerEvent | React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const eraseAt = (x: number, y: number) => {
    const hit = hitStrokes(strokesRef.current, x, y, ERASER_R);
    if (!hit.size) return;
    strokesRef.current = strokesRef.current.filter((_, i) => !hit.has(i));
    setCount(strokesRef.current.length);
    redraw();
  };

  const erasing = useRef<{ id: number; before: Stroke[] } | null>(null);

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "pen") penSeen.current = true;
    // Palm rejection: once the Pencil has been used, fingers don't draw.
    if (e.pointerType === "touch" && penSeen.current) return;
    if (e.button > 0) return;
    e.preventDefault();
    try {
      canvasRef.current!.setPointerCapture(e.pointerId);
    } catch {}
    const { x, y } = pos(e);
    // The Pencil's eraser end (and a mouse's eraser button) erases.
    const t = e.buttons === 32 ? "eraser" : toolRef.current.tool;
    if (t === "eraser") {
      erasing.current = { id: e.pointerId, before: strokesRef.current };
      eraseAt(x, y);
      return;
    }
    live.current.set(e.pointerId, { color: toolRef.current.color, size: toolRef.current.size, points: [{ x, y, p: pressureOf(e) }] });
    redraw();
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (erasing.current?.id === e.pointerId) {
      const { x, y } = pos(e);
      eraseAt(x, y);
      return;
    }
    const s = live.current.get(e.pointerId);
    if (!s) return;
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    let changed = false;
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const { x, y } = pos(ev);
      changed = addPoint(s.points, { x, y, p: pressureOf(ev) }) || changed;
    }
    if (changed) redraw();
  };

  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (erasing.current?.id === e.pointerId) {
      const before = erasing.current.before;
      erasing.current = null;
      if (before.length !== strokesRef.current.length) {
        setPast((p) => [...p.slice(-49), before]);
        setFuture([]);
        save();
      }
      return;
    }
    const s = live.current.get(e.pointerId);
    if (!s) return;
    live.current.delete(e.pointerId);
    commit([...strokesRef.current, s]);
  };

  const undo = () => {
    const prev = past.at(-1);
    if (!prev) return;
    setPast(past.slice(0, -1));
    setFuture([strokesRef.current, ...future]);
    strokesRef.current = prev;
    setCount(prev.length);
    redraw();
    save();
  };
  const redo = () => {
    const next = future[0];
    if (!next) return;
    setFuture(future.slice(1));
    setPast([...past, strokesRef.current]);
    strokesRef.current = next;
    setCount(next.length);
    redraw();
    save();
  };
  const clear = () => {
    if (!strokesRef.current.length) return;
    commit([]);
  };

  // ---- process --------------------------------------------------------------
  const toPng = () => {
    const f = exportFrame(strokesRef.current);
    if (!f) return null;
    const c = document.createElement("canvas");
    c.width = f.width;
    c.height = f.height;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    for (const s of strokesRef.current) drawStroke(g, s, f.scale, f.x, f.y);
    return c.toDataURL("image/png").split(",")[1];
  };

  const send = async (body: { image: string } | { page_id: string }) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/parse-image", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Couldn't read that page.");
      if (!j.tasks?.length && !j.memories?.length && !j.groceries?.length) {
        setError("Didn't find anything to do on that page. Try writing a little bigger?");
        return;
      }
      setRead({ page_id: j.page_id, tasks: j.tasks, memories: j.memories ?? [], groceries: j.groceries ?? [], groceryTask: !!j.groceryTask });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const process = () => {
    const png = toPng();
    if (!png) return setError("Write something first.");
    send({ image: png });
  };

  const saved = async (counts: { tasks: number; memories: number }, fromCanvas: boolean) => {
    if (read) {
      await supabaseBrowser()
        .from("pencil_pages")
        .update({ task_count: counts.tasks, memory_count: counts.memories })
        .eq("id", read.page_id);
    }
    setRead(null);
    if (fromCanvas) {
      strokesRef.current = [];
      setPast([]);
      setFuture([]);
      setCount(0);
      redraw();
      save();
    }
    const bits = [
      counts.tasks ? `${counts.tasks} task${counts.tasks === 1 ? "" : "s"}` : "",
      counts.memories ? `${counts.memories} memor${counts.memories === 1 ? "y" : "ies"}` : "",
    ].filter(Boolean);
    setToast(`Added ${bits.join(" and ")}. The page is saved under Pages.`);
    setTimeout(() => setToast(null), 4000);
  };
  const readingCanvas = useRef(true);

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-stone-50 pt-safe dark:bg-stone-950">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 bg-white/95 px-3 py-2 dark:border-stone-800 dark:bg-stone-900/95">
        <Link href="/today" className="btn-ghost min-h-11 px-3" aria-label="Back to Today">
          ← Today
        </Link>
        <div className="flex rounded-xl bg-stone-100 p-0.5 dark:bg-stone-800" role="radiogroup" aria-label="Tool">
          {(["pen", "eraser"] as Tool[]).map((t) => (
            <button
              key={t}
              role="radio"
              aria-checked={tool === t}
              onClick={() => setTool(t)}
              className={`min-h-10 rounded-lg px-3 text-sm ${tool === t ? "bg-white font-semibold shadow-sm dark:bg-stone-950" : "text-stone-500"}`}
            >
              {t === "pen" ? "✒️ Pen" : "🧽 Eraser"}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Ink color">
          {INK_COLORS.map((c) => (
            <button
              key={c.key}
              role="radio"
              aria-checked={color === c.key}
              aria-label={c.label}
              onClick={() => {
                setColor(c.key);
                setTool("pen");
              }}
              className={`flex h-10 w-10 items-center justify-center rounded-full ${color === c.key && tool === "pen" ? "ring-2 ring-stone-400" : ""}`}
            >
              <span className="h-6 w-6 rounded-full" style={{ background: c.key }} />
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Pen size">
          {INK_SIZES.map((s) => (
            <button
              key={s.size}
              role="radio"
              aria-checked={size === s.size}
              aria-label={s.label}
              onClick={() => {
                setSize(s.size);
                setTool("pen");
              }}
              className={`flex h-10 w-10 items-center justify-center rounded-full ${size === s.size && tool === "pen" ? "bg-stone-200 dark:bg-stone-700" : ""}`}
            >
              <span className="rounded-full bg-stone-800 dark:bg-stone-200" style={{ width: s.size * 2 + 2, height: s.size * 2 + 2 }} />
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <button className="btn-ghost min-h-10 px-3 disabled:opacity-30" onClick={undo} disabled={!past.length} aria-label="Undo">
            ↶
          </button>
          <button className="btn-ghost min-h-10 px-3 disabled:opacity-30" onClick={redo} disabled={!future.length} aria-label="Redo">
            ↷
          </button>
          <button className="btn-ghost min-h-10 px-3 text-sm disabled:opacity-30" onClick={clear} disabled={!count}>
            Clear
          </button>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button className="btn-outline min-h-11 px-3" onClick={() => setPagesOpen(true)}>
            Pages
          </button>
          <button
            className="btn-primary min-h-11"
            onClick={() => {
              readingCanvas.current = true;
              process();
            }}
            disabled={busy || !count}
          >
            {busy ? "Reading…" : "✨ Process"}
          </button>
        </div>
      </div>

      {/* Paper */}
      <div className="relative flex-1 overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 bg-white dark:bg-stone-100"
          style={{
            backgroundImage: "repeating-linear-gradient(to bottom, transparent 0, transparent 39px, #e7e5e4 39px, #e7e5e4 40px)",
            backgroundPositionY: 20,
          }}
          aria-hidden
        />
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full"
          style={{ touchAction: "none", cursor: tool === "eraser" ? "cell" : "crosshair" }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          aria-label="Writing area"
          role="img"
        />
        {!count && (
          <p className="pointer-events-none absolute inset-x-0 top-1/3 text-center text-xl text-stone-400">
            Write anything. To-dos, plans, things you did. Then tap Process.
          </p>
        )}
        {error && (
          <p
            className="absolute inset-x-4 bottom-4 mx-auto max-w-lg rounded-xl bg-red-50 p-3 text-center text-red-700 shadow dark:bg-red-950 dark:text-red-300"
            role="alert"
          >
            {error}
          </p>
        )}
        {toast && (
          <p
            className="absolute inset-x-4 bottom-4 mx-auto max-w-lg rounded-xl bg-stone-900 p-3 text-center text-white shadow dark:bg-white dark:text-stone-900"
            role="status"
          >
            {toast}
          </p>
        )}
      </div>

      <Sheet open={!!read} onClose={() => setRead(null)} title="From your handwriting" wide>
        {read && (
          <ReviewTray
            key={read.page_id}
            tasks={read.tasks}
            memories={read.memories}
            groceries={read.groceries}
            groceryTask={read.groceryTask}
            origin={{ source: "pencil", pencil_page_id: read.page_id }}
            onCancel={() => setRead(null)}
            onSaved={(c) => saved(c, readingCanvas.current)}
          />
        )}
      </Sheet>
      <PagesSheet
        open={pagesOpen}
        onClose={() => setPagesOpen(false)}
        onReadAgain={(id) => {
          readingCanvas.current = false;
          setPagesOpen(false);
          send({ page_id: id });
        }}
      />
    </div>
  );
}

/** Saved pages, newest first: the original next to what came out of it. */
function PagesSheet({ open, onClose, onReadAgain }: { open: boolean; onClose: () => void; onReadAgain: (id: string) => void }) {
  const { userId } = useData();
  const [pages, setPages] = useState<Page[]>([]);
  const [tasks, setTasks] = useState<{ id: string; title: string; status: string; pencil_page_id: string }[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [big, setBig] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !userId) return;
    const supabase = supabaseBrowser();
    let live = true;
    (async () => {
      const { data } = await supabase.from("pencil_pages").select("*").order("created_at", { ascending: false }).limit(30);
      const list = (data ?? []) as Page[];
      if (!live) return;
      setPages(list);
      if (!list.length) return;
      const [signed, t] = await Promise.all([
        supabase.storage.from("pencil").createSignedUrls(
          list.map((p) => p.path),
          3600,
        ),
        supabase
          .from("tasks")
          .select("id, title, status, pencil_page_id")
          .in(
            "pencil_page_id",
            list.map((p) => p.id),
          ),
      ]);
      if (!live) return;
      setUrls(Object.fromEntries((signed.data ?? []).filter((s) => s.path && s.signedUrl).map((s) => [s.path!, s.signedUrl as string])));
      setTasks((t.data ?? []) as typeof tasks);
    })();
    return () => {
      live = false;
    };
  }, [open, userId]);

  return (
    <Sheet open={open} onClose={onClose} title="Pages" wide>
      {big ? (
        <div className="space-y-2">
          <button className="btn-ghost" onClick={() => setBig(null)}>
            ← Back
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element -- private signed URL */}
          <img src={big} alt="Handwritten page" className="w-full rounded-xl border border-stone-200 bg-white dark:border-stone-700" />
        </div>
      ) : pages.length === 0 ? (
        <p className="text-stone-500">Pages you process are kept here, so you can see the original next to its tasks.</p>
      ) : (
        <ul className="space-y-3">
          {pages.map((p) => {
            const mine = tasks.filter((t) => t.pencil_page_id === p.id);
            const when = new Date(p.created_at).toLocaleString("en-US", {
              timeZone: "America/Chicago",
              weekday: "short",
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            });
            return (
              <li
                key={p.id}
                className="flex gap-3 rounded-xl border border-stone-200 p-2 dark:border-stone-800"
                aria-label={`Page from ${when}`}
              >
                <button
                  className="h-24 w-32 shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-stone-700"
                  onClick={() => urls[p.path] && setBig(urls[p.path])}
                  aria-label="Open the original"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- private signed URL */}
                  {urls[p.path] && <img src={urls[p.path]} alt="" className="h-full w-full object-contain" />}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-stone-500">{when}</div>
                  {mine.length ? (
                    <ul className="mt-1 text-sm">
                      {mine.slice(0, 5).map((t) => (
                        <li key={t.id} className={t.status === "done" ? "text-stone-400 line-through" : ""}>
                          • {t.title}
                        </li>
                      ))}
                      {mine.length > 5 && <li className="text-stone-500">+{mine.length - 5} more</li>}
                    </ul>
                  ) : (
                    <p className="mt-1 text-sm text-stone-500">
                      {p.memory_count
                        ? `${p.memory_count} memor${p.memory_count === 1 ? "y" : "ies"}`
                        : "Nothing added from this page yet."}
                    </p>
                  )}
                  <button className="mt-1 text-sm underline underline-offset-2" onClick={() => onReadAgain(p.id)}>
                    Read again
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
