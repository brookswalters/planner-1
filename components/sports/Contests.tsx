"use client";
// Contests & pools: pick'em, brackets, survivor, daily fantasy. Entry, deadline, where you stand, what you won.
import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import { CONTEST_KINDS, SPORTS, type Contest, type ContestKind } from "@/lib/sports";
import { Err, H2, fromLocalInput, moneyOrNull, toLocalInput, usd, whenLabel } from "./parts";
import type { SportsApi } from "./useSports";

const kindLabel = (k: ContestKind) => CONTEST_KINDS.find((x) => x.id === k)?.label ?? "Other";
const STATUS: Record<Contest["status"], string> = { open: "Picks due", active: "In progress", done: "Done" };

export function ContestsTab({ api }: { api: SportsApi }) {
  const [editing, setEditing] = useState<Partial<Contest> | null>(null);
  const now = new Date().toISOString();
  const live = api.contests.filter((c) => c.status !== "done");
  const done = api.contests.filter((c) => c.status === "done").reverse();
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <H2>Contests & pools</H2>
        <button type="button" className="btn-outline" onClick={() => setEditing({ kind: "pickem", status: "open" })}>
          + Add a contest
        </button>
      </div>
      {!api.contests.length && <p className="card p-4 text-sm text-stone-500">Office pools, pick&apos;em, March Madness brackets, survivor: add one to keep its deadline, buy-in and where you stand.</p>}
      {live.length > 0 && (
        <ul className="card divide-y divide-stone-100 dark:divide-stone-800">
          {live.map((c) => (
            <Row key={c.id} c={c} late={!!c.deadline && c.deadline < now && c.status === "open"} onEdit={() => setEditing(c)} />
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <>
          <H2>Done</H2>
          <ul className="card divide-y divide-stone-100 dark:divide-stone-800">
            {done.map((c) => (
              <Row key={c.id} c={c} late={false} onEdit={() => setEditing(c)} />
            ))}
          </ul>
        </>
      )}
      {editing && <ContestSheet api={api} initial={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function Row({ c, late, onEdit }: { c: Contest; late: boolean; onEdit: () => void }) {
  return (
    <li>
      <button type="button" className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left" onClick={onEdit} aria-label={`Edit ${c.name}`}>
        <span className="min-w-0">
          <span className="block font-medium">{c.name}</span>
          <span className="block text-sm text-stone-500">
            {kindLabel(c.kind)}
            {c.sport ? ` · ${c.sport}` : ""} · {STATUS[c.status]}
            {c.deadline && c.status === "open" ? ` by ${whenLabel(c.deadline)}` : ""}
            {c.standing ? ` · ${c.standing}` : ""}
          </span>
          {late && <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">Deadline passed: in progress?</span>}
        </span>
        <span className="shrink-0 text-right text-sm">
          {c.entry_fee != null && <span className="block text-stone-500">{usd(c.entry_fee)} in</span>}
          {c.winnings ? <span className="block font-medium text-emerald-700 dark:text-emerald-400">Won {usd(c.winnings)}</span> : null}
        </span>
      </button>
    </li>
  );
}

function ContestSheet({ api, initial, onClose }: { api: SportsApi; initial: Partial<Contest>; onClose: () => void }) {
  const [f, setF] = useState({
    name: initial.name ?? "",
    kind: (initial.kind ?? "pickem") as ContestKind,
    sport: initial.sport ?? "",
    entry_fee: initial.entry_fee != null ? String(initial.entry_fee) : "",
    deadline: toLocalInput(initial.deadline ?? null),
    status: (initial.status ?? "open") as Contest["status"],
    standing: initial.standing ?? "",
    winnings: initial.winnings != null ? String(initial.winnings) : "",
    note: initial.note ?? "",
  });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    if (!f.name.trim()) return setErr("Give it a name.");
    const row = {
      name: f.name.trim().slice(0, 100),
      kind: f.kind,
      sport: f.sport || null,
      entry_fee: moneyOrNull(f.entry_fee),
      deadline: fromLocalInput(f.deadline),
      status: f.status,
      standing: f.standing.trim().slice(0, 60) || null,
      winnings: moneyOrNull(f.winnings),
      note: f.note.trim() || null,
    };
    const e = await api.run((sb) => (initial.id ? sb.from("sports_contests").update(row).eq("id", initial.id) : sb.from("sports_contests").insert({ ...row, user_id: api.userId })));
    if (e) return setErr(e);
    onClose();
  };
  const remove = async () => {
    if (!initial.id || !confirm(`Delete ${initial.name}?`)) return;
    const e = await api.run((sb) => sb.from("sports_contests").delete().eq("id", initial.id!));
    if (e) return setErr(e);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={initial.id ? "Edit contest" : "Add a contest"}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <label className="col-span-2 text-sm">
            <span className="mb-1 block font-medium">Name</span>
            <input className="input" value={f.name} onChange={set("name")} placeholder="Office pick'em" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Kind</span>
            <select className="input" value={f.kind} onChange={set("kind")}>
              {CONTEST_KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Sport</span>
            <select className="input" value={f.sport} onChange={set("sport")}>
              <option value="">—</option>
              {SPORTS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Buy-in</span>
            <input className="input" inputMode="decimal" value={f.entry_fee} onChange={set("entry_fee")} placeholder="$" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Status</span>
            <select className="input" value={f.status} onChange={set("status")}>
              {(Object.keys(STATUS) as Contest["status"][]).map((s) => (
                <option key={s} value={s}>
                  {STATUS[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="col-span-2 text-sm">
            <span className="mb-1 block font-medium">Picks due</span>
            <input className="input" type="datetime-local" value={f.deadline} onChange={set("deadline")} aria-label="Deadline" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Where you stand</span>
            <input className="input" value={f.standing} onChange={set("standing")} placeholder="4th of 20" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Won</span>
            <input className="input" inputMode="decimal" value={f.winnings} onChange={set("winnings")} placeholder="$" />
          </label>
          <label className="col-span-2 text-sm">
            <span className="mb-1 block font-medium">Note</span>
            <input className="input" value={f.note} onChange={set("note")} />
          </label>
        </div>
        <p className="text-xs text-stone-500">The deadline shows on your Calendar under Sports.</p>
        <Err msg={err} />
        <div className="flex justify-end gap-2">
          {initial.id && (
            <button type="button" className="btn-ghost mr-auto text-red-700" onClick={() => void remove()}>
              Delete
            </button>
          )}
          <button type="button" className="btn-primary" onClick={() => void save()}>
            Save
          </button>
        </div>
      </div>
    </Sheet>
  );
}
