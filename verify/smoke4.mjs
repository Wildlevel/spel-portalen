import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const out = {};
for (const url of process.argv.slice(2)) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); const errors = [];
  p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  await p.goto(url, { waitUntil: "networkidle" });
  const r = {};
  for (const g of ["Fjäderflykt", "Rävstigen", "Lyktdalen", "Skördegården"]) {
    await p.getByText(g, { exact: true }).first().click(); await p.waitForTimeout(2500);
    r[g] = await p.evaluate(() => document.querySelectorAll("canvas").length);
    if (g === "Lyktdalen") r.lyktOnline = await p.getByTestId("lykt-online").innerText().catch(() => "n/a");
    const backBtn = p.getByRole("button", { name: /‹ Spel|Tillbaka|Meny/ }).first();
    if (await backBtn.count()) await backBtn.click().catch(() => undefined); else await p.goto(url, { waitUntil: "networkidle" });
    await p.waitForTimeout(800);
    if (!(await p.getByText("Rävstigen", { exact: true }).count())) await p.goto(url, { waitUntil: "networkidle" });
  }
  out[url] = { canvases: r, errors };
  await ctx.close();
}
console.log(JSON.stringify(out));
await browser.close();
