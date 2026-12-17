import { describe, expect, it } from "vitest";
import { groceryItems, takeGroceries } from "@/lib/grocery-dump";

describe("takeGroceries", () => {
  it("takes the list under a Grocery list heading", () => {
    expect(takeGroceries("Grocery list:\nNeed ketchup, Dry erase marker")).toEqual({ groceries: ["ketchup", "Dry erase marker"], rest: "" });
  });
  it("leaves the other lines for tasks", () => {
    const r = takeGroceries("Call the vet\nGroceries:\n- eggs\n- 2 lb chicken thighs\n\nEmail Sam by Friday");
    expect(r.groceries).toEqual(["eggs", "2 lb chicken thighs"]);
    expect(r.rest).toBe("Call the vet\n\nEmail Sam by Friday");
  });
  it("ends the list at the next heading", () => {
    const r = takeGroceries("Shopping list\n- bread\nWork:\n- send the report");
    expect(r.groceries).toEqual(["bread"]);
    expect(r.rest).toBe("Work:\n- send the report");
  });
  it("reads an inline list and 'add X to groceries'", () => {
    expect(takeGroceries("Groceries: eggs, milk and bread").groceries).toEqual(["eggs", "milk", "bread"]);
    expect(takeGroceries("add coffee and filters to the grocery list\nwalk the dog")).toEqual({ groceries: ["coffee", "filters"], rest: "walk the dog" });
    expect(takeGroceries("put bread on the shopping list").groceries).toEqual(["bread"]);
  });
  it("leaves 'Get groceries' and plain text alone", () => {
    expect(takeGroceries("Get groceries\nCall mom")).toEqual({ groceries: [], rest: "Get groceries\nCall mom" });
    expect(takeGroceries("Groceries\nCall mom")).toEqual({ groceries: [], rest: "Groceries\nCall mom" });
    expect(takeGroceries("Groceries\n- milk").groceries).toEqual(["milk"]);
  });
  it("drops repeats", () => {
    expect(takeGroceries("Groceries: milk, Milk, eggs").groceries).toEqual(["milk", "eggs"]);
  });
});

describe("groceryItems", () => {
  it("keeps names with 'and' in them", () => {
    expect(groceryItems("need mac and cheese, salt & pepper and eggs")).toEqual(["mac and cheese", "salt and pepper", "eggs"]);
  });
  it("drops 'need', 'some', bullets and the period", () => {
    expect(groceryItems("- We need some apples and a lemon.")).toEqual(["apples", "lemon"]);
  });
});
