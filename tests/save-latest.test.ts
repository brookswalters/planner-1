import { describe, expect, it } from "vitest";
import { saveLatest } from "@/components/saveLatest";

describe("saveLatest", () => {
  it("never lets an older value land after a newer one", async () => {
    const saved: number[] = [];
    const write = (v: number) => new Promise<string | null>((r) => setTimeout(() => (saved.push(v), r(null)), v === 1 ? 30 : 5));
    await Promise.all([saveLatest("k", 1, write), saveLatest("k", 2, write), saveLatest("k", 3, write)]);
    await new Promise((r) => setTimeout(r, 50));
    expect(saved.at(-1)).toBe(3);
    expect(saved).toEqual([1, 3]); // the middle tap is skipped, the last one wins
  });
  it("keeps keys apart and passes errors back", async () => {
    expect(await saveLatest("a", true, async () => "nope")).toBe("nope");
    expect(await saveLatest("b", true, async () => null)).toBeNull();
  });
});
