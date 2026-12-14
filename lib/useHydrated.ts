"use client";
import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * False on the server and during hydration, true afterwards (with no extra effect pass).
 *
 * The (app) pages are prerendered at build time, so anything derived from "today" in that
 * HTML is the build day. Gate date-dependent output on this so the static HTML and the
 * hydration pass agree (no React #418), then React re-renders with the device's real date.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}
