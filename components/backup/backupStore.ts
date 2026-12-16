"use client";
// When this device last downloaded a backup (and when it was told "later"). Kept on the device.
export const lastKey = (uid: string) => `lifehub:backup-at:${uid}`;
export const snoozeKey = (uid: string) => `lifehub:backup-snooze:${uid}`;
export const firstKey = (uid: string) => `lifehub:backup-first:${uid}`;
export const num = (k: string) => {
  const v = Number(localStorage.getItem(k));
  return Number.isFinite(v) && v > 0 ? v : null;
};
