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
