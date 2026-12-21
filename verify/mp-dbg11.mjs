import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "sv-SE" });
const A = await ctx.newPage();
await A.goto("https://wildlevel.github.io/spelportalen-sverige/", { waitUntil: "networkidle" });
await A.getByText("Lyktdalen", { exact: true }).first().click();
await A.waitForTimeout(2500);
await A.getByRole("button", { name: /Börja äventyret|Fortsätt äventyret/ }).first().click();
await A.waitForTimeout(3000);
let t = Date.now(); await A.screenshot({ path: "/tmp/s1.png" }); console.log("shot ms", Date.now() - t);
const fps = await A.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res(n / 3); }; requestAnimationFrame(f); }));
console.log("fps", fps);
await A.getByTestId("lykt-chat-btn").click();
await A.getByTestId("lykt-chat-input").fill("Hej från spelare 1!");
await A.getByTestId("lykt-chat-send").click();
const bubs = () => A.evaluate(() => [...document.querySelectorAll("[data-mp-bubble]")].map((d) => d.style.display + ":" + d.textContent));
t = Date.now();
for (let i = 0; i < 10; i++) { console.log(Date.now() - t, JSON.stringify(await bubs())); await new Promise((r) => setTimeout(r, 500)); }
await browser.close(); process.exit(0);
