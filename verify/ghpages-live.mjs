import { chromium } from "playwright-core";
const URL_ = "https://wildlevel.github.io/spelportalen-sverige/";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "sv-SE" });
const page = await ctx.newPage();
const errors = [], bad = [], reqs = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
page.on("response", (r) => { reqs.push(r.status() + " " + r.url()); if (r.status() >= 400) bad.push(r.status() + " " + r.url()); });
const resp = await page.goto(URL_, { waitUntil: "networkidle" });
await page.waitForSelector("[data-testid=account-bar]", { timeout: 20000 });
const body = await page.evaluate(() => document.body.innerText);
const games = ["Fjäderflykt", "Rävstigen", "Lyktdalen", "Skördegården"].map((g) => [g, body.includes(g)]);
const badgeSel = async () => page.evaluate(() => ({
  text: /powered by netlify/i.test(document.body.innerText) || [...document.querySelectorAll("iframe")].some((f) => /netlify/i.test(f.src + f.title)),
  dom: !!document.querySelector('[class*="netlify" i],[id*="netlify" i],iframe[src*="netlify"],a[href*="netlify.com"]'),
  iframes: document.querySelectorAll("iframe").length,
}));
await page.screenshot({ path: "/workspace/spelportal-web/verify/ghpages-live-menu-mobil.png" });
const badgeMenu = await badgeSel();
const opened = {};
await page.getByText("Skördegården", { exact: true }).first().click();
await page.waitForTimeout(3000);
opened["Skördegården"] = await page.evaluate(() => ({ canvases: [...document.querySelectorAll("canvas")].map((c) => c.width + "x" + c.height), labels: ["Gården", "Pussel", "Beställningar", "Lada/Butik"].map((t) => [t, document.body.innerText.includes(t)]) }));
opened["Skördegården"].badge = await badgeSel();
await page.screenshot({ path: "/workspace/spelportal-web/live-ghpages-skordegarden-mobil.png" });
await page.goto(URL_, { waitUntil: "networkidle" });
await page.waitForSelector("[data-testid=account-bar]");
await page.getByText("Lyktdalen", { exact: true }).first().click();
await page.waitForTimeout(3000);
opened["Lyktdalen"] = await page.evaluate(() => ({ canvases: [...document.querySelectorAll("canvas")].map((c) => c.width + "x" + c.height), text: document.body.innerText.slice(0, 160) }));
opened["Lyktdalen"].badge = await badgeSel();
await page.screenshot({ path: "/workspace/spelportal-web/verify/ghpages-live-lyktdalen-mobil.png" });
console.log(JSON.stringify({ status: resp.status(), games, badgeMenu, opened, errors, bad, netlifyRequests: reqs.filter((r) => /netlify/i.test(r)), reqs }, null, 1));
await browser.close();
