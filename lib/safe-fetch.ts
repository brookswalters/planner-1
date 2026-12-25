import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

// Fetches a public web page for the person (a listing link they pasted). Only https on public hosts:
// no localhost, private or link-local addresses (checked again on every redirect), a time limit and a size cap.

export class FetchRefused extends Error {}

function privateIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  const x = ip.toLowerCase();
  if (x.startsWith("::ffff:")) return privateIp(x.slice(7));
  return x === "::" || x === "::1" || x.startsWith("fc") || x.startsWith("fd") || x.startsWith("fe80") || x.startsWith("ff");
}

async function checkUrl(raw: string): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new FetchRefused("That isn't a link.");
  }
  const local = process.env.ALLOW_LOCAL_ICS === "1"; // local testing only
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) throw new FetchRefused("The link should start with https://");
  if (u.username || u.password) throw new FetchRefused("That link has a login in it.");
  if (local) return u;
  const h = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".localhost")) throw new FetchRefused("That link isn't a public site.");
  const addrs = isIP(h) ? [{ address: h }] : await lookup(h, { all: true }).catch(() => []);
  if (!addrs.length) throw new FetchRefused("Couldn't find that site.");
  if (addrs.some((a) => privateIp(a.address))) throw new FetchRefused("That link isn't a public site.");
  return u;
}

/** GET a public page as text. Throws FetchRefused (with a message for the person) or Error with the status. */
export async function fetchPublicPage(raw: string, { maxBytes = 3_000_000, timeoutMs = 10_000 } = {}): Promise<{ url: string; status: number; html: string }> {
  let u = await checkUrl(raw);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    for (let hop = 0; hop < 5; hop++) {
      const res = await fetch(u, {
        signal: ctrl.signal,
        redirect: "manual",
        headers: {
          accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
          "accept-language": "en-US,en;q=0.9",
          "user-agent": "Mozilla/5.0 (compatible; LifeHubListingReader/1.0)",
        },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        u = await checkUrl(new URL(res.headers.get("location")!, u).toString());
        continue;
      }
      if (!res.body) return { url: u.toString(), status: res.status, html: "" };
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (size < maxBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        size += value.byteLength;
      }
      await reader.cancel().catch(() => {});
      const buf = new Uint8Array(size);
      let o = 0;
      for (const c of chunks) {
        buf.set(c.subarray(0, Math.min(c.byteLength, size - o)), o);
        o += c.byteLength;
        if (o >= size) break;
      }
      return { url: u.toString(), status: res.status, html: new TextDecoder().decode(buf) };
    }
    throw new FetchRefused("That link redirects too many times.");
  } catch (err) {
    if (err instanceof FetchRefused) throw err;
    if ((err as Error).name === "AbortError") throw new FetchRefused("The site took too long to answer.");
    throw new FetchRefused("Couldn't open that link.");
  } finally {
    clearTimeout(t);
  }
}
