// Meeting tags: an area (and a Work project) for every meeting with a given name.

/** "  RTC   Sync " and "rtc sync" are the same meeting. */
export const meetingKey = (title: string | null | undefined) => (title ?? "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 300);
