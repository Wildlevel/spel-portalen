import { chromium } from "playwright-core";
const URL_ = process.argv[2] || "http://localhost:4173/";
const SHOT = process.argv[3] || "/workspace/spelportal-web/verify/mp-local.png";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const mk = async (tag) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "sv-SE" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(tag + " pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(tag + " console: " + m.text()); });
  await page.goto(URL_, { waitUntil: "networkidle" });
  await page.getByText("Lyktdalen", { exact: true }).first().click();
  await page.waitForTimeout(2500);
  const b = page.getByRole("button", { name: /Börja äventyret|Fortsätt äventyret/ });
  await b.first().click();
  await page.waitForTimeout(1500);
  return { ctx, page, errors };
};
const A = await mk("A"), B = await mk("B");
const online = async (p) => (await p.getByTestId("lykt-online").innerText()).trim();
await A.page.waitForTimeout(3000);
const res = { onlineA: await online(A.page), onlineB: await online(B.page) };
const tags = async (p) => p.evaluate(() => [...document.querySelectorAll("div")].filter((d) => / · Nv \d+$/.test(d.textContent || "") && d.style.display !== "none" && d.children.length === 0).map((d) => d.textContent + "@" + d.style.transform));
res.tagsA_before = await tags(A.page);
res.tagsB_before = await tags(B.page);
await A.page.screenshot({ path: SHOT.replace(".png", "-before.png") });
// B chats
await B.page.getByTestId("lykt-chat-btn").click();
await B.page.getByTestId("lykt-chat-input").fill("Hej från spelare 2!");
await B.page.getByTestId("lykt-chat-send").click();
await B.page.waitForTimeout(800);
// B walks: tap ground somewhere
await B.page.touchscreen.tap(300, 520);
await B.page.waitForTimeout(1500);
const bubbles = async (p) => p.evaluate(() => [...document.querySelectorAll("div")].filter((d) => d.children.length === 0 && d.style.background.includes("255, 252, 244") && d.style.display !== "none").map((d) => d.textContent));
res.bubblesA = await bubbles(A.page);
res.unreadA = await A.page.getByTestId("lykt-chat-unread").count();
await A.page.screenshot({ path: SHOT });
await A.page.getByTestId("lykt-chat-btn").click();
await A.page.waitForTimeout(300);
res.chatA = await A.page.getByTestId("lykt-chat-list").innerText();
res.chatB = await B.page.getByTestId("lykt-chat-list").innerText();
res.tagsA_after = await tags(A.page);
await A.page.screenshot({ path: SHOT.replace(".png", "-chat.png") });
// A replies
await A.page.getByTestId("lykt-chat-input").fill("Hej! Välkommen till Lyktby");
await A.page.getByTestId("lykt-chat-send").click();
await A.page.waitForTimeout(1200);
res.chatB_after = await B.page.getByTestId("lykt-chat-list").innerText();
res.bubblesB = await bubbles(B.page);
// B leaves back to menu
await B.page.getByRole("button", { name: "‹ Spel" }).first().click();
await A.page.waitForTimeout(3000);
res.onlineA_afterBleft = await online(A.page);
res.chatA_after = await A.page.getByTestId("lykt-chat-list").innerText();
res.errors = [...A.errors, ...B.errors];
console.log(JSON.stringify(res, null, 1));
await browser.close();
