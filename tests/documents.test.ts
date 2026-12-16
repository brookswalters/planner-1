import { describe, expect, it } from "vitest";
import { docState } from "@/lib/documents";

describe("documents", () => {
  it("says when something runs out", () => {
    expect(docState({ kind: "warranty", expires_on: null }, "2026-12-16").state).toBe("none");
    expect(docState({ kind: "warranty", expires_on: "2026-12-10" }, "2026-12-16")).toEqual({ state: "expired", label: "Warranty ended" });
    expect(docState({ kind: "receipt", expires_on: "2026-12-20" }, "2026-12-16")).toEqual({ state: "soon", label: "Return window closes in 4 days" });
    expect(docState({ kind: "warranty", expires_on: "2027-03-01" }, "2026-12-16").state).toBe("ok");
    // IDs warn 120 days out.
    expect(docState({ kind: "id", expires_on: "2027-03-01" }, "2026-12-16").state).toBe("soon");
  });
});
