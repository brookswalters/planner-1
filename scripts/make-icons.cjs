// Renders scripts/icon.svg to the PNG icons the manifest and iOS need.
// Usage: node scripts/make-icons.cjs  (uses the Playwright Chromium)
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs");
const path = require("node:path");

const svg = readFileSync(path.join(__dirname, "icon.svg"), "utf8");
const out = path.join(__dirname, "../public/icons/");
(async () => {
const browser = await chromium.launch();
const page = await browser.newPage();
const shots = [
  ["icon-192.png", 192, 1],
  ["icon-512.png", 512, 1],
  ["apple-touch-icon.png", 180, 1],
  ["icon-maskable-512.png", 512, 0.8], // content inside the maskable safe zone
];
for (const [name, size, scale] of shots) {
  await page.setViewportSize({ width: size, height: size });
  const inner = Math.round(size * scale);
  await page.setContent(
    `<body style="margin:0;background:#1c1917;display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px">
       <div style="width:${inner}px;height:${inner}px">${svg.replace("<svg", `<svg width="${inner}" height="${inner}"`)}</div></body>`,
  );
  await page.screenshot({ path: out + name, omitBackground: false });
}
await browser.close();
console.log("icons written to", out);
})();
