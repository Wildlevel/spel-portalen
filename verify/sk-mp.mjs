import { chromium } from "playwright-core";
const URL_ = process.argv[2];
const SHOT = process.argv[3];
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const res = {};
const seed = (inv) => {
  const h = (s) => { let x = 0x811c9dc5; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 0x01000193); } return (x >>> 0).toString(36); };
  const o = JSON.parse(localStorage.getItem("skordegarden-v1"));
  const d = o.d; Object.assign(d.inv, inv);
  localStorage.setItem("skordegarden-v1", JSON.stringify({ d, h: h("sk0rd:" + JSON.stringify(d)) }));
  return d.inv;
};
const inv = (p) => p.evaluate(() => { const o = JSON.parse(localStorage.getItem("skordegarden-v1")); return { tra: o.d.inv.tra || 0, sten: o.d.inv.sten || 0 }; });
const openSk = async (p) => { await p.getByText("Skördegården", { exact: true }).first().click(); await p.waitForSelector("[data-testid=sg-online]", { timeout: 15000 }); await p.waitForTimeout(1200); };
const back = async (p) => { await p.getByRole("button", { name: "‹ Spel" }).first().click(); await p.waitForTimeout(800); };
const mk = async (tag, name) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "sv-SE" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(tag + " pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(tag + " console: " + m.text()); });
  const resp = await page.goto(URL_, { waitUntil: "networkidle" });
  await page.evaluate((n) => localStorage.setItem("skordegarden-mp-namn", n), name);
  await openSk(page); await back(page);
  await page.evaluate(seed, { tra: 10, sten: 10 });
  await openSk(page);
  return { ctx, page, errors, status: resp.status() };
};
const online = async (p) => (await p.getByTestId("sg-online").innerText()).replace(/\s+/g, " ").trim();
// screen point of a nature object (tile base), given camera
const naturePts = (p, kind, cam = { x: 0, y: 186, z: 0.9 }) => p.evaluate(([kind, cam]) => {
  const o = JSON.parse(localStorage.getItem("skordegarden-v1")).d;
  const r = document.querySelector("canvas").getBoundingClientRect();
  const out = [];
  for (const q of o.objs) {
    if (q.k !== kind) continue;
    const wx = (q.x - q.y) * 32, wy = (q.x + q.y + 1) * 16 - 8;
    const sx = r.left + r.width / 2 + (wx - cam.x) * cam.z, sy = r.top + r.height / 2 + (wy - cam.y) * cam.z;
    out.push({ id: q.id, x: q.x, y: q.y, wx, wy, sx, sy, vis: sx > 70 && sx < r.right - 60 && sy > r.top + 200 && sy < r.bottom - 60 && !(sx < 230 && sy > r.bottom - 130) && !(sx > 290 && sy > r.bottom - 80) });
  }
  return out.sort((a, b) => a.sy - b.sy);
}, [kind, cam]);
const natureState = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("skordegarden-v1")).d.objs.filter((q) => q.k === "skogstrad" || q.k === "stenblock").map((q) => q.id + ":" + q.x + "," + q.y).sort().join(" "));
const panTo = async (p, wx, wy) => {
  // drag the map so world point (wx, wy) ends up at the canvas centre; returns resulting camera
  const cam = { x: 0, y: 186, z: 0.9 };
  for (let i = 0; i < 12; i++) {
    let dx = (cam.x - wx) * cam.z, dy = (cam.y - wy) * cam.z;
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) break;
    dx = Math.max(-140, Math.min(140, dx)); dy = Math.max(-140, Math.min(140, dy));
    await p.mouse.move(195, 420); await p.mouse.down(); await p.mouse.move(195 + dx, 420 + dy, { steps: 8 }); await p.mouse.up();
    await p.waitForTimeout(120);
    cam.x -= dx / cam.z; cam.y -= dy / cam.z;
  }
  return cam;
};
const objPos = (p, id) => p.evaluate((id) => { const q = JSON.parse(localStorage.getItem("skordegarden-v1")).d.objs.find((e) => e.id === id); return q ? q.x + "," + q.y : "gone"; }, id);

