import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const mk = async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "sv-SE" });
  const page = await ctx.newPage();
  await page.goto("https://wildlevel.github.io/spelportalen-sverige/", { waitUntil: "networkidle" });
  await page.getByText("Lyktdalen", { exact: true }).first().click();
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: /Börja äventyret|Fortsätt äventyret/ }).first().click();
  return page;
};
const A = await mk(), B = await mk();
await A.waitForTimeout(5000);
await B.getByTestId("lykt-chat-btn").click();
await B.getByTestId("lykt-chat-input").fill("Hej från spelare 2!");
await B.getByTestId("lykt-chat-send").click();
await A.waitForTimeout(1000);
console.log(JSON.stringify(await A.evaluate(() => [...document.querySelectorAll("[data-mp-bubble]")].map((d) => { const cs = getComputedStyle(d); return { t: d.textContent, style: d.getAttribute("style"), bg: cs.backgroundColor, color: cs.color, transform: cs.transform, z: cs.zIndex }; }))));
await browser.close(); process.exit(0);
