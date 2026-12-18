"use client";
import { OneOnOneTopics } from "./OneOnOneTopics";
import { useEffect, useMemo, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { addDays, ctDateOf, prettyDate } from "@/lib/time";
import { WIN_TAGS, groupByTag, oneOnOneText, reviewPeriods, reviewText, tagTitle, winSuggestions, winsSince, type Win, type WinTag } from "@/lib/work";
import type { WorkApi } from "./useWork";
import { Chip, CopyButton, Field, Group, H2 } from "./WorkView";

const monthOf = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });

export function TagPicker({ tags, onChange, label = "Tags" }: { tags: WinTag[]; onChange: (t: WinTag[]) => void; label?: string }) {
  return (
    <Group label={label}>
      <div className="flex flex-wrap gap-1">
        {WIN_TAGS.map((t) => (
          <Chip key={t} on={tags.includes(t)} onClick={() => onChange(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])}>
            {t}
          </Chip>
        ))}
      </div>
    </Group>
  );
}

export function Wins({ w, onLinks }: { w: WorkApi; onLinks: () => void }) {
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<WinTag | null>(null);
  const [edit, setEdit] = useState<Win | null>(null);

  const shown = filter ? w.wins.filter((x) => x.tags.includes(filter)) : w.wins;
  const months = useMemo(() => {
    const m = new Map<string, Win[]>();
    for (const x of shown) m.set(monthOf(x.day), [...(m.get(monthOf(x.day)) ?? []), x]);
    return [...m];
  }, [shown]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <div className="space-y-4">
        <AddWin w={w} />
        <FromTasks w={w} />
        {picking && (
          <ResumeBar
            w={w}
            picked={picked}
            onDone={() => {
              setPicking(false);
              setPicked(new Set());
            }}
          />
        )}
        <section className="space-y-3" aria-label="Wins log">
          <div className="flex flex-wrap items-center gap-1">
            <H2>All wins · {w.wins.length}</H2>
            <div className="ml-auto flex flex-wrap gap-1" role="group" aria-label="Show tag">
              {WIN_TAGS.map((t) => (
                <button
                  key={t}
                  aria-pressed={filter === t}
                  onClick={() => setFilter(filter === t ? null : t)}
                  className={`min-h-11 rounded-full px-3 text-xs ${filter === t ? "bg-blue-600 text-white" : "bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300"}`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          {w.wins.length === 0 && (
            <p className="card p-4 text-stone-500">
              No wins yet. One line a day is plenty: &ldquo;Fixed the pick-ticket report for the warehouse.&rdquo; On workdays, Shutdown
              asks for one.
            </p>
          )}
          {months.map(([month, list]) => (
            <div key={month} className="card divide-y divide-stone-100 dark:divide-stone-800">
              <div className="px-4 py-2 text-sm font-semibold text-stone-500">
                {month} · {list.length}
              </div>
              {list.map((x) => (
                <div key={x.id} className="flex min-h-12 items-start gap-3 px-4 py-2">
                  {picking && (
                    <input
                      type="checkbox"
                      className="mt-1 h-5 w-5"
                      aria-label={`Use "${x.text}"`}
                      checked={picked.has(x.id)}
                      onChange={() => {
                        const n = new Set(picked);
                        if (n.has(x.id)) n.delete(x.id);
                        else n.add(x.id);
                        setPicked(n);
                      }}
                    />
                  )}
                  <button className="flex-1 text-left" onClick={() => !picking && setEdit(x)} disabled={picking}>
                    <span>{x.text}</span>
                    <span className="mt-0.5 flex flex-wrap gap-1 text-xs text-stone-500">
                      <span className="tnum">{prettyDate(x.day, w.today)}</span>
                      {x.tags.map((t) => (
                        <span key={t} className="rounded bg-blue-50 px-1.5 text-blue-800 dark:bg-blue-950 dark:text-blue-200">
                          {t}
                        </span>
                      ))}
                    </span>
                  </button>
                </div>
              ))}
            </div>
          ))}
        </section>
      </div>
      <div className="space-y-4">
        <OneOnOneCard w={w} onLinks={onLinks} />
        <ReviewCard w={w} />
        <ResumeCard w={w} picking={picking} onPick={() => setPicking(true)} />
      </div>
      {edit && <WinSheet w={w} win={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function AddWin({ w }: { w: WorkApi }) {
  const [text, setText] = useState("");
  const [tags, setTags] = useState<WinTag[]>([]);
  const [yesterday, setYesterday] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const todays = w.wins.filter((x) => x.day === w.today);
  const add = async () => {
    if (!text.trim()) return;
    const err = await w.saveWin({ text, tags, day: yesterday ? addDays(w.today, -1) : w.today });
    if (err) setError(err);
    else {
      setText("");
      setTags([]);
      setError(null);
    }
  };
  return (
    <section className="card space-y-3 p-4" aria-label="Log a win">
      <label className="block">
        <span className="mb-1 block font-semibold">
          {todays.length ? `Another win ${yesterday ? "yesterday" : "today"}?` : "Today's win"}
        </span>
        <input
          className="input text-lg"
          value={text}
          maxLength={500}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="Fixed the pick-ticket report for the warehouse"
        />
      </label>
      <TagPicker tags={tags} onChange={setTags} />
      <div className="flex items-center gap-2">
        <label className="flex min-h-11 items-center gap-2 text-sm text-stone-600 dark:text-stone-400">
          <input type="checkbox" className="h-5 w-5" checked={yesterday} onChange={(e) => setYesterday(e.target.checked)} />
          It was yesterday
        </label>
        <button className="btn-primary ml-auto" onClick={add} disabled={!text.trim()}>
          Log win
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </section>
  );
}

const noKey = (uid: string) => `lifehub:win-not:${uid}`;

/** Work tasks you finished this past week, offered as wins. Worked out on this device; nothing is sent. */
function FromTasks({ w }: { w: WorkApi }) {
  const [no, setNo] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!w.userId) return;
    const t = setTimeout(() => {
      try {
        setNo(JSON.parse(localStorage.getItem(noKey(w.userId!)) ?? "[]"));
      } catch {
        setNo([]);
      }
    }, 0);
    return () => clearTimeout(t);
  }, [w.userId]);
  const list = winSuggestions(w.doneWork, w.wins, no);
  if (!list.length) return null;
  const dismiss = (id: string) => {
    const next = [...no, id].slice(-200);
    setNo(next);
    if (w.userId) localStorage.setItem(noKey(w.userId), JSON.stringify(next));
  };
  return (
    <section className="card space-y-2 p-4" aria-label="Wins from finished tasks">
      <H2>From tasks you finished</H2>
      <p className="text-sm text-stone-500">Any of these worth keeping as a win?</p>
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {list.map((t) => (
          <li key={t.id} className="flex min-h-12 items-center gap-2 py-1">
            <span className="min-w-0 flex-1">
              <span className="block">{t.title}</span>
              <span className="tnum text-xs text-stone-500">Done {prettyDate(ctDateOf(t.completed_at), w.today).replace(/^(Today|Yesterday)$/, (x) => x.toLowerCase())}</span>
            </span>
            <button
              className="btn-outline shrink-0"
              aria-label={`Add as a win: ${t.title}`}
              onClick={async () => {
                const err = await w.saveWin({ text: t.title, tags: [], day: ctDateOf(t.completed_at) });
                setError(err ?? null);
              }}
            >
              + Win
            </button>
            <button
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
              aria-label={`Not a win: ${t.title}`}
              onClick={() => dismiss(t.id)}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </section>
  );
}

function OneOnOneCard({ w, onLinks }: { w: WorkApi; onLinks: () => void }) {
  const s = w.settings;
  const last = s?.last_one_on_one ?? null;
  const since = winsSince(w.wins, last);
  const inc = w.incidents.filter((i) => !last || i.happened_on > last);
  return (
    <section className="card space-y-3 p-4" aria-label="For your 1:1">
      <H2>For your 1:1{s?.manager ? ` with ${s.manager}` : ""}</H2>
      <p>
        <span className="tnum text-2xl font-semibold">{since.length}</span> win{since.length === 1 ? "" : "s"}
        {inc.length > 0 && (
          <>
            {" "}
            · <span className="tnum">{inc.length}</span> on-call
          </>
        )}{" "}
        <span className="text-sm text-stone-500">since {last ? `your last 1:1 (${prettyDate(last, w.today)})` : "you started"}</span>
      </p>
      {since.length > 0 && (
        <ul className="space-y-1 text-sm">
          {since.slice(-5).map((x) => (
            <li key={x.id} className="truncate">
              · {x.text}
            </li>
          ))}
          {since.length > 5 && <li className="text-stone-500">and {since.length - 5} more</li>}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <CopyButton text={() => oneOnOneText(w.wins, w.incidents, last, s?.manager ?? null)} label="Copy for 1:1" />
        <button className="btn-ghost" disabled={last === w.today} onClick={() => w.saveSettings({ last_one_on_one: w.today })}>
          {last === w.today ? "1:1 marked today ✓" : "Had my 1:1 today"}
        </button>
      </div>
      {!s?.manager && (
        <button className="text-sm text-stone-500 underline" onClick={onLinks}>
          Who&apos;s your 1:1 with?
        </button>
      )}
      <OneOnOneTopics onSent={() => void w.reload()} />
    </section>
  );
}

function ReviewCard({ w }: { w: WorkApi }) {
  const periods = useMemo(() => reviewPeriods(w.today), [w.today]);
  const [i, setI] = useState(0);
  const p = periods[i];
  const groups = groupByTag(w.wins, p);
  const total = w.wins.filter((x) => x.day >= p.from && x.day <= p.to).length;
  return (
    <section className="card space-y-3 p-4" aria-label="For review time">
      <H2>For review time</H2>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Period">
        {periods.map((x, j) => (
          <Chip key={x.label} on={i === j} onClick={() => setI(j)}>
            {x.label}
          </Chip>
        ))}
      </div>
      <p>
        <span className="tnum text-2xl font-semibold">{total}</span> win{total === 1 ? "" : "s"} in {p.label}
      </p>
      {groups.length > 0 && (
        <ul className="grid grid-cols-2 gap-1 text-sm">
          {groups.map((g) => (
            <li key={g.tag} className="flex justify-between rounded-lg bg-stone-50 px-2 py-1 dark:bg-stone-800">
              <span>{tagTitle(g.tag)}</span>
              <span className="tnum font-medium">{g.wins.length}</span>
            </li>
          ))}
        </ul>
      )}
      <CopyButton text={() => reviewText(w.wins, w.incidents, p)} label="Copy summary" />
    </section>
  );
}

function ResumeCard({ w, picking, onPick }: { w: WorkApi; picking: boolean; onPick: () => void }) {
  const s = w.settings;
  const all = () => w.bullets.map((b) => `• ${b.text}`).join("\n");
  return (
    <section className="card space-y-3 p-4" aria-label="Résumé bullets">
      <H2>Résumé bullets</H2>
      {w.bullets.length === 0 ? (
        <p className="text-sm text-stone-500">
          Pick your best wins and Claude writes résumé bullets from them. Only the wins you pick are sent.
        </p>
      ) : (
        <ul className="space-y-2 text-sm">
          {w.bullets.map((b) => (
            <li key={b.id} className="flex items-start gap-2">
              <span className="flex-1">• {b.text}</span>
              <button
                className="-my-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-red-600 dark:hover:bg-stone-800"
                aria-label={`Delete bullet: ${b.text}`}
                onClick={() => w.deleteBullet(b.id)}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {!picking && (
          <button className="btn-outline" onClick={onPick} disabled={w.wins.length === 0}>
            Pick wins
          </button>
        )}
        {w.bullets.length > 0 && <CopyButton text={all} label="Copy all" className="btn-ghost" />}
        {s?.job_hunt_url && w.bullets.length > 0 && (
          <a className="btn-ghost" href={s.job_hunt_url} target="_blank" rel="noreferrer">
            Open Job Hunt ↗
          </a>
        )}
      </div>
    </section>
  );
}

function ResumeBar({ w, picked, onDone }: { w: WorkApi; picked: Set<string>; onDone: () => void }) {
  const [role, setRole] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <section
      className="sticky top-2 z-10 space-y-2 rounded-2xl border border-blue-200 bg-blue-50 p-3 shadow md:top-16 xl:top-2 dark:border-blue-900 dark:bg-blue-950"
      aria-label="Résumé mode"
    >
      <p className="text-sm">
        <strong className="tnum">{picked.size}</strong> picked. Tick the wins below, up to 30.
      </p>
      <input
        className="input"
        value={role}
        onChange={(e) => setRole(e.target.value)}
        maxLength={80}
        placeholder="Target role (optional), e.g. Business Analyst"
        aria-label="Target role"
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-ghost" onClick={onDone}>
          Cancel
        </button>
        <button
          className="btn-primary flex-1"
          disabled={busy || picked.size === 0 || picked.size > 30}
          onClick={async () => {
            setBusy(true);
            setError(null);
            const r = await w.writeBullets([...picked], role);
            setBusy(false);
            if (r.error) setError(r.error);
            else onDone();
          }}
        >
          {busy ? "Writing…" : "Write bullets with Claude"}
        </button>
      </div>
    </section>
  );
}

function WinSheet({ w, win, onClose }: { w: WorkApi; win: Win; onClose: () => void }) {
  const [text, setText] = useState(win.text);
  const [tags, setTags] = useState<WinTag[]>(win.tags);
  const [day, setDay] = useState(win.day);
  return (
    <Sheet open onClose={onClose} title="Edit win">
      <div className="space-y-3">
        <Field label="Win">
          <input className="input" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
        </Field>
        <TagPicker tags={tags} onChange={setTags} />
        <Field label="Day">
          <input className="input" type="date" value={day} max={w.today} onChange={(e) => setDay(e.target.value)} />
        </Field>
        <div className="flex gap-2">
          <button
            className="btn-ghost text-red-600"
            onClick={async () => {
              await w.deleteWin(win.id);
              onClose();
            }}
          >
            Delete
          </button>
          <button
            className="btn-primary flex-1"
            disabled={!text.trim() || !day}
            onClick={async () => {
              if (!(await w.saveWin({ id: win.id, text, tags, day }))) onClose();
            }}
          >
            Save
          </button>
        </div>
      </div>
    </Sheet>
  );
}
