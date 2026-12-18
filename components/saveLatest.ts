// Quick repeated taps (water +1 +1 +1, check-uncheck) save one at a time per thing, always the latest
// value, so an older save can't land after a newer one. The screen updates right away; this is only the save.
const slots = new Map<string, { want: unknown; busy: boolean }>();

/** Save `value` for `key` with `write`. Returns write's error, if any (the last one tried). */
export async function saveLatest<T>(key: string, value: T, write: (v: T) => Promise<string | null>): Promise<string | null> {
  const slot = slots.get(key) ?? { want: value, busy: false };
  slot.want = value;
  slots.set(key, slot);
  if (slot.busy) return null;
  slot.busy = true;
  let err: string | null = null;
  try {
    for (;;) {
      const v = slot.want as T;
      err = await write(v);
      if (err || Object.is(slot.want, v)) break;
    }
  } finally {
    slot.busy = false;
    slots.delete(key);
  }
  return err;
}
