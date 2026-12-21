import { chromium } from "playwright-core";
const URL_ = process.argv[2];
const SB = "https://iwiwtoxnfyzezwlfolxt.supabase.co", KEY = "sb_publishable_mp0z38XAW_qh3KrOJB75Lg_GvVjApI9";
const A = ["verifiering-a@spelportal-test.invalid", "TestLosen-A-91"], B = ["verifiering-b@spelportal-test.invalid", "TestLosen-B-92"];
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const out = {};
const errs = [];
async function newPage() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  await p.goto(URL_, { waitUntil: "networkidle" });
  await p.waitForSelector("[data-testid=account-bar]");
  return { ctx, p };
}
async function login(p, [e, pw]) {
  await p.getByRole("button", { name: "Logga in" }).first().click();
  await p.fill("#sp-email", e); await p.fill("#sp-pass", pw);
  await p.locator("form button[type=submit]").click();
  await p.waitForFunction(() => /Sparat på konto/.test(document.querySelector("[data-testid=sync-pill]")?.textContent || ""), null, { timeout: 20000 });
}
const tok = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("spelportal-auth")).access_token);
async function rest(token, path, init = {}) {
  const r = await fetch(SB + "/rest/v1/" + path, { ...init, headers: { apikey: KEY, Authorization: "Bearer " + (token || KEY), "Content-Type": "application/json", ...(init.headers || {}) } });
  return { status: r.status, body: (await r.text()).slice(0, 300) };
}
// 1) gäst på enhet 1 spelar: rekord + öppna Skördegården så den skapar sin sparning
const d1 = await newPage();
await d1.p.evaluate(() => { localStorage.setItem("fjaderflykt-rekord-v1", "77"); localStorage.setItem("ravstigen-upplast-v2", "5"); localStorage.setItem("ravstigen-rekord-v1", "1234"); });
await d1.p.getByText("Lyktdalen", { exact: true }).first().click();
await d1.p.waitForTimeout(1500);
const startBtn = d1.p.getByRole("button", { name: /Börja äventyret|Fortsätt/ }).first();
if (await startBtn.count()) { await startBtn.click(); await d1.p.waitForTimeout(4000); }
await d1.p.getByRole("button", { name: /Spel/ }).first().click();
await d1.p.waitForTimeout(500);
await d1.p.getByText("Skördegården", { exact: true }).first().click();
await d1.p.waitForTimeout(2000);
await d1.p.getByRole("button", { name: /Spel/ }).first().click();
await d1.p.waitForSelector("[data-testid=account-bar]");
out.guestKeys = await d1.p.evaluate(() => ["fjaderflykt-rekord-v1","ravstigen-upplast-v2","ravstigen-rekord-v1","lyktdalen-v1","skordegarden-v1"].map((k) => k + "=" + (localStorage.getItem(k) || "").length));
// 2) logga in som A -> laddas upp
await login(d1.p, A);
await d1.p.waitForTimeout(2500);
out.pillA = await d1.p.textContent("[data-testid=sync-pill]");
const tA = await tok(d1.p);
out.rowsA = await rest(tA, "game_saves?select=game_id,updated_at");
// Ändra rekord medan inloggad -> debounce-sparning
await d1.p.evaluate(() => localStorage.setItem("fjaderflykt-rekord-v1", "88"));
await d1.p.evaluate(() => localStorage.setItem("skordegarden-v1", JSON.stringify({ syntetiskt: "sk-test-" + Date.now() })));
await d1.p.waitForTimeout(3500);
out.rekordInCloud = await rest(tA, "game_saves?select=save_data->keys->>fjaderflykt-rekord-v1&game_id=eq.fjaderflykt");
// 3) ny enhet loggar in som A -> hämtas
const d2 = await newPage();
await login(d2.p, A);
out.device2 = await d2.p.evaluate(() => ["fjaderflykt-rekord-v1","ravstigen-upplast-v2","ravstigen-rekord-v1","lyktdalen-v1","skordegarden-v1"].map((k) => k + "=" + (localStorage.getItem(k) || "").length + ":" + (localStorage.getItem(k) || "").slice(0, 12)));
await d2.p.getByText("Fjäderflykt", { exact: true }).first().click();
await d2.p.waitForTimeout(1200);
out.device2ShowsRecord = await d2.p.evaluate(() => /Ditt rekord: 88/.test(document.body.innerText));
// 4) RLS: B ser inte A:s rader och kan inte skriva åt A
const d3 = await newPage();
await login(d3.p, B);
const tB = await tok(d3.p);
out.rlsB_select = await rest(tB, "game_saves?select=user_id,game_id");
const aId = JSON.parse(Buffer.from(tA.split(".")[1], "base64url").toString()).sub;
out.rlsB_writeAsA = await rest(tB, "game_saves", { method: "POST", body: JSON.stringify({ user_id: aId, game_id: "fjaderflykt", save_data: { hack: 1 } }), headers: { Prefer: "resolution=merge-duplicates,return=minimal" } });
out.rlsB_updateA = await rest(tB, "game_saves?user_id=eq." + aId, { method: "PATCH", body: JSON.stringify({ save_data: { hack: 1 } }), headers: { Prefer: "return=representation" } });
out.rlsB_deleteA = await rest(tB, "game_saves?user_id=eq." + aId, { method: "DELETE", headers: { Prefer: "return=representation" } });
out.anonSelect = await rest(null, "game_saves?select=*");
// 5) logga ut -> gäst-läge, lokalt ligger kvar
await d1.p.getByRole("button", { name: "Logga ut" }).click();
await d1.p.waitForFunction(() => /Sparat lokalt/.test(document.querySelector("[data-testid=sync-pill]")?.textContent || ""), null, { timeout: 15000 });
out.afterLogout = await d1.p.evaluate(() => localStorage.getItem("fjaderflykt-rekord-v1"));
out.errors = errs;
await browser.close();
console.log(JSON.stringify(out, null, 1));
