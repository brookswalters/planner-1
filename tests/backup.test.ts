import { describe, expect, it } from "vitest";
import { BACKUP_TABLES, backupDue, toCsv } from "@/lib/backup";

describe("backup", () => {
  it("writes CSV with quoting and defused formulas", () => {
    expect(toCsv([{ a: 1, b: "x, y" }, { a: 2, c: { k: 1 } }])).toBe('a,b,c\n1,"x, y",\n2,,"{""k"":1}"\n');
    expect(toCsv([{ t: "=SUM(A1)" }])).toBe(`t\n"'=SUM(A1)"\n`);
    expect(toCsv([])).toBe("");
  });
  it("leaves secrets out", () => {
    for (const t of ["api_tokens", "push_subscriptions", "calendar_feeds", "notion_settings"]) expect(BACKUP_TABLES as readonly string[]).not.toContain(t);
  });
  it("nudges a month after the last backup, not before, and respects later", () => {
    const day = 864e5;
    expect(backupDue(null, null, 10 * day, 0)).toBe(false);
    expect(backupDue(null, null, 31 * day, 0)).toBe(true);
    expect(backupDue(40 * day, null, 60 * day, 0)).toBe(false);
    expect(backupDue(0, 40 * day, 35 * day, 0)).toBe(false);
  });
});
