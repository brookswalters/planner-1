"use client";
import { useEffect, useRef, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { KIND_META, MEMORY_KINDS, SPORTS, splitPeople, type Memory, type MemoryDraft, type MemoryKind } from "@/lib/memories";

type Props = {
  open: boolean;
  memory: Memory | null; // null = new
  today: string;
  urls: Record<string, string>;
  want: (paths: string[]) => void;
  onSave: (d: MemoryDraft & { id?: string }, photos: File[], removed: string[]) => Promise<string | null>;
  onDelete: (m: Memory) => Promise<void>;
  onClose: () => void;
};

const numOrNull = (s: string) => (s.trim() === "" || !Number.isFinite(+s) ? null : Math.round(+s));

export function MemoryForm({ open, memory, today, urls, want, onSave, onDelete, onClose }: Props) {
  return (
    <Sheet open={open} onClose={onClose} title={memory ? "Edit memory" : "New memory"} wide>
      {open && <Form key={memory?.id ?? "new"} memory={memory} today={today} urls={urls} want={want} onSave={onSave} onDelete={onDelete} onClose={onClose} />}
    </Sheet>
  );
}

function Form({ memory, today, urls, want, onSave, onDelete, onClose }: Omit<Props, "open">) {
  const d = memory?.details ?? {};
  const [kind, setKind] = useState<MemoryKind>(memory?.kind ?? "game");
  const [title, setTitle] = useState(memory?.title ?? "");
  const [day, setDay] = useState(memory?.happened_on ?? today);
  const [place, setPlace] = useState(memory?.place ?? "");
  const [people, setPeople] = useState((memory?.people ?? []).join(", "));
  const [rating, setRating] = useState<number | null>(memory?.rating ?? null);
  const [notes, setNotes] = useState(memory?.notes ?? "");
  const [sport, setSport] = useState((d.sport as string) ?? "");
  const [home, setHome] = useState((d.home_team as string) ?? "");
  const [away, setAway] = useState((d.away_team as string) ?? "");
  const [homeScore, setHomeScore] = useState(d.home_score != null ? String(d.home_score) : "");
  const [awayScore, setAwayScore] = useState(d.away_score != null ? String(d.away_score) : "");
  const [myTeam, setMyTeam] = useState((d.my_team as string) ?? "");
  const [result, setResult] = useState<"win" | "loss" | "tie" | "">((d.result as "win") ?? "");
  const [seat, setSeat] = useState((d.seat as string) ?? "");
  const [golfScore, setGolfScore] = useState(d.score != null ? String(d.score) : "");
  const [link, setLink] = useState((d.link as string) ?? "");
  const [photos, setPhotos] = useState<File[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const kept = (memory?.photo_paths ?? []).filter((p) => !removed.includes(p));

  useEffect(() => {
    if (memory?.photo_paths.length) want(memory.photo_paths);
  }, [memory, want]);

  const save = async () => {
    if (!title.trim()) return setError("Give it a title.");
    const details: Record<string, unknown> = {};
    if (kind === "game") {
      Object.assign(details, {
        sport: sport || null,
        home_team: home.trim() || null,
        away_team: away.trim() || null,
        home_score: numOrNull(homeScore),
        away_score: numOrNull(awayScore),
        my_team: myTeam.trim() || null,
        result: result || null,
        seat: seat.trim() || null,
      });
    }
    if (kind === "golf_round") Object.assign(details, { score: numOrNull(golfScore), link: link.trim() || null });
    setBusy(true);
    const err = await onSave(
      {
        id: memory?.id,
        kind,
        title: title.trim().slice(0, 200),
        happened_on: day || today,
        place: place.trim() || null,
        people: splitPeople(people),
        rating,
        notes: notes.trim() || null,
        details,
      },
      photos,
      removed,
    );
    setBusy(false);
    if (err) setError(err);
    if (!err || err.startsWith("Saved")) onClose();
  };

  const placeLabel = kind === "game" ? "Stadium / arena" : kind === "golf_round" ? "Course" : kind === "concert" ? "Venue" : "Place";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Kind">
        {MEMORY_KINDS.map((k) => (
          <button
            key={k}
            role="radio"
            aria-checked={kind === k}
            onClick={() => setKind(k)}
            className={`min-h-10 rounded-full px-3 text-sm ${kind === k ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "bg-stone-100 dark:bg-stone-800"}`}
          >
            {KIND_META[k].emoji} {KIND_META[k].label}
          </button>
        ))}
      </div>
      <input className="input w-full text-lg" placeholder={kind === "game" ? "Bucks vs Bulls" : "What happened?"} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title" />
      <div className="grid grid-cols-2 gap-2">
        <input type="date" className="input" value={day} max={today} onChange={(e) => setDay(e.target.value)} aria-label="Date" />
        <input className="input" placeholder={placeLabel} value={place} onChange={(e) => setPlace(e.target.value)} aria-label={placeLabel} />
      </div>
      <input className="input w-full" placeholder="Who with? (Austin, Ken)" value={people} onChange={(e) => setPeople(e.target.value)} aria-label="People" />

      {kind === "game" && (
        <fieldset className="grid grid-cols-2 gap-2 rounded-xl bg-stone-50 p-3 dark:bg-stone-950">
          <legend className="sr-only">Game</legend>
          <select className="input col-span-2" value={sport} onChange={(e) => setSport(e.target.value)} aria-label="Sport">
            <option value="">Sport</option>
            {SPORTS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <input className="input" placeholder="Away team" value={away} onChange={(e) => setAway(e.target.value)} aria-label="Away team" />
          <input className="input" placeholder="Home team" value={home} onChange={(e) => setHome(e.target.value)} aria-label="Home team" />
          <input className="input" inputMode="numeric" placeholder="Away score" value={awayScore} onChange={(e) => setAwayScore(e.target.value)} aria-label="Away score" />
          <input className="input" inputMode="numeric" placeholder="Home score" value={homeScore} onChange={(e) => setHomeScore(e.target.value)} aria-label="Home score" />
          <input className="input" placeholder="My team" value={myTeam} onChange={(e) => setMyTeam(e.target.value)} aria-label="My team" />
          <select className="input" value={result} onChange={(e) => setResult(e.target.value as "win")} aria-label="Result for my team">
            <option value="">Result (if no score)</option>
            <option value="win">Won</option>
            <option value="loss">Lost</option>
            <option value="tie">Tie</option>
          </select>
          <input className="input col-span-2" placeholder="Seats (Section 112, Row 8)" value={seat} onChange={(e) => setSeat(e.target.value)} aria-label="Seats" />
        </fieldset>
      )}
      {kind === "golf_round" && (
        <fieldset className="grid grid-cols-2 gap-2 rounded-xl bg-stone-50 p-3 dark:bg-stone-950">
          <legend className="sr-only">Golf</legend>
          <input className="input" inputMode="numeric" placeholder="Score" value={golfScore} onChange={(e) => setGolfScore(e.target.value)} aria-label="Score" />
          <input className="input" type="url" placeholder="GHIN / 18Birdies link" value={link} onChange={(e) => setLink(e.target.value)} aria-label="Scorecard link" />
        </fieldset>
      )}

      <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating">
        <span className="mr-2 text-sm text-stone-500">Rating</span>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} star${n === 1 ? "" : "s"}`}
            onClick={() => setRating(rating === n ? null : n)}
            className={`h-10 w-10 text-2xl ${rating && n <= rating ? "text-amber-500" : "text-stone-300 dark:text-stone-600"}`}
          >
            ★
          </button>
        ))}
      </div>
      <textarea className="input min-h-20 w-full" placeholder="Notes: what made it memorable" value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="Notes" />

      <div>
        <div className="flex flex-wrap gap-2">
          {kept.map((p) => (
            <div key={p} className="relative h-20 w-20 overflow-hidden rounded-xl bg-stone-100 dark:bg-stone-800">
              {/* eslint-disable-next-line @next/next/no-img-element -- private signed URL */}
              {urls[p] && <img src={urls[p]} alt="" className="h-full w-full object-cover" />}
              <button className="absolute right-1 top-1 h-6 w-6 rounded-full bg-black/60 text-xs text-white" onClick={() => setRemoved([...removed, p])} aria-label="Remove photo">
                ✕
              </button>
            </div>
          ))}
          {photos.map((f, i) => (
            <div key={i} className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl bg-stone-100 p-1 text-center text-[10px] text-stone-500 dark:bg-stone-800">
              {f.name.slice(0, 24)}
              <button className="absolute right-1 top-1 h-6 w-6 rounded-full bg-black/60 text-xs text-white" onClick={() => setPhotos(photos.filter((_, j) => j !== i))} aria-label="Remove new photo">
                ✕
              </button>
            </div>
          ))}
          <button className="flex h-20 w-20 items-center justify-center rounded-xl border-2 border-dashed border-stone-300 text-sm text-stone-500 dark:border-stone-700" onClick={() => fileRef.current?.click()}>
            + Photo
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          aria-label="Add photos"
          onChange={(e) => {
            setPhotos([...photos, ...Array.from(e.target.files ?? [])].slice(0, 12));
            e.target.value = "";
          }}
        />
      </div>

      {error && <p className="text-red-600">{error}</p>}
      <div className="flex gap-2">
        {memory && (
          <button
            className="btn-ghost text-red-600"
            onClick={async () => {
              if (!confirm("Delete this memory and its photos?")) return;
              await onDelete(memory);
              onClose();
            }}
          >
            Delete
          </button>
        )}
        <button className="btn-primary ml-auto" onClick={save} disabled={busy}>
          {busy ? (photos.length ? "Uploading…" : "Saving…") : "Save memory"}
        </button>
      </div>
    </div>
  );
}
