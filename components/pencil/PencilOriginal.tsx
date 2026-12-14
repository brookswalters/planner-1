"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

/** The handwritten page a task came from, shown in the task sheet. */
export function PencilOriginal({ pageId }: { pageId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [big, setBig] = useState(false);
  useEffect(() => {
    let live = true;
    (async () => {
      const supabase = supabaseBrowser();
      const { data: page } = await supabase.from("pencil_pages").select("path").eq("id", pageId).maybeSingle();
      if (!page || !live) return;
      const { data } = await supabase.storage.from("pencil").createSignedUrl(page.path, 3600);
      if (live && data?.signedUrl) setUrl(data.signedUrl);
    })();
    return () => {
      live = false;
    };
  }, [pageId]);
  if (!url) return null;
  return (
    <div>
      <div className="mb-1 text-sm text-stone-500">Written by hand</div>
      <button
        onClick={() => setBig(!big)}
        className="block w-full overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-700"
        aria-label={big ? "Shrink the original" : "Show the original"}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- private signed URL */}
        <img src={url} alt="The handwritten page this task came from" className={`w-full object-contain ${big ? "" : "max-h-32"}`} />
      </button>
    </div>
  );
}
