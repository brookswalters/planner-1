import { describe, expect, it } from "vitest";
import { buildQueue, cardTitle, isCardRef, nextStep, shipTask, summarize, type CvCard, type CvSale } from "@/lib/cards";

const ID = (k: number) => `00000000-0000-4000-8000-${String(k).padStart(12, "0")}`;
const card = (k: number, p: Partial<CvCard> = {}): CvCard => ({
  id: ID(k),
  player: "Player " + k,
  year: 2023,
  brand: "Panini",
  set_name: "Prizm",
  card_number: String(k),
  parallel: null,
  serial_number: null,
  graded: false,
  grader: null,
  grade: null,
  ...p,
});
const sale = (k: number, p: Partial<CvSale> = {}): CvSale => ({
  id: ID(100 + k),
  card_id: ID(k),
  lot_id: null,
  photographed_at: null,
  priced_at: null,
  list_price: null,
  listed_at: null,
  sold_at: null,
  shipped_at: null,
  net: null,
  ...p,
});
const T = "2026-12-14";

describe("Card Vault bridge", () => {
  it("follows Card Vault's next step", () => {
    expect(nextStep(sale(1))).toBe("photo");
    expect(nextStep(sale(1, { photographed_at: "x" }))).toBe("price");
    expect(nextStep(sale(1, { photographed_at: "x", priced_at: "x" }))).toBe("list");
    expect(nextStep(sale(1, { listed_at: "x" }))).toBe("listed");
    expect(nextStep(sale(1, { listed_at: "x", sold_at: "x" }))).toBe("ship");
    expect(nextStep(sale(1, { sold_at: "x", shipped_at: "x" }))).toBe("done");
  });

  it("titles cards the short way", () => {
    expect(cardTitle(card(136, { player: "Victor Wembanyama", parallel: "Silver", graded: true, grader: "PSA", grade: "10" }))).toBe(
      "2023 Panini Prizm Victor Wembanyama #136 Silver PSA 10",
    );
    expect(cardTitle(card(5, { brand: "Topps", set_name: "Topps Chrome", parallel: "Base", serial_number: "12/99" }))).toBe(
      "2023 Topps Chrome Player 5 #5 /99",
    );
    expect(cardTitle(undefined)).toBe("card");
  });

  it("counts a lot once, with its members' prices added up", () => {
    const lot = ID(900);
    const items = buildQueue(
      [
        sale(1, { listed_at: "2026-12-01T15:00:00Z", list_price: "24.99" }),
        sale(2, { lot_id: lot, listed_at: "2026-12-01T15:00:00Z", sold_at: "2026-12-12T03:00:00Z", list_price: "10", net: "7.10" }),
        sale(3, { lot_id: lot, listed_at: "2026-12-01T15:00:00Z", sold_at: "2026-12-12T03:00:00Z", list_price: "5", net: "3.55" }),
      ],
      [card(1), card(2), card(3)],
      [{ id: lot, name: "Bucks base lot" }],
    );
    expect(items).toHaveLength(2);
    const l = items.find((i) => i.ref === `lot:${lot}`)!;
    expect(l).toMatchObject({ title: "Bucks base lot", step: "ship", count: 2, list_price: 15, net: 10.65, sold_on: "2026-12-11", path: `/selling/lot/${lot}` });
  });

  it("sums up the board and puts the oldest sale first", () => {
    const items = buildQueue(
      [
        sale(1),
        sale(2, { photographed_at: "x", priced_at: "x" }),
        sale(3, { listed_at: "x", list_price: "20" }),
        sale(4, { listed_at: "x", list_price: 5.5 }),
        sale(5, { listed_at: "x", sold_at: "2026-12-13T18:00:00Z", net: "17.20" }),
        sale(6, { listed_at: "x", sold_at: "2026-12-10T18:00:00Z", net: "8" }),
        sale(7, { listed_at: "x", sold_at: "2026-12-02T18:00:00Z", shipped_at: "2026-12-03T18:00:00Z", net: "40" }),
        sale(8, { listed_at: "x", sold_at: "2026-11-29T18:00:00Z", shipped_at: "2026-11-30T18:00:00Z", net: "99" }),
      ],
      [1, 2, 3, 4, 5, 6, 7, 8].map((k) => card(k)),
      [],
    );
    const s = summarize(items, T);
    expect(s.toList).toBe(2);
    expect(s.listed).toBe(2);
    expect(s.asking).toBe(25.5);
    expect(s.toShip.map((i) => i.ref)).toEqual([`sale:${ID(106)}`, `sale:${ID(105)}`]);
    expect(s.soldMonth).toBe(3);
    expect(s.netMonth).toBe(65.2);
  });

  it("makes ship tasks, urgent once a sale has waited a day", () => {
    const [item] = buildQueue([sale(1, { listed_at: "x", sold_at: "2026-12-12T18:00:00Z" })], [card(1, { player: "Giannis" })], []);
    expect(shipTask(item, T)).toEqual({
      title: "Ship 2023 Panini Prizm Giannis #1",
      area: "cards",
      priority: 1,
      duration_min: 15,
      source: "card-vault",
      card_ref: `sale:${ID(101)}`,
    });
    expect(shipTask({ ...item, sold_on: T }, T).priority).toBe(2);
    expect(isCardRef(`lot:${ID(1)}`)).toBe(true);
    expect(isCardRef("sale:1; drop table")).toBe(false);
  });
});
