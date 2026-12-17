// Grocery lines in a brain dump go to the grocery list, not the task list (pure, no Claude).
//
//   Grocery list:            Groceries: eggs, milk          add eggs and milk to groceries
//   Need ketchup, eggs       - Shopping list - 2 lb chicken  put bread on the shopping list
//   - bread
//
// A list under a "Grocery list" / "Groceries:" / "Shopping list:" heading runs until a blank line or the next
// heading. "Get groceries" on its own stays a task.

const BULLET = /^\s*(?:[-*•–·=+>]|\d{1,2}[.)]|\[ ?[xX ]?\])\s+/;
const NAME = "(?:grocery|groceries|shopping)(?:\\s+list)?";
/** "Grocery list:", "Groceries - eggs, milk", "Need from the store: eggs". */
const HEAD = new RegExp(`^(?:(?:my|the|our)\\s+)?(${NAME}|need from the store|from the store)\\s*(?:[:\\-–—]\\s*(.*))?$`, "i");
/** "add eggs and milk to groceries", "put bread on the shopping list". */
const ONTO = new RegExp(`^(?:(?:add|put)\\s+)?(.+?)\\s+(?:to|on|onto)\\s+(?:the\\s+|my\\s+|our\\s+)?${NAME}\\.?$`, "i");
const LEAD = /^(?:(?:we|i)\s+)?(?:need(?:\s+to\s+(?:get|buy|grab))?|get|buy|grab|pick\s+up|out\s+of)\s+/i;
/** Another list's heading ends a grocery list: "Work:", "RTC Project". */
const OTHER_HEAD = /:\s*$/;

/** Things whose name has "and" in it. */
const PAIRS = /\b(mac|macaroni|salt|half|peanut butter|chips|fish|cookies|ham|rice|pork|franks|sweet|beans|oil)\s+(?:and|&|n)\s+(cheese|pepper|half|jelly|salsa|queso|chips|cream|beans|sour|franks|vinegar|greens)\b/gi;

/** "Need ketchup, Dry erase marker and eggs." -> ["ketchup", "Dry erase marker", "eggs"] */
export function groceryItems(line: string): string[] {
  const body = line.replace(BULLET, "").trim().replace(LEAD, "").replace(/[.!]+$/, "").replace(PAIRS, (_, a, b) => `${a}\u0000${b}`);
  return body
    .split(/\s*(?:[,;]|\s&\s|\band\b)\s*/i)
    .map((s) => s.replace(/\u0000/g, " and ").replace(LEAD, "").replace(/^(?:some|more|a|an)\s+/i, "").trim())
    .filter((s) => s.length > 0 && s.length <= 200);
}

export function takeGroceries(text: string): { groceries: string[]; rest: string } {
  const out: string[] = [];
  const keep: string[] = [];
  let inList = false;
  const lines = text.split(/\r?\n/);
  for (const [i, raw] of lines.entries()) {
    const body = raw.replace(BULLET, "").trim();
    if (!body) {
      inList = false;
      keep.push(raw);
      continue;
    }
    const head = body.match(HEAD);
    // "Groceries" with no colon or "list" is a heading only when a bulleted list follows it
    const next = lines.slice(i + 1).find((l) => l.trim());
    if (head && (head[2] !== undefined || /list|store/i.test(head[1]) || (next !== undefined && BULLET.test(next)))) {
      if (head[2]?.trim()) out.push(...groceryItems(head[2]));
      inList = true;
      continue;
    }
    if (inList && OTHER_HEAD.test(body)) inList = false;
    if (inList) {
      out.push(...groceryItems(body));
      continue;
    }
    const onto = body.match(ONTO);
    if (onto) {
      out.push(...groceryItems(onto[1]));
      continue;
    }
    keep.push(raw);
  }
  const seen = new Set<string>();
  const groceries = out.filter((g) => {
    const k = g.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { groceries, rest: groceries.length ? keep.join("\n").trim() : text };
}
