// Meeting tags: an area (and a Work project) for every meeting with a given name.

/** "  RTC   Sync " and "rtc sync" are the same meeting. */
export const meetingKey = (title: string | null | undefined) => (title ?? "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 300);

/** "1:1 with Sam", "Weekly 1 on 1", "one-on-one": a 1 on 1 meeting. */
export const isOneOnOne = (title: string) => /(^|[^\d])1\s*(?::|-on-|-|\s*on\s*)\s*1(?!\d)|\bone[\s-]on[\s-]one\b/i.test(title);
