// Which pages sit in the phone tab bar (after the home tab, before More). Kept on the device.
export const TAB_KEY = "lifehub:phone-tabs";
export const TAB_EVENT = "lifehub:phone-tabs-changed";

/** Pages that can be a phone tab, with the extra paths that light it up. */
export const TAB_OPTIONS: { href: string; label: string; also?: string[] }[] = [
  { href: "/today", label: "Today" },
  { href: "/lists", label: "Lists" },
  { href: "/week", label: "Week", also: ["/review", "/plan", "/recap"] },
  { href: "/calendar", label: "Calendar" },
  { href: "/goals", label: "Goals" },
  { href: "/work", label: "Work" },
  { href: "/journal", label: "Personal", also: ["/media", "/trips"] },
  { href: "/money", label: "Money", also: ["/radar"] },
  { href: "/home", label: "Home", also: ["/house", "/apartments", "/moving", "/documents"] },
  { href: "/car", label: "Car" },
  { href: "/search", label: "Search" },
  { href: "/meals", label: "Meals" },
  { href: "/play", label: "Play", also: ["/sports"] },
  { href: "/memories", label: "Memories" },
  { href: "/people", label: "People" },
  { href: "/us", label: "Us" },
  { href: "/pets", label: "Pets", also: ["/hank"] },
  { href: "/health", label: "Health" },
  { href: "/gym", label: "Gym" },
  { href: "/habits", label: "Habits" },
];

/** Three picks; the home tab is always first, so it's never one of them. */
export function phoneTabs(home: string, saved: string[] | null): string[] {
  const valid = (saved ?? []).filter((h, i, a) => h !== home && a.indexOf(h) === i && TAB_OPTIONS.some((o) => o.href === h));
  const defaults = [home === "/lists" ? "/today" : "/lists", "/week", "/goals"].filter((h) => h !== home);
  for (const d of defaults) if (valid.length < 3 && !valid.includes(d)) valid.push(d);
  return valid.slice(0, 3);
}

export function readTabs(): string[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(TAB_KEY) ?? "null");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : null;
  } catch {
    return null;
  }
}
export function saveTabs(tabs: string[]) {
  localStorage.setItem(TAB_KEY, JSON.stringify(tabs));
  window.dispatchEvent(new Event(TAB_EVENT));
}
