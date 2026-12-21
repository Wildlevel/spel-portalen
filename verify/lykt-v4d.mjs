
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
await page.locator("button", { hasText: "Karta" }).first().tap(); await sleep(1500);
const r = await page.evaluate(() => { const s = [...document.querySelectorAll("svg")].find(e => e.getAttribute("viewBox") === "0 0 192 192"); const b = s.getBoundingClientRect(); return [b.x, b.y, b.width]; });
await page.screenshot({ path: "/workspace/aventyr-game/live-v4c-karta-mobil.png" });
await page.touchscreen.tap(r[0] + 96.5 / 192 * r[2], r[1] + 87.8 / 192 * r[2]);
await sleep(16000);
await page.screenshot({ path: "/workspace/aventyr-game/live-v4-bankhus-inne-mobil.png" });
let opened = false;
const isOpen = () => page.evaluate(() => [...document.querySelectorAll("button")].some(b => b.textContent.trim().startsWith("Sätt in allt")));
await page.touchscreen.tap(170, 352); await sleep(7000);
await page.screenshot({ path: "/workspace/aventyr-game/live-v4-bankhus-inne-mobil.png" });
for (const [x, y] of [[195, 330], [195, 350], [195, 310], [175, 340], [215, 340]]) {
  await page.touchscreen.tap(x, y); await sleep(7000);
  if (await isOpen()) { opened = true; console.log("bank opened via tap", x, y); break; }
  await page.screenshot({ path: "/workspace/aventyr-game/v3/live-try-" + x + "-" + y + ".png" });
}
console.log("bank panel", opened);
if (opened) await page.screenshot({ path: "/workspace/aventyr-game/live-v4-bankhus-panel-mobil.png" });
console.log("errors", errors.length, errors.slice(0, 5).join(" | "));
await browser.close();
