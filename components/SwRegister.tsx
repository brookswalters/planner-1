"use client";
import { useEffect } from "react";

export function SwRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") return; // avoid stale caches while developing
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});

    // Hand the service worker the JS/CSS this page loaded so the offline shell can boot.
    const send = () =>
      navigator.serviceWorker.ready.then((reg) => {
        const urls = performance
          .getEntriesByType("resource")
          .map((e) => e.name)
          .filter((u) => u.includes("/_next/static/"));
        reg.active?.postMessage({ type: "cache-assets", urls });
      });
    if (document.readyState === "complete") send();
    else window.addEventListener("load", send, { once: true });
  }, []);
  return null;
}
