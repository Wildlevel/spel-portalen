
import { chromium } from "playwright-core";
const URL_ = "https://spelportalen-sverige.netlify.app/?v=" + Date.now();
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "sv-SE" });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
const sleep = (ms) => page.waitForTimeout(ms);
await page.goto(URL_, { waitUntil: "networkidle" });
await page.waitForSelector("[data-testid=account-bar]", { timeout: 20000 });
console.log("menu", JSON.stringify([...new Set(await page.evaluate(() => document.body.innerText.match(/Fjäderflykt|Rävstigen|Lyktdalen|Skörde\w*/g)))]));
await page.getByText("Lyktdalen", { exact: true }).first().click();
await page.waitForFunction(() => [...document.querySelectorAll("button")].some(b => /äventyret/.test(b.textContent)), null, { timeout: 180000 });
await sleep(800);
await page.locator("button", { hasText: "äventyret" }).first().tap();
await sleep(6000);
await page.screenshot({ path: "/workspace/aventyr-game/live-v4-lyktby-mobil.png" });
const openMap = async () => { await page.locator("button", { hasText: "Karta" }).first().tap(); await sleep(1500); return page.evaluate(() => { const s = [...document.querySelectorAll("svg")].find(e => e.getAttribute("viewBox") === "0 0 192 192"); const b = s.getBoundingClientRect(); return [b.x, b.y, b.width]; }); };
let r = await openMap();
const mapTxt = await page.evaluate(() => { const s = [...document.querySelectorAll("svg")].find(e => e.getAttribute("viewBox") === "0 0 192 192"); return [...s.querySelectorAll("text")].map(t => t.textContent).filter(t => /\(\d+\)|Bank/.test(t)); });
console.log("map labels", JSON.stringify(mapTxt));
await page.screenshot({ path: "/workspace/aventyr-game/live-v4-karta-mobil.png" });
// walk to rats east of the village and fight
await page.touchscreen.tap(r[0] + 108 / 192 * r[2], r[1] + 100 / 192 * r[2]);
await sleep(9000);
let fought = false;
const hud = () => page.evaluate(() => document.body.innerText);
outer: for (let y = 300; y <= 700; y += 80) for (let x = 40; x <= 350; x += 62) {
  await page.touchscreen.tap(x, y); await sleep(450);
  const t = await hud();
  if (/Skogsråtta nivå|Vildsvin nivå|nivå \d+/.test(t) && /nivå/.test(t)) { const m = t.match(/(Skogsråtta|Vildsvin|[A-ZÅÄÖ][a-zåäö\-]+) nivå \d+/); if (m) { console.log("target", m[0]); fought = true; break outer; } }
}
if (fought) {
  for (let i = 0; i < 40; i++) { await sleep(1500); const t = await hud(); const m = t.match(/Du besegrade[^\n]*|Byte:[^\n]*/g); if (m && m.length) { console.log("kill", JSON.stringify(m.slice(-3))); break; } }
  await page.screenshot({ path: "/workspace/aventyr-game/live-v4-strid-mobil.png" });
}
// walk to Skogstrollet Gorm for a boss encounter
r = await openMap();
const gorm = await page.evaluate(() => { const s = [...document.querySelectorAll("svg")].find(e => e.getAttribute("viewBox") === "0 0 192 192"); const t = [...s.querySelectorAll("text")].find(t => /Gorm/.test(t.textContent)); const tr = t.parentNode.getAttribute("transform").match(/translate\(([\d.]+),([\d.]+)\)/); return [+tr[1], +tr[2]]; });
await page.touchscreen.tap(r[0] + (gorm[0] + 2) / 192 * r[2], r[1] + gorm[1] / 192 * r[2]);
let shot = false;
for (let i = 0; i < 30; i++) { await sleep(2000); const t = await hud(); if (/Skogstrollet Gorm\s*nivå 25/.test(t)) { await sleep(1500); await page.screenshot({ path: "/workspace/aventyr-game/live-v4-boss-mobil.png" }); console.log("boss bar seen at", i); shot = true; break; } }
if (!shot) { await page.screenshot({ path: "/workspace/aventyr-game/live-v4-boss-mobil.png" }); console.log("boss bar not seen"); }
console.log("errors", errors.length, JSON.stringify(errors.slice(0, 5)));
await browser.close();
