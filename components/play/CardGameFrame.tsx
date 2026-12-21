"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { golfDb, type GolfKind, type GolfStore } from "@/lib/golf-db";

declare global {
  interface Window {
    __golfDb?: () => ReturnType<typeof golfDb>;
  }
}

/** The golf_cards table, shared with your person when you're paired (see golf_scope() in the migration). */
function useGolfStore(): GolfStore {
  return useMemo(() => {
    const sb = supabaseBrowser();
    const t = () => sb.from("golf_cards");
    const fail = (e: { message: string } | null) => {
      if (e) throw new Error(e.message);
    };
    return {
      async list(kind: GolfKind) {
        const { data, error } = await t().select("key,data").eq("kind", kind).order("updated_at").limit(2000);
        fail(error);
        return (data ?? []) as { key: string; data: unknown }[];
      },
      async get(kind: GolfKind, key: string) {
        const { data, error } = await t().select("key,data").eq("kind", kind).eq("key", key).maybeSingle();
        fail(error);
        return (data as { key: string; data: unknown } | null) ?? null;
      },
      async put(kind: GolfKind, key: string, data: unknown) {
        const { error } = await t().upsert({ kind, key, data, updated_at: new Date().toISOString() }, { onConflict: "scope,kind,key" });
        fail(error);
      },
      async del(kind: GolfKind, key: string) {
        const { error } = await t().delete().eq("kind", kind).eq("key", key);
        fail(error);
      },
      watch(onChange: () => void) {
        const ch = sb
          .channel(`golf-${Math.random().toString(36).slice(2)}`)
          .on("postgres_changes", { event: "*", schema: "public", table: "golf_cards" }, () => onChange())
          .subscribe();
        return () => {
          void sb.removeChannel(ch);
        };
      },
    };
  }, []);
}

export function CardGameFrame({ id, title }: { id: string; title: string }) {
  const store = useGolfStore();
  const db = useMemo(() => golfDb(store), [store]);

  // Only the Golf game syncs; it asks its parent page for the database on start.
  useEffect(() => {
    if (id !== "golf") return;
    window.__golfDb = () => db;
    return () => {
      delete window.__golfDb;
    };
  }, [id, db]);

  // The games pin their own menus to the bottom of the frame, so the frame has to end where the
  // screen does (above the phone tab bar), not below it.
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const fit = () => {
      const el = frame.current;
      if (!el) return;
      let bar = 0;
      document.querySelectorAll("nav").forEach((n) => {
        const s = getComputedStyle(n);
        if (s.position === "fixed" && s.display !== "none" && n.getBoundingClientRect().bottom >= window.innerHeight - 1) bar = Math.max(bar, n.offsetHeight);
      });
      const top = el.getBoundingClientRect().top + window.scrollY;
      el.style.height = `${Math.max(360, Math.floor(window.innerHeight - top - bar - 8))}px`;
    };
    const raf = requestAnimationFrame(fit);
    window.addEventListener("resize", fit);
    // Banners that load above it (like What's New) push it down: fit again when the page changes size.
    const ro = new ResizeObserver(() => fit());
    ro.observe(document.body);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit);
      ro.disconnect();
    };
  }, []);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-2">
      <div className="flex items-center gap-2">
        <Link href="/play?tab=cards" className="btn-ghost -ml-2 px-2 text-sm text-stone-500">
          ← Card games
        </Link>
        <h1 className="text-lg font-semibold">{title}</h1>
      </div>
      <iframe
        key={id}
        ref={frame}
        src={`/games/${id}.html`}
        title={title}
        className="h-[calc(100dvh-11rem)] w-full rounded-2xl border border-stone-200 bg-white md:h-[calc(100dvh-7rem)] dark:border-stone-800"
      />
    </div>
  );
}
