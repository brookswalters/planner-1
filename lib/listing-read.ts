// Reads a rental listing without Claude: from a listing page's built-in data (schema.org JSON-LD, Open Graph
// and other meta tags, the page title) and from plain text by pattern. Runs in the browser (pasted text)
// and on the server (a fetched link). Everything here is a best guess for the form; the person checks it before saving.

export type ListingFields = {
  name: string;
  url: string | null;
  rent: number | null;
  fees_month: number | null;
  deposit: number | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  available_on: string | null;
  lease_months: number | null;
  pets: "yes" | "cats" | "dogs" | "no" | null;
  pet_rent: number | null;
  pet_fee: number | null;
  laundry: "unit" | "building" | "none" | null;
  parking: "garage" | "lot" | "street" | "none" | null;
};

export const EMPTY_FIELDS: ListingFields = {
  name: "",
  url: null,
  rent: null,
  fees_month: null,
  deposit: null,
  beds: null,
  baths: null,
  sqft: null,
  available_on: null,
  lease_months: null,
  pets: null,
  pet_rent: null,
  pet_fee: null,
  laundry: null,
  parking: null,
};

/** Labels for the fields a read filled in, for "Found: rent, beds…". */
export const FIELD_LABELS: Partial<Record<keyof ListingFields, string>> = {
  name: "name",
  rent: "rent",
  fees_month: "fees",
  deposit: "deposit",
  beds: "beds",
  baths: "baths",
  sqft: "sq ft",
  available_on: "available date",
  lease_months: "lease",
  pets: "pets",
  pet_rent: "pet rent",
  pet_fee: "pet fee",
  laundry: "laundry",
  parking: "parking",
};

export function foundLabels(f: ListingFields): string[] {
  return (Object.keys(FIELD_LABELS) as (keyof ListingFields)[]).filter((k) => f[k] != null && f[k] !== "").map((k) => FIELD_LABELS[k]!);
}

