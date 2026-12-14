import { describe, expect, it } from "vitest";
import { routeCapture } from "@/lib/capture";

const S = [
  { id: "1", title: "To do this week" },
  { id: "2", title: "To do Soon" },
  { id: "3", title: "To buy" },
  { id: "4", title: "Food to use this week" },
  { id: "5", title: "Food ideas coming up" },
  { id: "6", title: "Groceries" },
];

describe("routeCapture", () => {
  it("routes to a named list and splits shopping items", () => {
    expect(routeCapture("Add eggs, milk and bread to groceries", S)).toEqual({ section: S[5], items: ["Eggs", "Milk", "Bread"] });
    expect(routeCapture("whip cream to my grocery list", S)).toEqual({ section: S[5], items: ["Whip cream"] });
  });
  it("understands other section names", () => {
    expect(routeCapture("add faucet ring to the to buy list", S).section).toEqual(S[2]);
    expect(routeCapture("call the vet about Poppy to do soon", S).section).toEqual(S[1]);
    expect(routeCapture("add tacos to food ideas", S).section).toEqual(S[4]);
  });
  it("defaults to the first section and keeps 'and' inside to-dos", () => {
    expect(routeCapture("Pick up mom and dad at 5", S)).toEqual({ section: S[0], items: ["Pick up mom and dad at 5"] });
  });
  it("doesn't mistake a phrase for a list name", () => {
    expect(routeCapture("Send the package to Kim", S)).toEqual({ section: S[0], items: ["Send the package to Kim"] });
  });
  it("no sections", () => {
    expect(routeCapture("milk", [])).toEqual({ section: null, items: ["Milk"] });
  });
});
