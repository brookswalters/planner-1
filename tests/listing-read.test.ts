import { describe, expect, it } from "vitest";
import { foundLabels, readListingHtml, readListingText } from "@/lib/listing-read";

const TODAY = "2026-12-25";

describe("readListingText", () => {
  it("reads a typical pasted listing", () => {
    const f = readListingText(
      `123 Maple Ave #4B, Springfield, IL 62704
$1,450/mo · 2 bd · 1.5 ba · 950 sqft
Available 3/1/2027. 12 month lease. Security deposit: $1,000.
Cats and dogs welcome! Pet rent $35/mo, pet fee $250.
In-unit washer/dryer. Attached garage.`,
      TODAY,
    );
    expect(f).toMatchObject({
      name: "123 Maple Ave #4B, Springfield, IL 62704",
      rent: 1450,
      beds: 2,
      baths: 1.5,
      sqft: 950,
      available_on: "2027-03-01",
      lease_months: 12,
      deposit: 1000,
      pets: "yes",
      pet_rent: 35,
      pet_fee: 250,
      laundry: "unit",
      parking: "garage",
    });
  });
  it("studios, no pets, the lowest of a range, a month name with no year", () => {
    const f = readListingText("Studio apartment. $1,200 - $1,350 per month. No pets. Street parking only. Available Feb 15", TODAY);
    expect(f).toMatchObject({ beds: 0, rent: 1200, pets: "no", parking: "street", available_on: "2027-02-15" });
  });
  it("leaves out what isn't there and ignores small dollar amounts", () => {
    const f = readListingText("Nice place near the park, $50 application fee, call for details.", TODAY);
    expect(f.rent).toBeNull();
    expect(foundLabels(f)).toEqual([]);
  });
});

describe("readListingHtml", () => {
  it("reads schema.org data and Open Graph tags", () => {
    const html = `<html><head><title>Riverside Lofts | Rentals</title>
<meta property="og:title" content="Riverside Lofts Unit 210">
<meta property="og:description" content="Pet friendly. Shared laundry room on each floor.">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Apartment","name":"Riverside Lofts 210",
"address":{"@type":"PostalAddress","streetAddress":"500 River Rd Unit 210","addressLocality":"Lakeside","addressRegion":"TX","postalCode":"75001"},
"numberOfBedrooms":1,"numberOfBathroomsTotal":1,"floorSize":{"@type":"QuantitativeValue","value":720,"unitCode":"FTK"},
"offers":{"@type":"Offer","price":"1325","priceCurrency":"USD"}}]}</script></head><body><p>Available now</p></body></html>`;
    const f = readListingHtml(html, "https://example.com/l/210", TODAY);
    expect(f).toMatchObject({
      name: "500 River Rd Unit 210, Lakeside, TX 75001",
      url: "https://example.com/l/210",
      beds: 1,
      baths: 1,
      sqft: 720,
      rent: 1325,
      pets: "yes",
      laundry: "building",
      available_on: null,
    });
  });
  it("falls back to the page title and text", () => {
    const html = `<html><head><title>Cozy 2BR near downtown - Zillow</title><meta name="description" content="$1,600/month, 2 beds, 1 bath, 880 sq ft"></head><body></body></html>`;
    const f = readListingHtml(html, "https://example.com/x", TODAY);
    expect(f).toMatchObject({ name: "Cozy 2BR near downtown", rent: 1600, beds: 2, baths: 1, sqft: 880 });
  });
  it("survives broken JSON-LD", () => {
    const f = readListingHtml(`<script type="application/ld+json">{not json</script><title>Hi</title>`, "https://example.com", TODAY);
    expect(f.name).toBe("Hi");
  });
});
