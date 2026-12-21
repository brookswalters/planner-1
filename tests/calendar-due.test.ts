import { describe, expect, it } from "vitest";
import { buildDays, KINDS } from "@/lib/calendar";
import { dueRows } from "@/lib/calendar-due";
import type { Provider, Visit } from "@/lib/health";

const today = "2027-01-10";
const prov = (o: Partial<Provider>): Provider => ({ id: "p", name: "Dentist", kind: "dentist", phone: null, address: null, portal_url: null, notes: null, checkup_every_months: 6, sort: 0, ...o });
const visit = (provider_id: string, visit_on: string): Visit => ({ id: provider_id + visit_on, provider_id, visit_on, visit_time: null, reason: "Checkup", notes: null, task_id: null });

describe("dueRows", () => {
  const src = {
    docs: [
      { id: "d1", kind: "id" as const, title: "Passport", expires_on: "2027-01-20" },
      { id: "d2", kind: "insurance" as const, title: "Renters", expires_on: "2027-03-01" },
    ],
    cars: [
      { id: "c", name: "Truck", active: true, registration_due: "2027-01-15", inspection_due: null, insurance_renews: "2027-01-31" },
      { id: "old", name: "Old car", active: false, registration_due: "2027-01-16", inspection_due: null, insurance_renews: null },
    ],
    providers: [prov({ id: "dent" }), prov({ id: "eye", name: "Eyes", kind: "eye", checkup_every_months: 12 })],
    visits: [visit("dent", "2026-07-25"), visit("eye", "2026-01-12"), visit("eye", "2027-01-30")],
    checkups: [{ id: "flu", name: "Flu shot", every_months: 12, last_on: "2026-01-18", notes: null }, { id: "new", name: "Skin check", every_months: 12, last_on: null, notes: null }],
    petShots: [{ id: "r", pet_id: "pup", name: "Rabies", every_months: 12, last_on: "2026-01-05", due_on: "2027-01-28", notes: null }],
    pets: [{ id: "pup", name: "Pup", species: "dog" as const }],
  };
  const rows = dueRows(src, "2027-01-01", "2027-01-31", today);
  it("puts each thing on its next due date within the range", () => {
    expect(rows.map((r) => `${r.day} ${r.title}`).sort()).toEqual([
      "2027-01-15 🚗 Truck: registration",
      "2027-01-18 💉 Flu shot due",
      "2027-01-20 🪪 Passport: expires",
      "2027-01-25 🦷 Dentist checkup due",
      "2027-01-28 🐕 Pup: Rabies due",
      "2027-01-31 🚗 Truck: insurance renews",
    ]);
  });
  it("leaves out booked check-ups, ones with no date yet, inactive cars and things outside the range", () => {
    expect(rows.some((r) => /Eyes|Skin|Old car|Renters/.test(r.title))).toBe(false);
  });
  it("links each to its page", () => {
    expect(rows.find((r) => r.id === "pet:r")?.href).toBe("/pets?pet=pup");
    expect(rows.find((r) => r.id.startsWith("chk:"))?.href).toBe("/health");
  });
  it("shows on the calendar as all-day items under their own filter", () => {
    const empty = { tasks: [], events: [], trips: [], dates: [], money: [] };
    const on = buildDays({ ...empty, renew: rows }, "2027-01-01", "2027-01-31", new Set(KINDS.map((k) => k.id)));
    expect(on.get("2027-01-20")?.[0]).toMatchObject({ kind: "renew", min: null, href: "/documents" });
    const off = buildDays({ ...empty, renew: rows }, "2027-01-01", "2027-01-31", new Set(KINDS.map((k) => k.id).filter((k) => k !== "renew")));
    expect(off.size).toBe(0);
  });
});
