import { describe, expect, it } from "vitest";
import { addMonths, checkupState, everyLabel, infoText, lowSupply, measures, nextDose, safeUrl, spanLabel, splitVisits, telHref, type HealthInfo, type LogEntry, type Med, type Provider, type Visit } from "@/lib/health";

const prov = (o: Partial<Provider> = {}): Provider => ({ id: "p1", name: "Smile Dental", kind: "dentist", phone: null, address: null, portal_url: null, notes: null, checkup_every_months: 6, sort: 0, ...o });
const visit = (visit_on: string, o: Partial<Visit> = {}): Visit => ({ id: visit_on, provider_id: "p1", visit_on, visit_time: null, reason: "Cleaning", notes: null, task_id: null, ...o });
const med = (o: Partial<Med> = {}): Med => ({ id: "m1", name: "Vitamin D", dose: null, kind: "vitamin", every_days: 1, remind: true, last_taken: null, doses_left: null, refill_doses: null, refill_at: 5, notes: null, active: true, ...o });

describe("checkups", () => {
  it("adds months and clamps to the month's end", () => {
    expect(addMonths("2026-06-15", 6)).toBe("2026-12-15");
    expect(addMonths("2026-08-31", 6)).toBe("2027-02-28");
    expect(addMonths("2026-12-01", 12)).toBe("2027-12-01");
  });
  it("is due six months after the last cleaning", () => {
    expect(checkupState(prov(), [visit("2026-06-15")], "2026-12-14")).toEqual({ state: "ok", due: "2026-12-15" });
    expect(checkupState(prov(), [visit("2026-06-15")], "2026-12-15")).toEqual({ state: "due", due: "2026-12-15" });
  });
  it("is booked once a future visit exists, and needs a first visit to start", () => {
    expect(checkupState(prov(), [visit("2026-01-02"), visit("2027-01-10")], "2026-12-15")).toEqual({ state: "booked", on: "2027-01-10" });
    expect(checkupState(prov(), [], "2026-12-15")).toEqual({ state: "never" });
    expect(checkupState(prov({ checkup_every_months: null }), [visit("2020-01-01")], "2026-12-15")).toEqual({ state: "none" });
  });
  it("only counts that provider's visits", () => {
    expect(checkupState(prov(), [visit("2026-12-01", { provider_id: "other" })], "2026-12-15")).toEqual({ state: "never" });
  });
  it("splits visits around today", () => {
    const { upcoming, past } = splitVisits([visit("2026-12-20"), visit("2026-12-15", { visit_time: "09:00" }), visit("2026-11-01"), visit("2026-12-01")], "2026-12-15");
    expect(upcoming.map((v) => v.visit_on)).toEqual(["2026-12-15", "2026-12-20"]);
    expect(past.map((v) => v.visit_on)).toEqual(["2026-12-01", "2026-11-01"]);
  });
});

describe("meds", () => {
  it("next dose follows the schedule; never taken means today", () => {
    expect(nextDose(med(), "2026-12-15")).toBe("2026-12-15");
    expect(nextDose(med({ last_taken: "2026-12-10", every_days: 7 }), "2026-12-15")).toBe("2026-12-17");
  });
  it("flags low supply at the refill point", () => {
    expect(lowSupply(med({ doses_left: 5 }))).toBe(true);
    expect(lowSupply(med({ doses_left: 6 }))).toBe(false);
    expect(lowSupply(med())).toBe(false);
  });
  it("names schedules", () => {
    expect([1, 7, 14, 30, 90, 3].map(everyLabel)).toEqual(["Daily", "Weekly", "Every 2 weeks", "Monthly", "Every 3 months", "Every 3 days"]);
  });
});

describe("log and card", () => {
  it("says how long something has gone on", () => {
    expect(spanLabel("2026-12-15", "2026-12-15")).toBe("today");
    expect(spanLabel("2026-12-12", "2026-12-15")).toBe("3 days");
    expect(spanLabel("2026-11-24", "2026-12-15")).toBe("3 weeks");
    expect(spanLabel("2026-06-15", "2026-12-15")).toBe("6 months");
  });
  it("lists the numbers", () => {
    const e = { weight_lbs: 165.2, bp_sys: 118, bp_dia: 76, heart_rate: 72, temp_f: null } as LogEntry;
    expect(measures(e)).toBe("165.2 lb · 118/76 · 72 bpm");
  });
  it("copies the card as text, skipping empty fields, with active meds", () => {
    const info: HealthInfo = { allergies: "Penicillin", conditions: " ", surgeries: null, blood_type: "O+", insurance: null, emergency: null, notes: null };
    expect(infoText(info, [med({ name: "Lexapro", dose: "10 mg", kind: "med" }), med({ name: "Old", active: false })], "Sam")).toBe(
      "Medical info: Sam\nAllergies: Penicillin\nBlood type: O+\nMedications: Lexapro 10 mg",
    );
  });
  it("only makes safe links", () => {
    expect(telHref("(414) 555-0100")).toBe("tel:4145550100");
    expect(telHref("call me")).toBeNull();
    expect(safeUrl("mychart.example.com")).toBe("https://mychart.example.com/");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
  });
});
