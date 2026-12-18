import { describe, expect, it } from "vitest";
import { actionItemsOf } from "@/lib/notion-actions";

const rt = (t: string) => [{ plain_text: t }];
const h = (id: string, t: string) => ({ id, type: "heading_2", heading_2: { rich_text: rt(t) } });
const todo = (id: string, t: string, checked = false) => ({ id, type: "to_do", to_do: { rich_text: rt(t), checked } });

describe("actionItemsOf", () => {
  it("reads the checkboxes under Action items only", () => {
    const blocks = [
      h("a", "Notes"),
      todo("x", "not an action item"),
      h("b", "Action items"),
      todo("1", "Send the deck to Sam"),
      { id: "p", type: "paragraph", paragraph: { rich_text: rt("a note") } },
      todo("2", "Book the room", true),
      todo("3", "   "),
      h("c", "Parking lot"),
      todo("4", "later"),
    ];
    expect(actionItemsOf(blocks)).toEqual([
      { id: "1", text: "Send the deck to Sam", checked: false },
      { id: "2", text: "Book the room", checked: true },
    ]);
  });
  it("also reads Follow-ups, Next steps and To-dos", () => {
    expect(actionItemsOf([h("a", "Next steps"), todo("1", "A"), h("b", "Follow-ups"), todo("2", "B"), h("c", "To-do"), todo("3", "C")]).map((i) => i.text)).toEqual(["A", "B", "C"]);
  });
});

describe("recapBlocks", () => {
  it("turns the recap text into headings, bullets and bold project lines", async () => {
    const { recapBlocks } = await import("@/lib/notion-hub");
    const b = recapBlocks("Week of Dec 14\n2 tasks done\n\nDone\nLaunch:\n  - Map fields\n- Fix report\n\nStill open\n- Send notes (from Weekly sync)");
    expect(b.map((x) => x.type)).toEqual(["paragraph", "heading_2", "paragraph", "bulleted_list_item", "bulleted_list_item", "heading_2", "bulleted_list_item"]);
    expect(JSON.stringify(b[2])).toContain('"bold":true');
    expect(JSON.stringify(b[3])).toContain("Map fields");
  });
});
