import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
const p = await ctx.newPage();
await p.goto(process.argv[2], { waitUntil: "networkidle" });
await p.getByText("Skördegården", { exact: true }).first().click();
await p.waitForTimeout(3000);
// tree 17,14
const wx = (17 - 14) * 32, wy = (17 + 14 + 1) * 16 - 30;
const sx = 195 + wx * 0.9, sy = 53 + 363 + (wy - 186) * 0.9;
console.log(sx, sy);
await p.touchscreen.tap(sx, sy);
await p.waitForTimeout(300);
await p.screenshot({ path: "/workspace/spelportal-web/verify/sk-dbg2a.png" });
await p.waitForTimeout(8000);
await p.screenshot({ path: "/workspace/spelportal-web/verify/sk-dbg2b.png" });
console.log(await p.evaluate(() => JSON.parse(localStorage.getItem("skordegarden-v1")).d.objs.some((q) => q.x === 17 && q.y === 14)));
await browser.close();
