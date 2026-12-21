import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
const p = await ctx.newPage();
await p.goto(process.argv[2], { waitUntil: "networkidle" });
await p.getByText("Skördegården", { exact: true }).first().click();
await p.waitForTimeout(3000);
const objs = await p.evaluate(() => JSON.parse(localStorage.getItem("skordegarden-v1")).d.objs.filter((q) => q.k === "skogstrad" || q.k === "stenblock").map((q) => ({ id: q.id, k: q.k, x: q.x, y: q.y })));
const vis = objs.map((q) => ({ ...q, sx: 195 + (q.x - q.y) * 32 * 0.9, sy: 416 + ((q.x + q.y + 1) * 16 - 8 - 186) * 0.9 })).filter((q) => q.sx > 60 && q.sx < 330 && q.sy > 210 && q.sy < 760);
for (const [x, y] of [[281, 682], [253, 622], [224, 640]]) { await p.touchscreen.tap(x, y); await p.waitForTimeout(150); const toast = await p.evaluate(() => [...document.querySelectorAll("div")].filter((d) => d.style.zIndex === "6").map((d) => d.textContent).join("|")); await p.getByRole("button", { name: /Arbetare/ }).click(); await p.waitForTimeout(150); console.log(x, y, toast, await p.evaluate(() => document.body.innerText.match(/Bonden: [^\n]*/g))); await p.getByRole("button", { name: "Klar" }).click(); await p.waitForTimeout(3000); }
console.log(JSON.stringify(vis.map((q) => q.k[5] + q.x + "," + q.y + "@" + Math.round(q.sx) + "," + Math.round(q.sy))));
await browser.close();
