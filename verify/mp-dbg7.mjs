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
await A.waitForTimeout(800);
console.log(JSON.stringify(await A.evaluate(() => [...document.querySelectorAll("[data-mp-bubble]")].map((d) => {
  const chain = []; let e = d; while (e && e !== document.body) { const cs = getComputedStyle(e); chain.push({ tag: e.tagName, z: cs.zIndex, pos: cs.position, op: cs.opacity, disp: cs.display, ov: cs.overflow, tf: cs.transform, filter: cs.filter, iso: cs.isolation }); e = e.parentElement; }
  const cv = document.querySelector("canvas"); const cc = getComputedStyle(cv);
  return { t: d.textContent, rect: d.getBoundingClientRect().toJSON(), chain, canvas: { z: cc.zIndex, pos: cc.position }, kids: [...d.parentElement.children].map((c) => c.tagName + (c.hasAttribute("data-mp-bubble") ? "[bub]" : "") + (c.hasAttribute("data-mp-tag") ? "[tag]" : "") + ":" + c.style.display) };
}))));
await browser.close(); process.exit(0);