const A = await mk("A", "Anna"), B = await mk("B", "Bertil");
res.status = [A.status, B.status];
res.sw = await A.page.evaluate(async () => { const r = await Promise.race([navigator.serviceWorker.ready.then((x) => x.scope), new Promise((ok) => setTimeout(() => ok("timeout"), 10000))]); return r; });
res.manifestLink = await A.page.evaluate(() => document.querySelector("link[rel=manifest]")?.href);
for (let i = 0; i < 30; i++) { if ((await online(A.page)).includes("2 online") && (await online(B.page)).includes("2 online")) break; await A.page.waitForTimeout(500); }
res.onlineA = await online(A.page); res.onlineB = await online(B.page);

// 1) Flytta: trees and rocks must not move
const nat0 = await natureState(A.page);
await A.page.getByRole("button", { name: "Flytta", exact: true }).first().click();
await A.page.waitForTimeout(400);
const flytta = [];
const tryTap = async (t, kind) => {
  await A.page.touchscreen.tap(t.sx, t.sy);
  await A.page.waitForTimeout(350);
  const placing = await A.page.getByText("Tryck eller dra för att välja plats").count();
  const toast = await A.page.getByText("Träd och stenar kan inte flyttas – hugg ner dem istället!").count();
  flytta.push({ kind, id: t.id, tile: t.x + "," + t.y, placeModeOpened: placing > 0, toastShown: toast > 0 });
  if (placing) await A.page.getByRole("button", { name: "✕" }).click().catch(() => undefined);
};
const tree = (await naturePts(A.page, "skogstrad")).find((q) => q.vis);
await tryTap(tree, "skogstrad");
// pan in Flytta mode to the nearest rock and tap it
const rocks0 = await naturePts(A.page, "stenblock");
const treesAll = await naturePts(A.page, "skogstrad");
const clear = (r) => !treesAll.some((q) => q.x >= r.x && q.y >= r.y && q.x - r.x <= 2 && q.y - r.y <= 2);
const rock0 = rocks0.filter(clear).sort((a, b) => Math.hypot(a.wx, a.wy - 186) - Math.hypot(b.wx, b.wy - 186))[0];
if (rock0) { const cam = await panTo(A.page, rock0.wx, rock0.wy - 40); const rk = (await naturePts(A.page, "stenblock", cam)).find((q) => q.id === rock0.id); await tryTap(rk, "stenblock"); await A.page.screenshot({ path: SHOT.replace(".png", "-flytta-sten.png") }); }
await A.page.getByTitle("Hem").click(); await A.page.waitForTimeout(300);
res.flytta = flytta;
res.natureUnchangedAfterFlytta = (await natureState(A.page)) === nat0;
await A.page.getByRole("button", { name: "Klar", exact: true }).first().click();
await A.page.getByTitle("Hem").click();
await A.page.waitForTimeout(400);
// 2) normal mode: chop a tree until it disappears
{
  const t = (await naturePts(A.page, "skogstrad")).find((q) => q.vis);
  const i0 = await inv(A.page);
  const cnt = () => A.page.evaluate(() => JSON.parse(localStorage.getItem("skordegarden-v1")).d.objs.filter((q) => q.k === "skogstrad").length);
  const c0 = await cnt();
  await A.page.touchscreen.tap(t.sx, t.sy);
  let gone = false;
  for (let i = 0; i < 40 && !gone; i++) { await A.page.waitForTimeout(500); gone = (await cnt()) < c0; }
  const i1 = await inv(A.page);
  res.chop = { treesBefore: c0, treesAfter: await cnt(), treeGone: gone, traBefore: i0.tra, traAfter: i1.tra };
}
// 3) chat + bubble
await A.page.getByTestId("sg-chat-btn").click();
await A.page.getByTestId("sg-chat-input").fill("Hej Bertil, vill du byta?");
await A.page.getByTestId("sg-chat-send").click();
await A.page.getByRole("button", { name: "Stäng chatten" }).click();
await A.page.waitForTimeout(300);
res.bubbleA = await A.page.evaluate(() => { const b = document.querySelector("[data-testid=sg-bubble]"); return b && b.style.display !== "none" ? b.textContent + " @ " + b.style.transform : "hidden"; });
await B.page.waitForSelector("[data-testid=sg-chat-unread]", { timeout: 10000 }).catch(() => null);
res.unreadB = await B.page.getByTestId("sg-chat-unread").innerText().catch(() => "none");
await B.page.getByTestId("sg-chat-btn").click();
res.chatB = (await B.page.getByTestId("sg-chat-list").innerText()).split("\n").slice(-3);
await B.page.getByRole("button", { name: "Stäng chatten" }).click();
// 4) direct trade: A gives 2 tra for 1 sten
const a0 = await inv(A.page), b0 = await inv(B.page);
await A.page.getByTestId("sg-trade-btn").click();
await A.page.getByTestId("sg-peer").first().click();
await A.page.getByTestId("sg-give-item").selectOption("tra");
await A.page.getByTestId("sg-give-qty").fill("2");
await A.page.getByTestId("sg-want-item").selectOption("sten");
await A.page.getByTestId("sg-want-qty").fill("1");
await A.page.getByTestId("sg-send-offer").click();
await B.page.waitForSelector("[data-testid=sg-trade-badge]", { timeout: 10000 });
res.tradeBadgeB = await B.page.getByTestId("sg-trade-badge").innerText();
await B.page.getByTestId("sg-trade-btn").click();
res.incomingB = await B.page.getByTestId("sg-incoming").first().innerText();
await B.page.screenshot({ path: SHOT.replace(".png", "-inkommande.png") });
await B.page.getByTestId("sg-accept").first().click();
let a1, b1;
for (let i = 0; i < 20; i++) { await B.page.waitForTimeout(400); a1 = await inv(A.page); b1 = await inv(B.page); if (a1.sten !== a0.sten && b1.tra !== b0.tra) break; }
res.trade = { A: { tra: a1.tra - a0.tra, sten: a1.sten - a0.sten }, B: { tra: b1.tra - b0.tra, sten: b1.sten - b0.sten }, a0, a1, b0, b1 };
res.toastB = await B.page.getByText(/Byte klart!/).first().innerText().catch(() => "none");
res.toastA = await A.page.getByText(/Byte klart!/).first().innerText().catch(() => "none");
// 5) board: B posts "Ger 1 Sten -> Söker 1 Trä", A takes it
await B.page.getByTestId("sg-trade-tab-1").click();
await B.page.getByTestId("sg-give-item").selectOption("sten");
await B.page.getByTestId("sg-give-qty").fill("1");
await B.page.getByTestId("sg-want-item").selectOption("tra");
await B.page.getByTestId("sg-want-qty").fill("1");
await B.page.getByTestId("sg-post-offer").click();
await A.page.getByTestId("sg-trade-tab-1").click();
await A.page.waitForSelector("[data-testid=sg-take]", { timeout: 10000 });
res.listingA = await A.page.getByTestId("sg-listing").first().innerText();
await A.page.getByTestId("sg-take").first().click();
let a2, b2;
for (let i = 0; i < 20; i++) { await A.page.waitForTimeout(400); a2 = await inv(A.page); b2 = await inv(B.page); if (a2.sten !== a1.sten && b2.tra !== b1.tra) break; }
res.board = { A: { tra: a2.tra - a1.tra, sten: a2.sten - a1.sten }, B: { tra: b2.tra - b1.tra, sten: b2.sten - b1.sten } };
await A.page.getByRole("button", { name: "Stäng handel" }).click();
await B.page.getByRole("button", { name: "Stäng handel" }).click();
// UI pills reflect values
res.pillsA = await A.page.evaluate(() => document.body.innerText.slice(0, 80).replace(/\n/g, " "));
// final screenshot: A says thanks (bubble over Bonden) with online pill visible
await A.page.getByTestId("sg-chat-btn").click();
await A.page.getByTestId("sg-chat-input").fill("Tack för bytet! 🤝");
await A.page.getByTestId("sg-chat-send").click();
await A.page.getByRole("button", { name: "Stäng chatten" }).click();
await A.page.waitForTimeout(600);
await A.page.screenshot({ path: SHOT });
// overlap check of MP buttons with top bar / tab bar
res.layout = await A.page.evaluate(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(); const on = q("[data-testid=sg-online]"), ch = q("[data-testid=sg-chat-btn]"), cv = document.querySelector("canvas").getBoundingClientRect(); return { onlineTop: on.top, chatBottom: ch.bottom, canvasTop: cv.top, canvasBottom: cv.bottom }; });
res.errors = [...A.errors, ...B.errors];
console.log(JSON.stringify(res, null, 1));
await browser.close(); process.exit(0);
