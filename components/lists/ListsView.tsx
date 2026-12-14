"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { useData } from "@/components/DataProvider";
import { IconCheck, IconMore } from "@/components/icons";
import { COLOR_ORDER, colorOf, exportNote, guessColor, LIST_COLORS, parseNote, STARTER_SECTIONS } from "@/lib/lists";
import { WeatherStrip } from "@/components/weather/WeatherStrip";
import { addDays, ctMinutesOf, ctToISO, formatTimeOf, fromTimeInput, prettyDate, todayCT, ctDateOf, toTimeInput } from "@/lib/time";
import type { ListItem, ListSection } from "@/lib/types";
import { useLists } from "./ListsProvider";

const FADE_MS = 1400; // how long a checked item stays crossed out before it disappears

export function ListsView() {
  const { sections, items, ready, setDone } = useLists();
  const { profile } = useData();
  const [importOpen, setImportOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [newSection, setNewSection] = useState(false);
  const [editSection, setEditSection] = useState<ListSection | null>(null);
  const [editItem, setEditItem] = useState<ListItem | null>(null);
  const [showDone, setShowDone] = useState(false);
  // Items just checked: still shown crossed out until their fade finishes.
  const [fading, setFading] = useState<Record<string, number>>({});
  const [undo, setUndo] = useState<ListItem | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const check = (item: ListItem) => {
    setDone(item.id, true);
    setFading((f) => ({ ...f, [item.id]: Date.now() }));
    setTimeout(() => setFading((f) => {
      const n = { ...f };
      delete n[item.id];
      return n;
    }), FADE_MS);
    setUndo(item);
    clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndo(null), 5000);
  };

  const recentlyDone = useMemo(
    () => items.filter((i) => i.done && !fading[i.id]).sort((a, b) => (b.done_at ?? "").localeCompare(a.done_at ?? "")),
    [items, fading],
  );
  const name = profile?.display_name?.trim();

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{name ? `${name}'s lists` : "Lists"}</h1>
          <p className="text-stone-500">Tap an item when it&apos;s done.</p>
        </div>
        {sections.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <button className="btn-outline" onClick={() => setPlanOpen(true)}>
              📅 Add to planner
            </button>
            <button className="btn-outline" onClick={() => setNotesOpen(true)}>
              Apple Notes
            </button>
            <button className="btn-primary" onClick={() => setNewSection(true)}>
              + Section
            </button>
          </div>
        )}
      </header>

      <div className="mb-4 empty:hidden">
        <WeatherStrip compact />
      </div>

      {ready && sections.length === 0 && <EmptyState onImport={() => setImportOpen(true)} />}

      <div className="gap-4 md:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">
        {sections.map((s) => (
          <SectionCard
            key={s.id}
            section={s}
            items={items.filter((i) => i.section_id === s.id && (!i.done || fading[i.id]))}
            fading={fading}
            onCheck={check}
            onEditSection={() => setEditSection(s)}
            onEditItem={setEditItem}
          />
        ))}
      </div>

      {recentlyDone.length > 0 && (
        <section className="mt-2">
          <button className="btn-ghost text-sm" onClick={() => setShowDone((v) => !v)}>
            {showDone ? "Hide" : "Show"} done this week ({recentlyDone.length})
          </button>
          {showDone && (
            <ul className="card mt-2 divide-y divide-stone-100 p-2 dark:divide-stone-800">
              {recentlyDone.map((i) => {
                const sec = sections.find((s) => s.id === i.section_id);
                return (
                  <li key={i.id} className="flex min-h-12 items-center gap-3 px-2">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${colorOf(sec?.color).band}`} />
                    <span className="flex-1 text-stone-400 line-through">{i.text}</span>
                    {i.repeat_days && i.done_at && (
                      <span className="text-xs text-stone-400">↻ back {plannedLabel(addDays(ctDateOf(i.done_at), i.repeat_days), null)}</span>
                    )}
                    <button className="btn-ghost min-h-9 px-3 text-sm" onClick={() => setDone(i.id, false)}>
                      Restore
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {undo && (
        <div className="fixed inset-x-0 bottom-20 z-40 flex justify-center px-4 md:bottom-6">
          <div className="flex items-center gap-4 rounded-2xl bg-stone-900 py-2 pl-4 pr-2 text-white shadow-lg dark:bg-stone-100 dark:text-stone-900">
            <span className="max-w-[55vw] truncate">Done: {undo.text}</span>
            <button
              className="min-h-10 rounded-xl px-3 font-semibold text-amber-300 dark:text-amber-700"
              onClick={() => {
                setDone(undo.id, false);
                setUndo(null);
              }}
            >
              Undo
            </button>
          </div>
        </div>
      )}

      <ImportSheet open={importOpen} onClose={() => setImportOpen(false)} />
      {planOpen && <PlanSheet onClose={() => setPlanOpen(false)} />}
      {notesOpen && (
        <NotesSheet
          onClose={() => setNotesOpen(false)}
          onImport={() => {
            setNotesOpen(false);
            setImportOpen(true);
          }}
        />
      )}
      <NewSectionSheet open={newSection} onClose={() => setNewSection(false)} />
      {editSection && <SectionSheet key={editSection.id} section={editSection} onClose={() => setEditSection(null)} />}
      {editItem && <ItemSheet key={editItem.id} item={editItem} onClose={() => setEditItem(null)} />}
    </div>
  );
}

function EmptyState({ onImport }: { onImport: () => void }) {
  const { addSection } = useLists();
  const [busy, setBusy] = useState(false);
  return (
    <div className="card mx-auto max-w-lg p-6 text-center">
      <h2 className="text-xl font-semibold">Set up your lists</h2>
      <p className="mt-1 text-stone-500">Bring your Apple Notes list over, or start from a template.</p>
      <div className="mt-5 grid gap-2">
        <button className="btn-primary" onClick={onImport}>
          Paste my Notes list
        </button>
        <button
          className="btn-outline"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            for (const s of STARTER_SECTIONS) await addSection(s.title, s.color);
            setBusy(false);
          }}
        >
          Start with the weekly template
        </button>
      </div>
      <p className="mt-4 text-xs text-stone-400">
        Template: {STARTER_SECTIONS.map((s) => s.title).join(" · ")}
      </p>
      <button className="btn-ghost mt-1 text-sm" onClick={() => shareToNotes(templateText(), "Weekly lists")}>
        Export the template to Apple Notes
      </button>
    </div>
  );
}

function SectionCard({
  section,
  items,
  fading,
  onCheck,
  onEditSection,
  onEditItem,
}: {
  section: ListSection;
  items: ListItem[];
  fading: Record<string, number>;
  onCheck: (i: ListItem) => void;
  onEditSection: () => void;
  onEditItem: (i: ListItem) => void;
}) {
  const { addItem } = useLists();
  const [draft, setDraft] = useState("");
  const c = colorOf(section.color);
  const open = items.filter((i) => !i.done).length;

  return (
    <section className="card overflow-hidden" aria-label={section.title}>
      <button onClick={onEditSection} className={`flex w-full items-center gap-3 px-4 py-3 text-left ${c.soft}`}>
        <span className={`h-6 w-1.5 rounded-full ${c.band}`} />
        <h2 className={`flex-1 text-lg font-semibold ${c.text}`}>{section.title}</h2>
        <span className="tnum text-sm text-stone-500">{open}</span>
        <IconMore width={18} height={18} className="text-stone-400" />
      </button>
      <ul className="px-2">
        {items.map((i) => (
          <ItemRow key={i.id} item={i} color={section.color} leaving={!!fading[i.id]} onCheck={() => onCheck(i)} onEdit={() => onEditItem(i)} />
        ))}
      </ul>
      <form
        className="flex items-center gap-2 px-4 pb-3 pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          addItem(section.id, draft);
          setDraft("");
        }}
      >
        <span className="text-xl leading-none text-stone-300 dark:text-stone-600">+</span>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add item"
          enterKeyHint="done"
          className="min-h-11 flex-1 bg-transparent text-base outline-none placeholder:text-stone-400"
          aria-label={`Add to ${section.title}`}
        />
      </form>
    </section>
  );
}

function ItemRow({ item, color, leaving, onCheck, onEdit }: { item: ListItem; color: string; leaving: boolean; onCheck: () => void; onEdit: () => void }) {
  const c = colorOf(color);
  const crossed = item.done || leaving;
  return (
    <li
      className={`flex min-h-12 items-center gap-1 border-b border-stone-100 transition-all last:border-0 dark:border-stone-800 ${
        leaving ? "opacity-0 delay-700 duration-700" : "opacity-100"
      }`}
    >
      <button
        className="flex min-h-12 flex-1 items-center gap-3 px-2 text-left"
        onClick={() => !crossed && onCheck()}
        aria-label={crossed ? `${item.text} (done)` : `Mark ${item.text} done`}
      >
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition ${
            crossed ? `${c.band} border-transparent text-white` : c.ring
          }`}
        >
          {crossed && <IconCheck width={14} height={14} strokeWidth={3} />}
        </span>
        <span className={`flex-1 text-[17px] leading-snug transition ${crossed ? "text-stone-400 line-through" : ""}`}>{item.text}</span>
        {item.repeat_days && !crossed && (
          <span className="shrink-0 text-xs text-stone-400" title={repeatLabel(item.repeat_days)} aria-label={repeatLabel(item.repeat_days)}>
            ↻
          </span>
        )}
        {item.task && item.task.status !== "done" && !crossed && (
          <span className="tnum shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
            📅 {plannedLabel(item.task.plan_date, item.task.start_at)}
          </span>
        )}
        {item.remind_at && !crossed && (
          <span className="tnum shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600 dark:bg-stone-800 dark:text-stone-300">
            🔔 {reminderLabel(item.remind_at)}
          </span>
        )}
      </button>
      {!crossed && (
        <button onClick={onEdit} className="btn-ghost min-h-11 px-2 text-stone-400" aria-label={`Edit ${item.text}`}>
          <IconMore width={18} height={18} />
        </button>
      )}
    </li>
  );
}

const REPEATS: { label: string; days: number | null }[] = [
  { label: "Never", days: null },
  { label: "Every day", days: 1 },
  { label: "Every week", days: 7 },
  { label: "Every 2 weeks", days: 14 },
  { label: "Every month", days: 30 },
];
function repeatLabel(days: number) {
  return REPEATS.find((r) => r.days === days)?.label ?? `Every ${days} days`;
}

function templateText() {
  return exportNote(STARTER_SECTIONS.map((s, i) => ({ id: String(i), title: s.title })), []);
}

/** iPhone/iPad: opens the share sheet (pick Notes). Elsewhere: copies the text. Returns what happened. */
async function shareToNotes(text: string, title: string): Promise<"shared" | "copied" | "cancelled" | "failed"> {
  if (navigator.share) {
    try {
      await navigator.share({ title, text });
      return "shared";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "cancelled";
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    return "failed";
  }
}

/** Import from / export to Apple Notes. */
function NotesSheet({ onClose, onImport }: { onClose: () => void; onImport: () => void }) {
  const { sections, items } = useLists();
  const [msg, setMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const name = useData().profile?.display_name?.trim();

  const send = async (text: string, title: string) => {
    setPreview(text);
    const r = await shareToNotes(text, title);
    setMsg(
      r === "shared"
        ? "Sent. ✓"
        : r === "copied"
          ? "Copied. Open Notes, make a new note, and paste."
          : r === "failed"
            ? "Couldn't copy automatically. Select the text below and copy it."
            : null,
    );
  };

  return (
    <Sheet open onClose={onClose} title="Apple Notes">
      <div className="space-y-2">
        <button className="btn-outline w-full justify-start" onClick={onImport}>
          ⬇︎ Paste from Notes <span className="ml-auto text-sm text-stone-400">bring a note in</span>
        </button>
        <button
          className="btn-outline w-full justify-start"
          onClick={() => send(exportNote(sections, items.filter((i) => !i.done)), `${name ? `${name}'s` : "My"} lists`)}
        >
          ⬆︎ Export my lists <span className="ml-auto text-sm text-stone-400">what&apos;s open now</span>
        </button>
        <button className="btn-outline w-full justify-start" onClick={() => send(templateText(), "Weekly lists")}>
          ⬆︎ Export blank template <span className="ml-auto text-sm text-stone-400">sections only</span>
        </button>
        <p className="pt-1 text-xs text-stone-400">On iPhone, pick <strong>Notes</strong> in the share sheet. Exports paste back in here the same way.</p>
        {msg && <p className="text-sm text-stone-700 dark:text-stone-300">{msg}</p>}
        {preview && (
          <textarea readOnly className="input min-h-32 font-mono text-xs" value={preview} aria-label="Exported text" onFocus={(e) => e.target.select()} />
        )}
      </div>
    </Sheet>
  );
}

/** Days she can send an item to: Today, Tomorrow, the rest of the coming week, or Someday. */
function planDays(today: string): { label: string; date: string | null }[] {
  const out: { label: string; date: string | null }[] = [
    { label: "Today", date: today },
    { label: "Tomorrow", date: addDays(today, 1) },
  ];
  for (let i = 2; i < 7; i++) {
    const d = addDays(today, i);
    out.push({ label: new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }), date: d });
  }
  out.push({ label: "Someday", date: null });
  return out;
}

function plannedLabel(date: string | null, startAt: string | null) {
  if (!date) return "Someday";
  const today = todayCT();
  const day =
    date === today
      ? "Today"
      : date === addDays(today, 1)
        ? "Tomorrow"
        : date < today
          ? "Overdue"
          : new Date(date + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
  return startAt ? `${day} ${formatTimeOf(startAt)}` : day;
}

/** Pick list items and send them to the Today/Week planner in one go. */
function PlanSheet({ onClose }: { onClose: () => void }) {
  const { sections, items, planItems } = useLists();
  const today = todayCT();
  const days = useMemo(() => planDays(today), [today]);
  const open = items.filter((i) => !i.done && !i.task_id && !i.id.startsWith("temp-"));
  // Pre-pick the "to do" style sections; shopping and food lists start unpicked.
  const [picked, setPicked] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const s of sections) if (/to ?do|this week|errand/i.test(s.title) && !/soon|food|grocer|buy|shop/i.test(s.title)) for (const i of open) if (i.section_id === s.id) init[i.id] = today;
    return init;
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const n = Object.keys(picked).length;

  return (
    <Sheet open onClose={onClose} title="Add to planner" wide>
      <p className="mb-3 text-sm text-stone-500">
        Pick what you want to actually do, and when. They show up on Today (and the Week view). Check one off in either place and it&apos;s done in
        both.
      </p>
      {open.length === 0 && <p className="py-6 text-center text-stone-500">Everything on your lists is already planned.</p>}
      <div className="max-h-[55dvh] space-y-3 overflow-y-auto">
        {sections.map((s) => {
          const mine = open.filter((i) => i.section_id === s.id);
          if (!mine.length) return null;
          const c = colorOf(s.color);
          return (
            <div key={s.id} className={`rounded-xl p-2 ${c.soft}`}>
              <div className={`px-2 pb-1 font-semibold ${c.text}`}>{s.title}</div>
              <ul>
                {mine.map((i) => {
                  const on = i.id in picked;
                  return (
                    <li key={i.id} className="flex min-h-12 items-center gap-2 rounded-lg px-2">
                      <label className="flex flex-1 items-center gap-3">
                        <input
                          type="checkbox"
                          className="h-5 w-5 accent-stone-900 dark:accent-white"
                          checked={on}
                          onChange={() =>
                            setPicked((p) => {
                              const n = { ...p };
                              if (on) delete n[i.id];
                              else n[i.id] = today;
                              return n;
                            })
                          }
                        />
                        <span className="leading-snug">{i.text}</span>
                      </label>
                      {on && (
                        <select
                          aria-label={`When for ${i.text}`}
                          className="min-h-10 rounded-lg border border-stone-200 bg-white px-2 text-sm dark:border-stone-700 dark:bg-stone-900"
                          value={picked[i.id] || "someday"}
                          onChange={(e) => setPicked((p) => ({ ...p, [i.id]: e.target.value === "someday" ? "" : e.target.value }))}
                        >
                          {days.map((d) => (
                            <option key={d.label} value={d.date ?? "someday"}>
                              {d.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
      <button
        className="btn-primary mt-4 w-full"
        disabled={!n || busy}
        onClick={async () => {
          setBusy(true);
          const e = await planItems(Object.entries(picked).map(([itemId, date]) => ({ itemId, date: date || null, startAt: null })));
          setBusy(false);
          if (e) setErr(e);
          else onClose();
        }}
      >
        {busy ? "Adding…" : n ? `Add ${n} to planner` : "Pick items to add"}
      </button>
    </Sheet>
  );
}

function reminderLabel(iso: string) {
  const day = ctDateOf(iso);
  const today = todayCT();
  return `${day === today ? "" : prettyDate(day, today) + " "}${formatTimeOf(iso)}`;
}

function ImportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { importSections, sections } = useLists();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const parsed = useMemo(() => parseNote(text), [text]);
  const total = parsed.reduce((n, s) => n + s.items.length, 0);
  const colors = useMemo(() => {
    const used = sections.map((s) => s.color);
    const out: Record<string, string> = {};
    for (const p of parsed) {
      const existing = sections.find((s) => s.title.toLowerCase() === p.title.toLowerCase());
      if (existing) out[p.title] = existing.color;
      else {
        out[p.title] = guessColor(p.title, used);
        used.push(out[p.title]);
      }
    }
    return out;
  }, [parsed, sections]);

  const close = () => {
    setText("");
    setResult(null);
    onClose();
  };

  return (
    <Sheet open={open} onClose={close} title="Paste from Notes" wide>
      {result ? (
        <div className="py-4 text-center">
          <p className="text-lg">{result}</p>
          <button className="btn-primary mt-4 w-full" onClick={close}>
            Done
          </button>
        </div>
      ) : (
        <>
          <p className="mb-2 text-sm text-stone-500">
            In Apple Notes: tap and hold → <strong>Select All</strong> → <strong>Copy</strong>, then paste here. Headings become
            colored sections. Pasting again later adds only what&apos;s new.
          </p>
          <textarea
            className="input min-h-40 font-mono text-sm"
            placeholder={"To do this week\n* Pick up meds\n\nGroceries\n* Garlic"}
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoFocus
          />
          {parsed.length > 0 && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {parsed.map((p) => {
                const c = colorOf(colors[p.title]);
                return (
                  <div key={p.title} className={`rounded-xl p-3 ${c.soft}`}>
                    <div className={`font-semibold ${c.text}`}>
                      {p.title} <span className="tnum text-sm font-normal text-stone-500">· {p.items.length}</span>
                    </div>
                    <div className="mt-1 line-clamp-2 text-sm text-stone-600 dark:text-stone-400">{p.items.join(" · ") || "—"}</div>
                  </div>
                );
              })}
            </div>
          )}
          <button
            className="btn-primary mt-4 w-full"
            disabled={!total || busy}
            onClick={async () => {
              setBusy(true);
              const r = await importSections(parsed, colors);
              setBusy(false);
              setResult(`Added ${r.added} item${r.added === 1 ? "" : "s"}${r.skipped ? ` (skipped ${r.skipped} already on your lists or done this week)` : ""}.`);
            }}
          >
            {busy ? "Importing…" : `Import ${total} item${total === 1 ? "" : "s"} into ${parsed.length} section${parsed.length === 1 ? "" : "s"}`}
          </button>
        </>
      )}
    </Sheet>
  );
}

function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {COLOR_ORDER.map((c) => (
        <button
          key={c}
          onClick={() => onChange(c)}
          aria-label={LIST_COLORS[c].label}
          aria-pressed={value === c}
          className={`h-11 w-11 rounded-full ${LIST_COLORS[c].band} ${value === c ? "ring-4 ring-stone-900 ring-offset-2 dark:ring-white dark:ring-offset-stone-900" : ""}`}
        />
      ))}
    </div>
  );
}

function NewSectionSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { addSection, sections } = useLists();
  const [title, setTitle] = useState("");
  const [color, setColor] = useState<string | null>(null);
  const shown = color ?? guessColor(title, sections.map((s) => s.color));
  const save = async () => {
    if (!title.trim()) return;
    await addSection(title.trim(), shown);
    setTitle("");
    setColor(null);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="New section">
      <div className="space-y-4">
        <input className="input" placeholder="e.g. Gifts, Weekend, Poppy" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus onKeyDown={(e) => e.key === "Enter" && save()} />
        <ColorPicker value={shown} onChange={setColor} />
        <button className="btn-primary w-full" onClick={save} disabled={!title.trim()}>
          Add section
        </button>
      </div>
    </Sheet>
  );
}

function SectionSheet({ section, onClose }: { section: ListSection; onClose: () => void }) {
  const { updateSection, deleteSection, moveSection, sections, items, deleteItem } = useLists();
  const [title, setTitle] = useState(section.title);
  const [confirm, setConfirm] = useState(false);
  const idx = sections.findIndex((s) => s.id === section.id);
  const current = sections[idx] ?? section;
  const doneHere = items.filter((i) => i.section_id === section.id && i.done);

  return (
    <Sheet open onClose={onClose} title="Section">
      <div className="space-y-4">
        <input
          className="input text-lg font-medium"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => title.trim() && title !== current.title && updateSection(section.id, { title: title.trim() })}
        />
        <ColorPicker value={current.color} onChange={(c) => updateSection(section.id, { color: c })} />
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-outline" disabled={idx <= 0} onClick={() => moveSection(section.id, -1)}>
            ↑ Move up
          </button>
          <button className="btn-outline" disabled={idx === sections.length - 1} onClick={() => moveSection(section.id, 1)}>
            ↓ Move down
          </button>
        </div>
        {doneHere.length > 0 && (
          <button className="btn-outline w-full" onClick={() => doneHere.forEach((i) => deleteItem(i.id))}>
            Clear {doneHere.length} done item{doneHere.length === 1 ? "" : "s"} for good
          </button>
        )}
        {confirm ? (
          <button
            className="btn w-full bg-red-600 text-white"
            onClick={() => {
              deleteSection(section.id);
              onClose();
            }}
          >
            Delete “{current.title}” and its items
          </button>
        ) : (
          <button className="btn-ghost w-full text-red-600" onClick={() => setConfirm(true)}>
            Delete section…
          </button>
        )}
        <button
          className="btn-primary w-full"
          onClick={() => {
            if (title.trim() && title !== current.title) updateSection(section.id, { title: title.trim() });
            onClose();
          }}
        >
          Done
        </button>
      </div>
    </Sheet>
  );
}

function ItemSheet({ item, onClose }: { item: ListItem; onClose: () => void }) {
  const { updateItem, deleteItem, sections, planItems, unplanItem } = useLists();
  const [text, setText] = useState(item.text);
  const linked = !!item.task_id && !!item.task;
  const [planDate, setPlanDate] = useState<string | null | undefined>(linked ? item.task!.plan_date : undefined); // undefined = not on planner
  const [planTime, setPlanTime] = useState(linked && item.task!.start_at ? toTimeInput(item.task!.start_at) : "");
  const [planErr, setPlanErr] = useState<string | null>(null);
  const [repeat, setRepeat] = useState<number | null>(item.repeat_days ?? null);
  const [sectionId, setSectionId] = useState(item.section_id);
  const [remindAt, setRemindAt] = useState<string | null>(item.remind_at);
  const today = todayCT();
  const nowMin = useNowMin();

  const quick: { label: string; iso: string }[] = [];
  if (nowMin !== null && nowMin < 17 * 60) quick.push({ label: "This evening 6p", iso: ctToISO(today, 18 * 60) });
  if (nowMin !== null && nowMin < 11 * 60 + 30) quick.push({ label: "Noon today", iso: ctToISO(today, 12 * 60) });
  quick.push({ label: "Tomorrow 9a", iso: ctToISO(addDays(today, 1), 9 * 60) });
  quick.push({ label: "Saturday 10a", iso: ctToISO(nextWeekday(today, 5), 10 * 60) });

  const [customDate, setCustomDate] = useState(remindAt ? ctDateOf(remindAt) : today);
  const [customTime, setCustomTime] = useState(remindAt ? toTimeInput(remindAt) : "");

  const save = async () => {
    const patch: Partial<ListItem> = {};
    if (text.trim() && text.trim() !== item.text) patch.text = text.trim();
    if (sectionId !== item.section_id) patch.section_id = sectionId;
    if (repeat !== (item.repeat_days ?? null)) patch.repeat_days = repeat;
    if (remindAt !== item.remind_at) {
      patch.remind_at = remindAt;
      patch.notified_at = null;
    }
    if (Object.keys(patch).length) await updateItem(item.id, patch);
    if (planDate === undefined) {
      if (linked) await unplanItem(item.id);
    } else {
      const startAt = planDate && planTime ? fromTimeInput(planDate, planTime) : null;
      const changed = !linked || planDate !== item.task!.plan_date || startAt !== (item.task!.start_at ? new Date(item.task!.start_at).toISOString() : null);
      if (changed) {
        const e = await planItems([{ itemId: item.id, date: planDate, startAt: startAt ? new Date(startAt).toISOString() : null }]);
        if (e) return setPlanErr(e);
      }
    }
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title="Item">
      <div className="space-y-4">
        <input className="input text-lg" value={text} onChange={(e) => setText(e.target.value)} />
        <div>
          <div className="mb-2 text-sm text-stone-500">Section</div>
          <div className="flex flex-wrap gap-2">
            {sections.map((s) => {
              const c = colorOf(s.color);
              return (
                <button
                  key={s.id}
                  onClick={() => setSectionId(s.id)}
                  className={`min-h-10 rounded-full px-3 text-sm font-medium ${sectionId === s.id ? `${c.band} text-white` : `${c.soft} ${c.text}`}`}
                >
                  {s.title}
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <div className="mb-2 text-sm text-stone-500">Repeat {repeat && <span className="text-xs">· comes back {repeat === 1 ? "the next day" : `${repeat} days`} after you check it off</span>}</div>
          <div className="flex flex-wrap gap-2">
            {REPEATS.map((r) => (
              <button
                key={r.label}
                onClick={() => setRepeat(r.days)}
                className={`min-h-10 rounded-full px-3 text-sm ${repeat === r.days ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "bg-stone-100 dark:bg-stone-800"}`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-2 text-sm text-stone-500">
            On my planner {planDate !== undefined && <strong className="text-stone-800 dark:text-stone-200">· {plannedLabel(planDate, planDate && planTime ? fromTimeInput(planDate, planTime) : null)}</strong>}
          </div>
          <div className="flex flex-wrap gap-2">
            {planDays(today).map((d) => (
              <button
                key={d.label}
                onClick={() => setPlanDate(d.date)}
                className={`min-h-10 rounded-full px-3 text-sm ${planDate !== undefined && planDate === d.date ? "bg-amber-500 text-white" : "bg-stone-100 dark:bg-stone-800"}`}
              >
                {d.label}
              </button>
            ))}
            {planDate !== undefined && (
              <button className="min-h-10 rounded-full px-3 text-sm text-red-600" onClick={() => setPlanDate(undefined)}>
                Not on planner
              </button>
            )}
          </div>
          {planDate && (
            <label className="mt-2 flex items-center gap-2 text-sm text-stone-500">
              At
              <input type="time" className="input tnum max-w-36" value={planTime} onChange={(e) => setPlanTime(e.target.value)} aria-label="Planner time" />
              <span className="text-xs">(optional, puts it on the timeline)</span>
            </label>
          )}
          {planErr && <p className="mt-1 text-sm text-red-600">{planErr}</p>}
        </div>
        <div>
          <div className="mb-2 text-sm text-stone-500">Remind me {remindAt && <strong className="text-stone-800 dark:text-stone-200">· {reminderLabel(remindAt)}</strong>}</div>
          <div className="flex flex-wrap gap-2">
            {quick.map((q) => (
              <button
                key={q.label}
                onClick={() => setRemindAt(q.iso)}
                className={`min-h-10 rounded-full px-3 text-sm ${remindAt === q.iso ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "bg-stone-100 dark:bg-stone-800"}`}
              >
                {q.label}
              </button>
            ))}
            {remindAt && (
              <button className="min-h-10 rounded-full px-3 text-sm text-red-600" onClick={() => setRemindAt(null)}>
                No reminder
              </button>
            )}
          </div>
          <div className="mt-2 flex gap-2">
            <input type="date" className="input" value={customDate} min={today} onChange={(e) => setCustomDate(e.target.value)} />
            <input
              type="time"
              className="input tnum"
              value={customTime}
              onChange={(e) => {
                setCustomTime(e.target.value);
                const iso = fromTimeInput(customDate, e.target.value);
                if (iso) setRemindAt(iso);
              }}
            />
          </div>
          <p className="mt-1 text-xs text-stone-400">Turn on notifications in Settings to get these on your phone.</p>
        </div>
        <button className="btn-primary w-full" onClick={save}>
          Save
        </button>
        <button
          className="btn-ghost w-full text-red-600"
          onClick={() => {
            deleteItem(item.id);
            onClose();
          }}
        >
          Delete item
        </button>
      </div>
    </Sheet>
  );
}

function useNowMin() {
  const [m, setM] = useState<number | null>(null);
  useEffect(() => {
    // Current Chicago time, read once on open.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setM(ctMinutesOf(new Date()));
  }, []);
  return m;
}

/** Next given weekday (0 = Mon … 6 = Sun) strictly after today. */
function nextWeekday(today: string, target: number) {
  for (let i = 1; i <= 7; i++) {
    const d = addDays(today, i);
    const [y, mo, da] = d.split("-").map(Number);
    if ((new Date(Date.UTC(y, mo - 1, da)).getUTCDay() + 6) % 7 === target) return d;
  }
  return addDays(today, 7);
}
