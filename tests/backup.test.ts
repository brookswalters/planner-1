import { describe, expect, it } from "vitest";
import { BACKUP_TABLES, backupDue, parseBackup, RESTORE_DEPS, restoreOrder, rowsToRestore, selfOrder, toCsv } from "@/lib/backup";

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

describe("restore", () => {
  it("adds every table after the ones it points at, and skips shared ones", () => {
    const order = restoreOrder();
    for (const [t, deps] of Object.entries(RESTORE_DEPS)) for (const d of deps!) expect(order.indexOf(d)).toBeLessThan(order.indexOf(t as never));
    expect(order).not.toContain("us_items");
    expect(new Set(order).size).toBe(order.length);
    expect(order).not.toContain("golf_cards");
    expect(order.length).toBe(BACKUP_TABLES.length - 3);
  });
  it("puts parents before steps and waits", () => {
    const rows = [
      { id: "c", parent_id: "b", wait_ids: [] },
      { id: "b", parent_id: null, wait_ids: ["a"] },
      { id: "a", parent_id: null, wait_ids: [] },
      { id: "x", parent_id: "x" },
    ];
    expect(selfOrder(rows, ["parent_id", "wait_ids"]).map((r) => r.id)).toEqual(["a", "b", "c", "x"]);
  });
  it("reads only Life Hub backups", () => {
    expect(() => parseBackup("nope")).toThrow(/isn't a Life Hub backup/);
    expect(() => parseBackup('{"app":"Other","tables":{}}')).toThrow(/isn't a Life Hub backup/);
    const b = parseBackup('{"app":"Life Hub","user_id":"u1","exported_at":"2026-12-01T00:00:00Z","tables":{"tasks":[{"id":"t"}, 5],"secret":[{"a":1}]}}');
    expect(b.tables).toEqual({ tasks: [{ id: "t" }] });
  });
  it("moves your rows to this account and leaves other people's out", () => {
    const b = parseBackup(
      JSON.stringify({ app: "Life Hub", user_id: "old", tables: { journal: [{ id: 1, user_id: "old", month_day: "12-01" }, { id: 2, user_id: "someone" }] } }),
    );
    expect(rowsToRestore(b, "journal", "new")).toEqual([{ id: 1, user_id: "new" }]);
  });
});
