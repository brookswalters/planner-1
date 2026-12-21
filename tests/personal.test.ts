import { describe, expect, it } from "vitest";
import { daysJournaled, journalStreak, type JournalEntry } from "@/lib/journal";
import { letterboxdRows, mediaStats, parseCsv, parseLetterboxdRss, rssUpdates, stars, type Media } from "@/lib/media";
import { computeMetrics, metricsForPrompt } from "@/lib/review";
import { PACK_STARTER, dateRange, tripMemory, tripPhase, tripSpend, tripWhen, type Trip } from "@/lib/trips";

describe("CSV", () => {
  it("handles quotes, commas and newlines inside fields", () => {
    const rows = parseCsv('﻿Date,Name,Year,Review\r\n2026-01-02,"Crouching Tiger, Hidden Dragon",2000,"Line one\nLine ""two"""\r\n');
    expect(rows).toEqual([{ Date: "2026-01-02", Name: "Crouching Tiger, Hidden Dragon", Year: "2000", Review: 'Line one\nLine "two"' }]);
  });
});

describe("Letterboxd export", () => {
  const files = {
    "letterboxd-me/watched.csv":
      "Date,Name,Year,Letterboxd URI\n2025-03-01,Heat,1995,https://boxd.it/a1\n2025-04-01,Arrival,2016,https://boxd.it/b2\n",
    "letterboxd-me/watchlist.csv":
      "Date,Name,Year,Letterboxd URI\n2025-05-01,Past Lives,2023,https://boxd.it/c3\n2025-05-02,Heat,1995,https://boxd.it/a1\n",
    "letterboxd-me/ratings.csv": "Date,Name,Year,Letterboxd URI,Rating\n2025-03-01,Heat,1995,https://boxd.it/a1,4.5\n",
    "letterboxd-me/diary.csv":
      "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2025-03-01,Heat,1995,https://boxd.it/e1,4,,,2025-02-28\n2026-01-10,Heat,1995,https://boxd.it/e2,5,Yes,,2026-01-09\n2025-04-01,Arrival,2016,https://boxd.it/e3,3.5,,,2025-04-01\n",
    "letterboxd-me/reviews.csv":
      'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n2025-04-01,Arrival,2016,https://boxd.it/e3,3.5,,"Loved the, um, language bits",,2025-04-01\n',
    "letterboxd-me/deleted/diary.csv":
      "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2024-01-01,Cats,2019,https://boxd.it/x,0.5,,,2024-01-01\n",
  };
  const rows = letterboxdRows(files);
  const by = (t: string) => rows.find((r) => r.title === t)!;

  it("makes one row per film from all the files", () => {
    expect(rows.map((r) => r.title).sort()).toEqual(["Arrival", "Heat", "Past Lives"]);
    expect(rows.every((r) => r.kind === "movie" && r.source === "letterboxd")).toBe(true);
  });
  it("uses the latest diary entry and marks rewatches", () => {
    expect(by("Heat")).toMatchObject({
      status: "done",
      year: 1995,
      watched_on: "2026-01-09",
      rating: 5,
      rewatch: true,
      letterboxd_uri: "https://boxd.it/a1",
    });
    expect(by("Arrival")).toMatchObject({
      status: "done",
      watched_on: "2025-04-01",
      rating: 3.5,
      rewatch: false,
      review: "Loved the, um, language bits",
    });
  });
  it("keeps the watchlist as want and skips the deleted folder", () => {
    expect(by("Past Lives")).toMatchObject({ status: "want", letterboxd_uri: "https://boxd.it/c3" });
    expect(by("Past Lives").watched_on ?? null).toBeNull();
    expect(rows.find((r) => r.title === "Cats")).toBeUndefined();
  });
});

const rss = `<?xml version="1.0"?><rss><channel>
<item><title>Heat, 1995 - ★★★★★</title><link>https://letterboxd.com/me/film/heat/1/</link>
<letterboxd:watchedDate>2026-12-12</letterboxd:watchedDate><letterboxd:rewatch>Yes</letterboxd:rewatch>
<letterboxd:filmTitle>Heat</letterboxd:filmTitle><letterboxd:filmYear>1995</letterboxd:filmYear><letterboxd:memberRating>5.0</letterboxd:memberRating>
<description><![CDATA[ <p><img src="x.jpg"/></p> <p>Still the best diner scene &amp; shootout.</p> ]]></description></item>
<item><title>A list</title><link>https://letterboxd.com/me/list/faves/</link><description>list</description></item>
<item><title>Wicked</title><link>https://letterboxd.com/me/film/wicked/</link>
<letterboxd:watchedDate>2026-12-10</letterboxd:watchedDate><letterboxd:rewatch>No</letterboxd:rewatch>
<letterboxd:filmTitle>Wicked</letterboxd:filmTitle><letterboxd:filmYear>2024</letterboxd:filmYear>
<description><![CDATA[<p><img src="y.jpg"/></p><p>Watched on Thursday December 10, 2026.</p>]]></description></item>
</channel></rss>`;

