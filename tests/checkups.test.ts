import { describe, expect, it } from "vitest";
import { checkLine, checkupList, presetsToOffer, todayCheckups, type Checkup } from "@/lib/checkups";
import type { Provider, Visit } from "@/lib/health";

const today = "2027-01-10";
const prov = (o: Partial<Provider>): Provider => ({ id: "p", name: "Doc", kind: "doctor", phone: null, address: null, portal_url: null, notes: null, checkup_every_months: 12, sort: 0, ...o });
const visit = (provider_id: string, visit_on: string): Visit => ({ id: `${provider_id}${visit_on}`, provider_id, visit_on, visit_time: null, reason: "Checkup", notes: null, task_id: null });
const ck = (o: Partial<Checkup>): Checkup => ({ id: "c", name: "Flu shot", every_months: 12, last_on: null, notes: null, ...o });

describe("checkupList", () => {
  const list = checkupList(
    [
      prov({ id: "dent", name: "Dentist", kind: "dentist", checkup_every_months: 6 }),
      prov({ id: "doc", name: "Doctor" }),
      prov({ id: "eye", name: "Eyes", kind: "eye" }),
      prov({ id: "none", name: "Therapist", kind: "therapist", checkup_every_months: null }),
      prov({ id: "new", name: "New doc" }),
    ],
    [visit("dent", "2026-06-01"), visit("doc", "2026-02-01"), visit("eye", "2026-03-01"), visit("eye", "2027-02-01")],
    [ck({ id: "flu", last_on: "2025-10-01" }), ck({ id: "blood", name: "Blood work", last_on: "2026-08-01" }), ck({ id: "skin", name: "Skin check" })],
    today,
  );
  it("orders due, soon, never, booked, then later", () => {
    expect(list.map((i) => `${i.key}:${i.state}`)).toEqual(["c:flu:due", "p:dent:due", "p:doc:soon", "p:new:never", "c:skin:never", "p:eye:booked", "c:blood:ok"]);
  });
  it("skips doctors with no checkup schedule", () => {
    expect(list.some((i) => i.key === "p:none")).toBe(false);
  });
  it("carries the last visit and next date", () => {
    const doc = list.find((i) => i.key === "p:doc")!;
    expect(doc.last).toBe("2026-02-01");
    expect(doc.day).toBe("2027-02-01");
    expect(doc.days).toBe(22);
  });
  it("words each state", () => {
    const pretty = (d: string) => d;
    expect(list.map((i) => checkLine(i, pretty))).toEqual([
      "Due since 2026-10-01",
      "Due since 2026-12-01",
      "Due in 22 days",
      "When did you last go?",
      "When did you last go?",
      "Booked 2027-02-01",
      "Next around 2027-08-01",
    ]);
  });
  it("Today leaves doctors with an open Book a checkup task to that task", () => {
    expect(todayCheckups(list, new Set(["dent"])).map((i) => i.key)).toEqual(["c:flu", "p:doc"]);
  });
});

describe("presetsToOffer", () => {
  it("skips added ones and ones a scheduled doctor covers", () => {
    const names = presetsToOffer([prov({ kind: "dentist", checkup_every_months: 6 }), prov({ kind: "eye", checkup_every_months: null })], [ck({ name: "flu shot" })]).map((p) => p.name);
    expect(names).toEqual(["Tetanus booster", "Blood work", "Skin check", "Physical", "Eye exam"]);
  });
});