const money = (s: string | undefined | null): number | null => {
  if (!s) return null;
  const m = /(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(k)?/i.exec(s);
  if (!m) return null;
  let n = Number(m[1].replace(/,/g, "") + (m[2] ? "." + m[2] : ""));
  if (m[3]) n *= 1000;
  return Number.isFinite(n) ? n : null;
};
const inRange = (n: number | null, lo: number, hi: number) => (n != null && n >= lo && n <= hi ? n : null);
const rentOk = (n: number | null) => inRange(n, 200, 30000);
const half = (n: number | null) => (n == null ? null : Math.round(n * 2) / 2);

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** "Available 3/1/2027", "Available Mar 1, 2027", "available 2027-03-01" → ISO (year guessed as the next one when missing). */
function availableOn(text: string, today: string): string | null {
  const m = /avail(?:able|ability)?(?:\s+(?:on|from|starting|date))?\s*[:\-–]?\s*([^\n.;|]{3,30})/i.exec(text);
  if (!m) return null;
  const s = m[1].trim();
  if (/^(now|immediately|today)/i.test(s)) return null;
  let y: number | null = null,
    mo: number | null = null,
    d: number | null = null;
  let x = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (x) [y, mo, d] = [Number(x[1]), Number(x[2]), Number(x[3])];
  else if ((x = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/.exec(s))) [mo, d, y] = [Number(x[1]), Number(x[2]), x[3] ? (Number(x[3]) < 100 ? 2000 + Number(x[3]) : Number(x[3])) : null];
  else if ((x = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?/i.exec(s)) && MONTHS.includes(x[1].toLowerCase()))
    [mo, d, y] = [MONTHS.indexOf(x[1].toLowerCase()) + 1, Number(x[2]), x[3] ? Number(x[3]) : null];
  if (mo == null || d == null || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  if (y == null) {
    y = Number(today.slice(0, 4));
    if (`${y}-${p(mo)}-${p(d)}` < today) y += 1;
  }
  return `${y}-${p(mo)}-${p(d)}`;
}

/** Pull listing facts out of plain text by pattern. Only fills what it's fairly sure of. */
export function readListingText(text: string, today = new Date().toISOString().slice(0, 10)): ListingFields {
  const t = text.replace(/\u00a0/g, " ");
  const f: ListingFields = { ...EMPTY_FIELDS };

  // Rent: "$1,450/mo", "$1,450 per month", "Rent: $1,450", "$1,450 – $1,700" (lowest).
  const rentRe = [
    /\$\s?([\d,]{3,}(?:\.\d\d)?)\s*[-–]\s*\$?\s?[\d,]{3,}(?:\.\d\d)?\s*(?:\/\s*mo|per\s+month|a\s+month|monthly)/i,
    /(?:rent|price)[^$\n]{0,20}\$\s?([\d,]+(?:\.\d\d)?)/i,
    /\$\s?([\d,]+(?:\.\d\d)?)\s*(?:\+\s*)?(?:\/\s*mo(?:nth)?\b|per\s+month|a\s+month|monthly)/i,
    /\$\s?([\d,]{4,})\s*(?:[-–]\s*\$?[\d,]+)?/,
  ];
  for (const re of rentRe) {
    const v = rentOk(money(re.exec(t)?.[1]));
    if (v != null) {
      f.rent = v;
      break;
    }
  }

  if (/\bstudio\b/i.test(t) && !/\b[1-9]\s*(?:bd|bds|bed|beds|bedrooms?|br)\b/i.test(t)) f.beds = 0;
  else f.beds = inRange(Number(/\b(\d{1,2})\s*(?:-\s*)?(?:bd|bds|bed|beds|bedrooms?|br)\b/i.exec(t)?.[1] ?? NaN), 0, 12);
  f.baths = half(inRange(Number(/\b(\d{1,2}(?:\.5)?)\s*(?:-\s*)?(?:ba|bas|bath|baths|bathrooms?)\b/i.exec(t)?.[1] ?? NaN), 0.5, 12));
  f.sqft = inRange(money(/\b([\d,]{3,6})\s*(?:sq\.?\s*f(?:ee)?t\.?|sqft|square\s+f(?:ee|oo)t|sf)\b/i.exec(t)?.[1]), 100, 20000);
  f.deposit = inRange(money(/(?:security\s+)?deposit[^$\n]{0,20}\$\s?([\d,]+(?:\.\d\d)?)/i.exec(t)?.[1]), 0, 50000);
  f.lease_months = inRange(Number(/\b(\d{1,2})[\s-]*(?:month|mo)\.?\s+lease/i.exec(t)?.[1] ?? /lease(?:\s+(?:term|length))?\s*[:\-–]?\s*(\d{1,2})\s*(?:months?|mos?)\b/i.exec(t)?.[1] ?? NaN), 1, 36);
  if (f.lease_months == null && /\b(?:1|one)[\s-]*year\s+lease/i.test(t)) f.lease_months = 12;
  f.available_on = availableOn(t, today);

  if (/\bno\s+pets\b|pets?\s+not\s+allowed|\bpet[\s-]*free\b/i.test(t)) f.pets = "no";
  else {
    const cats = /\bcats?\s+(?:ok|allowed|welcome|friendly)\b|\bcat[\s-]friendly\b/i.test(t);
    const dogs = /\bdogs?\s+(?:ok|allowed|welcome|friendly)\b|\bdog[\s-]friendly\b/i.test(t);
    const both = /\b(?:cats?\s*(?:and|&|\+|\/)\s*dogs?|dogs?\s*(?:and|&|\+|\/)\s*cats?)\s+(?:are\s+)?(?:ok|allowed|welcome)/i.test(t);
    if (both || (cats && dogs) || /\bpets?\s+(?:are\s+)?(?:ok|allowed|welcome)\b|\bpet[\s-]friendly\b/i.test(t)) f.pets = "yes";
    else if (dogs) f.pets = "dogs";
    else if (cats) f.pets = "cats";
  }
  f.pet_rent = inRange(money(/pet\s+rent[^$\n]{0,20}\$\s?([\d,]+)/i.exec(t)?.[1]), 0, 1000);
  f.pet_fee = inRange(money(/pet\s+(?:fee|deposit)[^$\n]{0,20}\$\s?([\d,]+)/i.exec(t)?.[1]), 0, 5000);

  if (/\b(?:in[\s-]unit\s+(?:laundry|washer)|washer\s*(?:\/|and|&)\s*dryer\s+in(?:[\s-]unit|cluded)|w\/d\s+in[\s-]unit|in[\s-]unit\s+w\/d)\b/i.test(t)) f.laundry = "unit";
  else if (/\b(?:shared|on[\s-]site|laundry\s+(?:room|facilities)|laundry\s+in\s+building|coin[\s-]op)\b/i.test(t) && /laundry/i.test(t)) f.laundry = "building";
  else if (/\bno\s+laundry\b/i.test(t)) f.laundry = "none";

  if (/\b(?:attached\s+|detached\s+|covered\s+)?garage\b/i.test(t) && !/\bno\s+garage\b/i.test(t)) f.parking = "garage";
  else if (/\b(?:parking\s+lot|off[\s-]street|assigned\s+parking|surface\s+parking|parking\s+included)\b/i.test(t)) f.parking = "lot";
  else if (/\bstreet\s+parking\b/i.test(t)) f.parking = "street";
  else if (/\bno\s+parking\b/i.test(t)) f.parking = "none";

  f.url = /https?:\/\/[^\s"'<>]+/i.exec(t)?.[0] ?? null;
  // Name: a street address if one appears.
  const addr = /\b\d{1,6}\s+(?:[NSEW]\.?\s+)?[A-Z0-9][\w.'-]*(?:\s+[A-Z0-9][\w.'-]*){0,4}\s+(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Way|Ct|Court|Pl|Place|Pkwy|Parkway|Cir|Circle|Ter|Terrace|Hwy|Trl|Trail)\b\.?(?:\s*(?:#|Apt\.?|Unit)\s*[\w-]+)?(?:,\s*[A-Z][\w .'-]+)?(?:,\s*[A-Z]{2}(?:\s+\d{5})?)?/.exec(t);
  if (addr) f.name = addr[0].trim().slice(0, 200);
  return f;
}

// ---- Pages ----

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));

function metaTags(html: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const key = /\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const val = /\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i.exec(tag);
    if (key && val && !(key in out)) out[key] = decode(val[1] ?? val[2] ?? "").trim();
  }
  return out;
}

type Json = unknown;
function jsonLd(html: string): Json[] {
  const out: Json[] = [];
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const v = JSON.parse(m[1].trim());
      const walk = (x: Json) => {
        if (Array.isArray(x)) x.forEach(walk);
        else if (x && typeof x === "object") {
          out.push(x);
          const g = (x as Record<string, Json>)["@graph"];
          if (g) walk(g);
        }
      };
      walk(v);
    } catch {
      // A broken block: skip it.
    }
  }
  return out;
}