describe("Letterboxd RSS", () => {
  const entries = parseLetterboxdRss(rss);
  it("reads diary items and skips lists", () => {
    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual({
      title: "Heat",
      year: 1995,
      rating: 5,
      watched_on: "2026-12-12",
      rewatch: true,
      link: "https://letterboxd.com/me/film/heat/1/",
      review: "Still the best diner scene & shootout.",
    });
    expect(entries[1]).toMatchObject({ title: "Wicked", rating: null, review: null, rewatch: false });
  });
  it("adds new watches and de-dupes ones already synced", () => {
    const existing = [
      {
        title: "Heat",
        year: 1995,
        status: "done" as const,
        watched_on: "2026-01-09",
        letterboxd_uri: "https://boxd.it/a1",
        rewatch: true,
        rating: 5,
        review: null,
      },
      {
        title: "Wicked",
        year: 2024,
        status: "want" as const,
        watched_on: null,
        letterboxd_uri: null,
        rewatch: false,
        rating: null,
        review: null,
      },
    ];
    const rows = rssUpdates(entries, existing);
    expect(rows.find((r) => r.title === "Heat")).toMatchObject({
      watched_on: "2026-12-12",
      rewatch: true,
      letterboxd_uri: "https://boxd.it/a1",
      review: "Still the best diner scene & shootout.",
    });
    expect(rows.find((r) => r.title === "Wicked")).toMatchObject({ status: "done", watched_on: "2026-12-10", rewatch: false });
    // Reading the same feed again after it's applied changes nothing.
    const after = existing.map((e) => ({ ...e, status: "done" as const, watched_on: e.title === "Heat" ? "2026-12-12" : "2026-12-10" }));
    expect(rssUpdates(entries, after)).toEqual([]);
  });
  it("counts the year and draws stars", () => {
    const m = (p: Partial<Media>) => ({ kind: "movie", status: "done", watched_on: "2026-03-01", ...p }) as Media;
    expect(
      mediaStats([m({}), m({ kind: "book" }), m({ watched_on: "2025-01-01" }), m({ status: "want", watched_on: null })], 2026),
    ).toEqual({ movies: 1, shows: 0, books: 1, want: 1 });
    expect(stars(3.5)).toBe("★★★½");
    expect(stars(null)).toBe("");
  });
});

describe("trips", () => {
  const trip: Trip = {
    id: "t1",
    destination: "Door County",
    start_on: "2027-06-10",
    end_on: "2027-06-13",
    budget: 800,
    money_category: "Travel",
    people: ["Sam"],
    notes: "Cabin by the lake",
    memory_id: null,
    created_at: "2027-01-01T00:00:00Z",
  };
  it("knows where a trip is", () => {
    expect(tripPhase(trip, "2027-06-01")).toBe("planning");
    expect(tripPhase(trip, "2027-06-11")).toBe("now");
    expect(tripPhase(trip, "2027-06-14")).toBe("past");
    expect(tripWhen(trip, "2027-06-01")).toBe("In 9 days · 3 nights");
    expect(tripWhen(trip, "2027-06-09")).toBe("Tomorrow · 3 nights");
    expect(tripWhen(trip, "2027-06-11")).toBe("Day 2 of 4");
    expect(tripWhen({ start_on: null, end_on: null }, "2027-06-01")).toBe("No dates yet");
  });
  it("formats ranges", () => {
    expect(dateRange("2027-06-10", "2027-06-13")).toBe("Jun 10–13, 2027");
    expect(dateRange("2027-06-28", "2027-07-02")).toBe("Jun 28 – Jul 2, 2027");
    expect(dateRange("2027-12-30", "2028-01-02")).toBe("Dec 30, 2027 – Jan 2, 2028");
  });
  it("adds up spending from Money", () => {
    const s = tripSpend(trip, [
      { posted_on: "2027-04-01", category: "Travel", amount: -300 }, // cabin, booked ahead
      { posted_on: "2027-04-02", category: "Groceries", amount: -80 }, // not the trip
      { posted_on: "2026-12-01", category: "Travel", amount: -500 }, // too early
      { posted_on: "2027-06-11", category: "Dining", amount: -64.5 },
      { posted_on: "2027-06-12", category: "Refund", amount: 20 }, // money in doesn't count
    ]);
    expect(s).toEqual({ before: 300, during: 64.5, total: 364.5 });
  });
  it("becomes a memory", () => {
    expect(tripMemory(trip)).toMatchObject({
      kind: "trip",
      title: "Trip to Door County",
      happened_on: "2027-06-10",
      place: "Door County",
      people: ["Sam"],
      notes: "Jun 10–13, 2027 · 3 nights · Cabin by the lake",
    });
    expect(PACK_STARTER.length).toBeGreaterThan(15);
    expect(PACK_STARTER.some((x) => x.category === "Hank")).toBe(true);
  });
});

describe("journal", () => {
  const e = (day: string, line: string | null, entry: string | null = null): JournalEntry => ({ id: day, day, line, entry });
  it("counts a streak and days journaled", () => {
    const list = [e("2026-12-14", "Good day"), e("2026-12-13", null, "Long one"), e("2026-12-12", "  "), e("2026-12-11", "x")];
    expect(journalStreak(list, "2026-12-14")).toBe(2);
    expect(journalStreak(list, "2026-12-15")).toBe(2);
    expect(daysJournaled(list, "2026-12-07", "2026-12-13")).toBe(2);
  });
  it("gives the review only the count", () => {
    const m = computeMetrics({
      weekStart: "2026-12-07",
      today: "2026-12-14",
      tasks: [],
      dayPlans: [],
      goals: [],
      checkins: [],
      journalDays: 5,
    });
    expect(m.journal_days).toBe(5);
    expect(metricsForPrompt(m)).toContain("Days journaled: 5 of 7");
    expect(
      computeMetrics({ weekStart: "2026-12-07", today: "2026-12-14", tasks: [], dayPlans: [], goals: [], checkins: [] }).journal_days,
    ).toBeNull();
  });
});
