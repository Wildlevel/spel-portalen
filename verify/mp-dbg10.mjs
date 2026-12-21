import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "sv-SE" });
const A = await ctx.newPage();
await A.goto("https://wildlevel.github.io/spelportalen-sverige/", { waitUntil: "networkidle" });
await A.getByText("Lyktdalen", { exact: true }).first().click();
await A.waitForTimeout(2500);
await A.getByRole("button", { name: /Börja äventyret|Fortsätt äventyret/ }).first().click();
await A.waitForTimeout(3000);
await A.getByTestId("lykt-chat-btn").click();
await A.getByTestId("lykt-chat-input").fill("Hej från spelare 1!");
await A.getByTestId("lykt-chat-send").click();
const bubs = () => A.evaluate(() => [...document.querySelectorAll("[data-mp-bubble]")].map((d) => d.style.display + ":" + d.textContent + ":" + getComputedStyle(d).backgroundColor));
for (let i = 0; i < 4; i++) {
  await A.evaluate(() => { for (const d of document.querySelectorAll("[data-mp-bubble]")) if (d.textContent) d.style.setProperty("background", "red", "important"); });
  console.log(i, JSON.stringify(await bubs()));
  await A.screenshot({ path: "/workspace/spelportal-web/verify/mp-red" + i + ".png" });
  console.log(" shot", i, JSON.stringify(await bubs()));
}
await browser.close(); process.exit(0);