const obj = (x: Json): Record<string, Json> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, Json>) : null);
const first = (x: Json): Json => (Array.isArray(x) ? x[0] : x);
const numOf = (x: Json): number | null => {
  const v = first(x);
  if (typeof v === "number") return v;
  if (typeof v === "string") return money(v);
  const o = obj(v);
  if (o) return numOf(o.value ?? o.minValue ?? o.price ?? o.lowPrice);
  return null;
};
const typesOf = (o: Record<string, Json>) => ([] as Json[]).concat(o["@type"] ?? []).map((t) => String(t).toLowerCase());
const HOMEY = ["apartment", "apartmentcomplex", "singlefamilyresidence", "house", "residence", "accommodation", "realestatelisting", "product", "offer", "place", "residentialbuilding", "room"];

function addressText(a: Json): string {
  const o = obj(first(a));
  if (!o) return typeof a === "string" ? a : "";
  const parts = [o.streetAddress, o.addressLocality, [o.addressRegion, o.postalCode].filter(Boolean).join(" ")].filter((x) => typeof x === "string" && x.trim());
  return parts.join(", ");
}

/** Read a fetched listing page: built-in data first, then the page's own text by pattern for anything missing. */
export function readListingHtml(html: string, url: string, today?: string): ListingFields {
  const f: ListingFields = { ...EMPTY_FIELDS, url };
  const meta = metaTags(html);

  for (const o of jsonLd(html).map(obj).filter((x): x is Record<string, Json> => !!x)) {
    if (!typesOf(o).some((t) => HOMEY.includes(t))) continue;
    const about = obj(o.about) ?? obj(o.mainEntity) ?? obj(o.itemOffered) ?? o;
    const addr = addressText(about.address ?? o.address);
    if (!f.name && (addr || typeof about.name === "string")) f.name = (addr || String(about.name)).slice(0, 200);
    f.beds ??= inRange(numOf(about.numberOfBedrooms ?? about.numberOfRooms), 0, 12);
    f.baths ??= half(inRange(numOf(about.numberOfBathroomsTotal ?? about.numberOfFullBathrooms ?? about.numberOfBathrooms), 0.5, 12));
    f.sqft ??= inRange(numOf(about.floorSize), 100, 20000);
    const offers = obj(first(o.offers)) ?? obj(first(about.offers));
    f.rent ??= rentOk(numOf(offers?.price ?? offers?.lowPrice ?? offers?.priceSpecification ?? o.price));
    const pets = about.petsAllowed ?? o.petsAllowed;
    if (f.pets == null && pets != null) f.pets = pets === false || /^(false|no)$/i.test(String(pets)) ? "no" : pets === true || /^(true|yes)$/i.test(String(pets)) ? "yes" : null;
  }

  const title = decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").trim();
  const ogTitle = meta["og:title"] || meta["twitter:title"] || title;
  const desc = meta["og:description"] || meta["description"] || meta["twitter:description"] || "";
  f.rent ??= rentOk(money(meta["product:price:amount"] || meta["og:price:amount"]));

  // The page's visible text, for the pattern reader.
  const body = decode(
    html
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<\/(?:p|div|li|h\d|tr|br|section)>|<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]+/g, " ")
    .slice(0, 60_000);
  const fromText = readListingText(`${ogTitle}\n${desc}\n${body}`, today);
  for (const k of Object.keys(fromText) as (keyof ListingFields)[]) {
    if (k === "url") continue;
    if (f[k] == null || f[k] === "") (f as Record<string, unknown>)[k] = fromText[k];
  }
  if (!f.name && ogTitle) f.name = ogTitle.replace(/\s*[|\-–]\s*(?:Zillow|Apartments\.com|Trulia|Redfin|Craigslist|Hotpads|Rent\.com|Zumper|realtor\.com).*$/i, "").slice(0, 200);
  return f;
}
