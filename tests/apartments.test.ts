import { describe, expect, it } from "vitest";
import { checkNeeds, compareRows, leaseTotal, monthly, moveIn, sortListings, takesFor, type AptListing, type AptTake } from "@/lib/apartments";

const L = (o: Partial<AptListing>): AptListing =>
  ({
    id: "x", scope: "s", added_by: "u", name: "Place", url: null, rent: 1500, fees_month: null, deposit: null, beds: 2, baths: 1, sqft: 900,
    available_on: null, lease_months: null, pets: null, pet_rent: null, pet_fee: null, laundry: null, parking: null, commute_min: null,
    status: "saved", tour_at: null, notes: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", ...o,
  }) as AptListing;
const T = (o: Partial<AptTake>): AptTake => ({ id: Math.random().toString(), listing_id: "x", user_id: "me", kind: "pro", text: "t", rating: null, created_at: "", ...o }) as AptTake;

describe("costs", () => {
  const l = L({ rent: 1500, fees_month: 75, pet_rent: 35, deposit: 500, pet_fee: 300, lease_months: 12 });
  it("monthly is rent, fees and pet rent", () => expect(monthly(l)).toBe(1610));
  it("move-in adds the deposit and pet fee", () => expect(moveIn(l)).toBe(2410));
  it("lease total", () => expect(leaseTotal(l)).toBe(1610 * 12 + 800));
  it("nothing without rent", () => expect(monthly(L({ rent: null }))).toBeNull());
});

describe("checkNeeds", () => {
  const s = { max_rent: 1600, min_beds: 2, move_by: "2027-06-01", need_pets: true, need_laundry: true, need_parking: false, max_commute: 30 };
  it("lists misses", () => {
    const r = checkNeeds(L({ rent: 1700, beds: 1, available_on: "2027-07-01", pets: "cats", laundry: "none", commute_min: 45 }), s);
    expect(r.misses).toEqual(["$100 over budget", "1 bed, want 2+", "Not ready by your move date", "Cats only", "No laundry", "45 min commute"]);
  });
  it("unknowns are questions, not misses", () => {
    const r = checkNeeds(L({}), s);
    expect(r.misses).toEqual([]);
    expect(r.ask).toEqual(["move-in date", "pets", "laundry", "commute"]);
  });
  it("no settings, no misses", () => expect(checkNeeds(L({ rent: 9999 }), null).misses).toEqual([]));
});

describe("takes", () => {
  const takes = [T({ kind: "rating", rating: 4, text: null }), T({ user_id: "them", kind: "rating", rating: 5, text: null }), T({ kind: "con", text: "small" }), T({ user_id: "them", text: "light" })];
  it("splits mine and theirs and averages", () => {
    const t = takesFor(takes, "x", "me");
    expect([t.myRating, t.theirRating, t.avg, t.pros.length, t.cons.length]).toEqual([4, 5, 4.5, 1, 1]);
  });
});

describe("sort and compare", () => {
  const a = L({ id: "a", rent: 1400, sqft: 800, created_at: "2026-12-01" });
  const b = L({ id: "b", rent: 1600, sqft: 1000, created_at: "2026-12-02" });
  const c = L({ id: "c", rent: 1000, status: "passed", created_at: "2026-12-03" });
  const takes = [T({ listing_id: "b", kind: "rating", rating: 5, text: null }), T({ listing_id: "a", kind: "rating", rating: 3, text: null })];
  it("passed places go last", () => {
    expect(sortListings([a, b, c], takes, "me", "cost").map((l) => l.id)).toEqual(["a", "b", "c"]);
    expect(sortListings([a, b, c], takes, "me", "rating").map((l) => l.id)).toEqual(["b", "a", "c"]);
    expect(sortListings([a, b, c], takes, "me", "newest").map((l) => l.id)).toEqual(["b", "a", "c"]);
  });
  it("marks the best on each line", () => {
    const rows = compareRows([a, b], takes, "me");
    const by = Object.fromEntries(rows.map((r) => [r.label, r]));
    expect(by["Each month"].best).toBe(0);
    expect(by["Square feet"].best).toBe(1);
    expect(by["Rating"].best).toBe(1);
    expect(by["Bedrooms"].best).toBeNull();
    expect(by["Per sq ft"].cells).toEqual(["$1.75", "$1.60"]);
  });
});
