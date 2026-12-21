import { chromium } from "playwright-core";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const ROOT = "/workspace/spelportal-web/dist-ghpages";
const PREFIX = "/spelportalen-sverige/";
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (!p.startsWith(PREFIX)) { res.writeHead(404); return res.end("nf"); }
  p = p.slice(PREFIX.length) || "index.html";
  const f = path.join(ROOT, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end("nf"); }
  res.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" });
  res.end(fs.readFileSync(f));
}).listen(4873);
const URL_ = "http://localhost:4873" + PREFIX;
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "sv-SE" });
const page = await ctx.newPage();
const errors = [], bad = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
page.on("response", (r) => { if (r.status() >= 400) bad.push(r.status() + " " + r.url()); });
const resp = await page.goto(URL_, { waitUntil: "networkidle" });
await page.waitForSelector("[data-testid=account-bar]", { timeout: 15000 });
const body = await page.evaluate(() => document.body.innerText);
const games = ["Fjäderflykt", "Rävstigen", "Lyktdalen", "Skördegården"].map((g) => [g, body.includes(g)]);
await page.screenshot({ path: "/workspace/spelportal-web/verify/ghpages-local-menu.png" });
const opened = {};
for (const g of ["Skördegården", "Lyktdalen"]) {
  await page.getByText(g, { exact: true }).first().click();
  await page.waitForTimeout(2500);
  opened[g] = await page.evaluate(() => ({ canvases: [...document.querySelectorAll("canvas")].map((c) => c.width + "x" + c.height), menuGone: !document.querySelector("[data-testid=account-bar]"), text: document.body.innerText.slice(0, 200) }));
  await page.screenshot({ path: "/workspace/spelportal-web/verify/ghpages-local-" + (g === "Skördegården" ? "sk" : "ly") + ".png" });
  await page.goto(URL_, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-testid=account-bar]");
}
console.log(JSON.stringify({ status: resp.status(), games, opened, errors, bad, netlifyBadge: /powered by netlify/i.test(await page.content()) }, null, 1));
await browser.close(); srv.close();
