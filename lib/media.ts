// Watch / read list: types, the Letterboxd export parser, the Letterboxd RSS parser, and small views.
// Pure: shared by the page, the sync route and tests.

export const MEDIA_KINDS = ["movie", "show", "book"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export const MEDIA_STATUSES = ["want", "watching", "done", "dropped"] as const;
export type MediaStatus = (typeof MEDIA_STATUSES)[number];

export type Media = {
  id: string;
  kind: MediaKind;
  title: string;
  year: number | null;
  status: MediaStatus;
  rating: number | null;
  watched_on: string | null;
  rewatch: boolean;
  review: string | null;
  recommended_by: string | null;
  letterboxd_uri: string | null;
  creator: string | null;
  source: "app" | "letterboxd";
  created_at: string;
};

/** A row to upsert on (kind, title, year). */
export type MediaRow = {
  kind: MediaKind;
  title: string;
  year: number | null;
  status: MediaStatus;
  rating?: number | null;
  watched_on?: string | null;
  rewatch?: boolean;
  review?: string | null;
  letterboxd_uri?: string | null;
  source: "letterboxd";
};

export const KIND_LABEL: Record<MediaKind, { one: string; emoji: string; want: string; doing: string; done: string }> = {
  movie: { one: "Movie", emoji: "🎬", want: "Want to watch", doing: "Watching", done: "Watched" },
  show: { one: "Show", emoji: "📺", want: "Want to watch", doing: "Watching", done: "Watched" },
  book: { one: "Book", emoji: "📚", want: "Want to read", doing: "Reading", done: "Read" },
};

/** "★★★½" for 3.5. */
export function stars(r: number | null | undefined): string {
  if (!r) return "";
  const whole = Math.floor(r);
  return "★".repeat(whole) + (r - whole >= 0.5 ? "½" : "");
}

// ---- CSV ----------------------------------------------------------------------------------------

/** RFC 4180-ish CSV: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim() !== ""));
  if (!head) return [];
  const keys = head.map((h) => h.trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

const toYear = (s: string | undefined) => {
  const n = Number(s);
  return Number.isInteger(n) && n >= 1870 && n <= 2100 ? n : null;
};
const toDate = (s: string | undefined) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
const toRating = (s: string | undefined) => {
  const n = Number(s);
  return s && Number.isFinite(n) && n >= 0.5 && n <= 5 ? Math.round(n * 2) / 2 : null;
};
const keyOf = (title: string, year: number | null) => `${title.toLowerCase()}|${year ?? ""}`;

/**
 * Letterboxd's export (Settings → Import & Export → Export your data) → one row per film.
 * watched.csv marks it watched, watchlist.csv adds the ones not watched yet, ratings.csv gives the
 * rating, diary.csv / reviews.csv give the last watch date, rewatches and the latest review.
 * `files` is keyed by file name (folders ignored).
 */
export function letterboxdRows(files: Record<string, string>): MediaRow[] {
  const get = (name: string) => {
    // The export also has deleted/, orphaned/ and likes/ folders with files of the same names: skip those.
    const k = Object.keys(files)
      .filter((f) => !/(^|\/)(deleted|orphaned|likes)\//i.test(f))
      .find((f) => f.split("/").pop()?.toLowerCase() === name);
    return k ? parseCsv(files[k]) : [];
  };
  type Acc = MediaRow & { entries: number; reviewDate: string };
  const map = new Map<string, Acc>();
  const film = (r: Record<string, string>) => {
    const title = (r.Name ?? "").trim();
    if (!title) return null;
    const year = toYear(r.Year);
    const k = keyOf(title, year);
    let f = map.get(k);
    if (!f) {
      f = { kind: "movie", title: title.slice(0, 300), year, status: "want", source: "letterboxd", entries: 0, reviewDate: "" };
      map.set(k, f);
    }
    return f;
  };
  // Film URIs (boxd.it/xxxx) come from watched / watchlist / ratings; diary URIs are per entry.
  for (const r of get("watchlist.csv")) {
    const f = film(r);
    if (f) f.letterboxd_uri ??= r["Letterboxd URI"] || null;
  }
  for (const r of get("watched.csv")) {
    const f = film(r);
    if (!f) continue;
    f.status = "done";
    f.letterboxd_uri = r["Letterboxd URI"] || f.letterboxd_uri || null;
  }
  for (const r of get("ratings.csv")) {
    const f = film(r);
    if (!f) continue;
    f.rating = toRating(r.Rating) ?? f.rating ?? null;
    f.letterboxd_uri ??= r["Letterboxd URI"] || null;
  }
  for (const name of ["diary.csv", "reviews.csv"]) {
    for (const r of get(name)) {
      const f = film(r);
      if (!f) continue;
      f.status = "done";
      const d = toDate(r["Watched Date"]) ?? toDate(r.Date);
      if (name === "diary.csv") {
        f.entries++;
        if (d && (!f.watched_on || d > f.watched_on)) {
          f.watched_on = d;
          f.rating = toRating(r.Rating) ?? f.rating ?? null;
        }
      } else if (d && (!f.watched_on || d > f.watched_on)) f.watched_on = d;
      if (/^yes$/i.test(r.Rewatch ?? "")) f.rewatch = true;
      const review = (r.Review ?? "").trim();
      if (review && (d ?? "") >= f.reviewDate) {
        f.review = review.slice(0, 20000);
        f.reviewDate = d ?? "";
      }
    }
  }
  return [...map.values()].map(({ entries, reviewDate, ...row }) => {
    void reviewDate;
    return { ...row, rewatch: row.rewatch || entries > 1 };
  });
}

// ---- RSS ----------------------------------------------------------------------------------------

export type RssEntry = {
  title: string;
  year: number | null;
  rating: number | null;
  watched_on: string | null;
  rewatch: boolean;
  link: string;
  review: string | null;
};

const decode = (s: string) =>
  s
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&")
    .trim();
const tag = (block: string, name: string) => {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : null;
};

/** The review text from an RSS item's description (it starts with the poster and "Watched on ..."). */
function reviewFrom(descHtml: string | null): string | null {
  if (!descHtml) return null;
  const paras = [...descHtml.matchAll(/<p>([\s\S]*?)<\/p>/g)]
    .map((m) => m[1].replace(/<[^>]+>/g, "").trim())
    .filter((p) => p && !/^Watched on /.test(p) && !/^This review may contain spoilers/.test(p));
  const text = paras.map(decode).join("\n\n").trim();
  return text || null;
}

/** Diary entries from a member's public Letterboxd feed (lists and other items are skipped). */
export function parseLetterboxdRss(xml: string): RssEntry[] {
  const out: RssEntry[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const b = m[1];
    const title = tag(b, "letterboxd:filmTitle");
    if (!title) continue;
    out.push({
      title: title.slice(0, 300),
      year: toYear(tag(b, "letterboxd:filmYear") ?? undefined),
      rating: toRating(tag(b, "letterboxd:memberRating") ?? undefined),
      watched_on: toDate(tag(b, "letterboxd:watchedDate") ?? undefined),
      rewatch: /^yes$/i.test(tag(b, "letterboxd:rewatch") ?? ""),
      link: tag(b, "link") ?? tag(b, "guid") ?? "",
      review: reviewFrom(tag(b, "description")),
    });
  }
  return out;
}

type Existing = Pick<Media, "title" | "year" | "status" | "watched_on" | "letterboxd_uri" | "rewatch" | "rating" | "review">;

/**
 * Which feed entries change the list. An entry is new unless its film is already marked with that
 * same watch date (that's the de-dupe: re-reading the feed changes nothing). A later watch of a film
 * already watched counts as a rewatch.
 */
export function rssUpdates(entries: RssEntry[], existing: Existing[]): MediaRow[] {
  const have = new Map(existing.map((e) => [keyOf(e.title, e.year), e]));
  const byFilm = new Map<string, RssEntry[]>();
  for (const e of entries) byFilm.set(keyOf(e.title, e.year), [...(byFilm.get(keyOf(e.title, e.year)) ?? []), e]);
  const rows: MediaRow[] = [];
  for (const [k, list] of byFilm) {
    const latest = [...list].sort((a, b) => (b.watched_on ?? "").localeCompare(a.watched_on ?? ""))[0];
    const cur = have.get(k);
    if (cur && cur.status === "done" && (cur.watched_on ?? "") >= (latest.watched_on ?? "")) continue;
    const seenBefore = (cur?.status === "done" && !!cur.watched_on) || list.length > 1;
    rows.push({
      kind: "movie",
      title: cur?.title ?? latest.title,
      year: cur ? cur.year : latest.year,
      status: "done",
      rating: latest.rating ?? cur?.rating ?? null,
      watched_on: latest.watched_on,
      rewatch: latest.rewatch || seenBefore || !!cur?.rewatch,
      review: latest.review ?? cur?.review ?? null,
      letterboxd_uri: cur?.letterboxd_uri ?? latest.link ?? null,
      source: "letterboxd",
    });
  }
  return rows;
}

export const LETTERBOXD_USER = /^[A-Za-z0-9_]{1,40}$/;

/** Counts for the header: this year's watched / read, and the want list. */
export function mediaStats(items: Media[], year: number) {
  const done = items.filter((m) => m.status === "done" && m.watched_on?.startsWith(`${year}-`));
  return {
    movies: done.filter((m) => m.kind === "movie").length,
    shows: done.filter((m) => m.kind === "show").length,
    books: done.filter((m) => m.kind === "book").length,
    want: items.filter((m) => m.status === "want").length,
  };
}
