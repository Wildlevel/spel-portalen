import { chromium } from "playwright-core";
const URL_ = process.argv[2];
const OUT = process.argv[3] || ".";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const results = [];
async function run(label, vp, mobile) {
  const ctx = await browser.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1, locale: "sv-SE" });
  const page = await ctx.newPage();
  const errors = [];
  const netFails = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  page.on("requestfailed", (r) => netFails.push(r.url() + " " + (r.failure()?.errorText || "")));
  const resp = await page.goto(URL_, { waitUntil: "networkidle" });
  const status = resp.status();
  await page.waitForSelector("[data-testid=account-bar]", { timeout: 15000 });
  const pill1 = await page.textContent("[data-testid=sync-pill]");
  await page.screenshot({ path: OUT + "/verify-" + label + ".png" });
  const games = {};
  for (const [title, back] of [["Fjäderflykt", "fj"], ["Rävstigen", "rs"], ["Lyktdalen", "ly"], ["Skördegården", "sk"]]) {
    await page.getByText(title, { exact: true }).first().click();
    await page.waitForTimeout(2500);
    const info = await page.evaluate(() => {
      const cs = [...document.querySelectorAll("canvas")].map((c) => c.width + "x" + c.height);
      const svgs = document.querySelectorAll("svg").length;
      const btns = [...document.querySelectorAll("button")].map((b) => b.textContent.trim()).filter(Boolean).slice(0, 8);
      return { canvases: cs, svgs, btns, menuGone: !document.querySelector("[data-testid=account-bar]") };
    });
    await page.screenshot({ path: OUT + "/game-" + back + "-" + label + ".png" });
    games[title] = info;
    // tillbaka till menyn
    await page.goto(URL_, { waitUntil: "networkidle" });
    await page.waitForSelector("[data-testid=account-bar]", { timeout: 15000 });
  }
  // gästsparning över omladdning
  await page.evaluate(() => { localStorage.setItem("fjaderflykt-rekord-v1", "42"); });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector("[data-testid=account-bar]");
  const persisted = await page.evaluate(() => ({ rekord: localStorage.getItem("fjaderflykt-rekord-v1"), meta: localStorage.getItem("spelportal-meta-v1") }));
  await page.getByText("Fjäderflykt", { exact: true }).first().click();
  await page.waitForTimeout(1200);
  const shownRecord = await page.evaluate(() => /rekord: 42/.test(document.body.innerText));
  await page.goto(URL_, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-testid=account-bar]");
  // modal
  await page.getByRole("button", { name: "Skapa konto" }).first().click();
  await page.waitForSelector("[data-testid=auth-modal]");
  const modalText = await page.textContent("[data-testid=auth-modal]");
  await page.getByRole("button", { name: "Logga in" }).last().click(); // flik
  await page.fill("#sp-email", "finns-inte-" + Date.now() + "@spelportal-test.se");
  await page.fill("#sp-pass", "fel-losenord-123");
  await page.locator("form button[type=submit]").click();
  await page.waitForSelector("[role=alert]", { timeout: 15000 });
  const loginMsg = await page.textContent("[role=alert]");
  await page.screenshot({ path: OUT + "/modal-" + label + ".png" });
  results.push({ label, status, pill1, games, persisted, shownRecord, modalHas: ["E-post", "Lösenord", "Spelarnamn"].map((w) => modalText.includes(w)), loginMsg, errors: errors.filter((e) => !/400 \(\)|status of 400/.test(e)), errors400: errors.filter((e) => /400/.test(e)).length, netFails });
  await ctx.close();
}
await run("mobile", { width: 390, height: 844 }, true);
await run("desktop", { width: 1280, height: 800 }, false);
await browser.close();
console.log(JSON.stringify(results, null, 1));
