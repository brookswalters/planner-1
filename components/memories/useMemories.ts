"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Memory, MemoryDraft } from "@/lib/memories";

const BUCKET = "memories";

/** Shrink a photo to at most 1600px (or `max`) JPEG before upload (phone photos are 3–10 MB). */
export async function shrinkPhoto(file: File, max = 1600): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error(`${file.name} isn't a photo this browser can open.`));
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Couldn't read that photo."))), "image/jpeg", 0.82));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function useMemories() {
  const supabase = supabaseBrowser();
  const { userId } = useData();
  const [memories, setMemories] = useState<Memory[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const asked = useRef(new Set<string>());

  const load = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase.from("memories").select("*").order("happened_on", { ascending: false }).order("created_at", { ascending: false }).limit(3000);
    if (!error) setMemories((data ?? []) as Memory[]);
    setLoaded(true);
  }, [supabase, userId]);

  useEffect(() => {
    // Fetch on sign-in; state is set after the network answers.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  /** Signed links for private photos (an hour), fetched once per path. */
  const want = useCallback(
    async (paths: string[]) => {
      const need = paths.filter((p) => !asked.current.has(p));
      if (!need.length) return;
      need.forEach((p) => asked.current.add(p));
      const { data } = await supabase.storage.from(BUCKET).createSignedUrls(need, 3600);
      const add: Record<string, string> = {};
      for (const d of data ?? []) if (d.path && d.signedUrl) add[d.path] = d.signedUrl;
      setUrls((u) => ({ ...u, ...add }));
    },
    [supabase],
  );

  const save = useCallback(
    async (draft: MemoryDraft & { id?: string; photo_paths?: string[] }, newPhotos: File[], removed: string[]) => {
      if (!userId) return "Not signed in";
      const { id, ...fields } = draft;
      const q = id
        ? supabase.from("memories").update(fields).eq("id", id).select("*").single()
        : supabase.from("memories").insert({ ...fields, user_id: userId }).select("*").single();
      const { data, error } = await q;
      if (error) return error.message;
      const m = data as Memory;
      let paths = (m.photo_paths ?? []).filter((p) => !removed.includes(p));
      if (removed.length) await supabase.storage.from(BUCKET).remove(removed);
      let failed = 0;
      for (const f of newPhotos) {
        try {
          const blob = await shrinkPhoto(f);
          const path = `${userId}/${m.id}/${crypto.randomUUID()}.jpg`;
          const { error: up } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg" });
          if (up) failed++;
          else paths = [...paths, path];
        } catch {
          failed++;
        }
      }
      if (newPhotos.length || removed.length) await supabase.from("memories").update({ photo_paths: paths }).eq("id", m.id);
      await load();
      return failed ? `Saved, but ${failed} photo${failed === 1 ? "" : "s"} didn't upload.` : null;
    },
    [supabase, userId, load],
  );

  const remove = useCallback(
    async (m: Memory) => {
      if (m.photo_paths.length) await supabase.storage.from(BUCKET).remove(m.photo_paths);
      await supabase.from("memories").delete().eq("id", m.id);
      await load();
    },
    [supabase, load],
  );

  return { memories, loaded, urls, want, save, remove, reload: load };
}
