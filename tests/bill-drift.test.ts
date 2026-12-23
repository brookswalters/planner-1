import { describe, expect, it } from "vitest";
import { billDrift, type Entry, type Recurring } from "@/lib/money";

const bill = (o: Partial<Recurring> = {}): Recurring => ({
  id: "b1",
  name: "Clinic plan",
  amount: -50,
  kind: "bill",
  freq: "monthly",
  day: 10,
  anchor: null,
  end_on: null,
  category: null,
  autopay: false,
  share: null,
  split_with: null,
  in_forecast: true,
  account_id: null,
  active: true,
  amount_low: null,
  amount_high: null,
  ...o,
});
let k = 0;
const entry = (o: Partial<Entry> = {}): Entry => ({
  id: `e${k++}`,
  recurring_id: "b1",
  account_id: null,
  on_date: "2027-02-10",
  name: "Clinic plan",
  amount: -50,
  kind: "bill",
  note: null,
  done: false,
  cleared_on: null,
  settled: false,
  amount_low: null,
  amount_high: null,
  estimated: false,
  ...o,
});
const today = "2027-01-15";

describe("billDrift", () => {
  it("nothing when payments match", () => {
    expect(billDrift([bill()], [entry()], today)).toEqual([]);
  });
  it("renamed bill: the forecast takes the new name", () => {
    const [d] = billDrift([bill({ name: "Clinic" })], [entry({ name: "Clinic A" })], today);
    expect(d.patch).toEqual({ name: "Clinic" });
    expect(d.changes[0]).toBe("name: Clinic A → Clinic");
  });
  it("new amount and day", () => {
    const [d] = billDrift([bill({ amount: -75, day: 3 })], [entry()], today);
    expect(d.patch).toMatchObject({ amount: -75, on_date: "2027-02-03", estimated: false });
  });
  it("after an edit, a month changed by hand keeps its amount", () => {
    const prev = bill();
    const now = bill({ amount: -75 });
    const d = billDrift([now], [entry(), entry({ id: "hand", amount: -62 })], today, prev);
    expect(d.map((x) => x.entry.id)).not.toContain("hand");
    expect(d).toHaveLength(1);
  });
  it("stopped, out of the forecast or ended: take it off", () => {
    expect(billDrift([bill({ active: false })], [entry()], today)[0].remove).toMatch(/stopped/);
    expect(billDrift([], [entry()], today)[0].remove).toMatch(/stopped/);
    expect(billDrift([bill({ in_forecast: false })], [entry()], today)[0].remove).toMatch(/forecast/);
    expect(billDrift([bill({ end_on: "2027-01-31" })], [entry()], today)[0].remove).toMatch(/ends/);
  });
  it("paid, settled and past payments are left alone", () => {
    const b = bill({ name: "New" });
    expect(billDrift([b], [entry({ done: true }), entry({ settled: true }), entry({ on_date: "2027-01-10" })], today)).toEqual([]);
  });
  it("range bills: estimates follow the range, entered amounts stay", () => {
    const b = bill({ amount: 0, amount_low: 80, amount_high: 140 });
    const [d] = billDrift([b], [entry({ amount: -120, amount_low: 60, amount_high: 120, estimated: true }), entry({ amount: -97 })], today);
    expect(d.patch).toMatchObject({ amount_low: 80, amount_high: 140, amount: -140 });
    expect(billDrift([b], [entry({ amount: -97 })], today)).toEqual([]);
  });
  it("a move onto a day that's already there takes the extra off", () => {
    const d = billDrift([bill({ day: 3 })], [entry(), entry({ on_date: "2027-02-03" })], today);
    expect(d).toHaveLength(1);
    expect(d[0].remove).toMatch(/already/);
  });
});
