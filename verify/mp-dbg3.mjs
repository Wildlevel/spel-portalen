import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const mk = async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "sv-SE" });
  const page = await ctx.newPage();
  await page.goto("http://localhost:4180/", { waitUntil: "networkidle" });
  await page.getByText("Lyktdalen", { exact: true }).first().click();
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: /Börja äventyret|Fortsätt äventyret/ }).first().click();
  await page.waitForTimeout(1500);
  return page;
};
const A = await mk(), B = await mk();
await A.waitForTimeout(3000);
const st = () => A.evaluate(() => [...document.querySelectorAll("[data-mp-bubble]")].map((d) => d.style.display + ":" + d.textContent).join(" | "));
await B.getByTestId("lykt-chat-btn").click();
await B.getByTestId("lykt-chat-input").fill("Hej från spelare 2!");
await B.getByTestId("lykt-chat-send").click();
const t0 = Date.now();
for (let i = 0; i < 8; i++) { console.log("before tap", Date.now() - t0, await st()); await A.waitForTimeout(300); }
await B.getByRole("button", { name: "Stäng chatten" }).click();
console.log("closed", Date.now() - t0, await st());
await B.touchscreen.tap(300, 600);
for (let i = 0; i < 12; i++) { console.log("after tap", Date.now() - t0, await st()); await A.waitForTimeout(300); }
await browser.close(); process.exit(0);
