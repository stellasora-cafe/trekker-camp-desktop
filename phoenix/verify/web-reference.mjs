// SPDX-License-Identifier: Apache-2.0
// Run with the local test site provisioned for site.mjs. All requests stay in the fixture.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { icon, layoutPosts, trends, visitors, wordmark } from "./layout-posts.mjs";

const lab = resolve(fileURLToPath(new URL("../../artifacts/phoenix/", import.meta.url)));
const base = "http://localhost:3000";
const site = readFileSync(join(lab, "site/.config/default.yml"), "utf8");
assert(site.includes("db: camp_phoenix") && site.includes(base));
const { camp_azusa } = JSON.parse(readFileSync(join(lab, "test-users.json"), "utf8"));
const account = await (await fetch(base + "/api/i", {
  method: "POST", redirect: "error", headers: {
    "X-Camp-Client": "web-v1", "Content-Type": "application/json", Authorization: "Bearer " + camp_azusa.token,
  }, body: "{}",
})).json();
assert.equal(account.id, camp_azusa.id);
const { feed, featured, account: display } = layoutPosts(base);
const viewer = { ...account, name: display.name, username: display.username, avatarUrl: display.avatarUrl,
  avatarDecorations: [], hasUnreadNotification: true, unreadNotificationsCount: 1 };
const { chromium } = createRequire(join(lab, "site/packages/frontend/package.json"))("@playwright/test");
const output = join(lab, "web-layout-" + Date.now());
mkdirSync(output);
console.log(output);
const browser = await chromium.launch({ headless: true });
const geometry = [];
try {
  for (const [width, height] of [[1440, 900], [900, 640]]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1,
      locale: "zh-CN", colorScheme: "light", serviceWorkers: "block" });
    let matching = 0, guest = true;
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (["data:", "blob:"].includes(url.protocol)) return route.continue();
      if (url.origin !== base) return route.abort();
      if (/^\/api\/(?:client\/)?charts\/active-users$/.test(url.pathname)) return route.fulfill({ json: { read: visitors } });
      if (/^\/api\/(?:client\/)?hashtags\/trend$/.test(url.pathname)) return route.fulfill({ json: trends });
      if (url.pathname === "/url") return route.fulfill({ json: {} });
      if (guest && /^\/api\/(?:client\/)?meta$/.test(url.pathname)) {
        return route.fetch().then(async response => route.fulfill({ json: { ...await response.json(), disableRegistration: true } }));
      }
      if (/^\/api\/(?:client\/)?notes\/featured$/.test(url.pathname)) return route.fulfill({ json: featured });
      if (/^\/api\/(?:client\/)?stats$/.test(url.pathname)) return route.fulfill({ json: { originalUsersCount: 4, originalNotesCount: 80 } });
      if (!guest && url.pathname === "/api/i") return route.fulfill({ json: viewer });
      if (/^\/api\/(?:client\/)?i\/notifications(?:-grouped)?$/.test(url.pathname)) {
        const query = route.request().postDataJSON() ?? {};
        return route.fulfill({ json: query.untilId || query.sinceId ? [] : [
          { id: "alert", type: "reply", note: feed[0], user: display, createdAt: feed[0].createdAt },
        ] });
      }
      if (url.pathname === wordmark) return route.fulfill({ path: fileURLToPath(new URL("../src/ui/branding/wordmark-light-v1.png", import.meta.url)) });
      if (url.pathname === icon || url.pathname.startsWith("/avatar/@traveller")) return route.fulfill({ path: fileURLToPath(new URL("../src/ui/branding/app-icon-192-v1.png", import.meta.url)) });
      if (/^\/api\/(?:client\/)?notes\/(?:local-|hybrid-)?timeline$/.test(url.pathname)) {
        matching++;
        return route.fulfill({ json: feed });
      }
      return route.continue();
    });
    const welcome = await context.newPage();
    await welcome.goto(base);
    await welcome.getByTestId("signin").waitFor({ timeout: 12000 });
    await welcome.evaluate(() => document.fonts.ready);
    await welcome.waitForTimeout(1100);
    const landing = { login: await welcome.getByTestId("signin").boundingBox(), signup: await welcome.getByTestId("signup").boundingBox() };
    await welcome.screenshot({ path: join(output, "guest-" + width + ".png") });
    if (width === 1440) {
      landing.featured = await welcome.evaluate(() => {
        const warning = [...document.querySelectorAll("._panel")].find(el =>
          el.getBoundingClientRect().left >= 876 && el.textContent.includes("新剧情感想"));
        const strip = warning?.parentElement?.parentElement;
        if (!strip) return [];
        return [...strip.children].map(row => {
          const box = row.querySelector("._panel").getBoundingClientRect();
          return { x: box.x, width: box.width, height: box.height };
        });
      });
      assert.equal(landing.featured.length, featured.length, "Missing public featured cards");
      await welcome.waitForTimeout(650);
      await welcome.screenshot({ path: join(output, "featured-" + width + ".png") });
    }
    const chartIndex = await welcome.waitForFunction(() => {
      const index = Array.from(document.querySelectorAll("canvas")).findIndex(c =>
        c.clientWidth > 300 && Math.abs(c.clientWidth / c.clientHeight - 2.5) < 0.02);
      return index < 0 ? null : { index };
    }, undefined, { timeout: 8000 });
    const activity = welcome.locator("canvas").nth((await chartIndex.jsonValue()).index);
    await activity.evaluate(el => el.scrollIntoView({ block: "start", behavior: "instant" }));
    await welcome.waitForTimeout(700);
    landing.chart = await activity.boundingBox();
    assert(landing.chart?.width > 300 && landing.chart.height > 100, "Visitor chart is missing");
    await welcome.screenshot({ path: join(output, "visitors-" + width + ".png") });
    await welcome.close();
    guest = false;
    matching = 0;
    const page = await context.newPage();
    let incoming;
    await page.routeWebSocket("ws://localhost:3000/**", socket => {
      socket.onMessage(message => {
        if (message === "ping") return socket.send("pong");
        const { type, body } = JSON.parse(message);
        if (type === "connect" && /^(home|local|hybrid)Timeline$/.test(body.channel)) {
          incoming = note => socket.send(JSON.stringify({ type: "channel", body: { id: body.id, type: "note", body: note } }));
        }
      });
    });
    await page.addInitScript(profile => {
      if (location.origin === "http://localhost:3000") localStorage.setItem("account", JSON.stringify(profile));
    }, { ...viewer, token: camp_azusa.token });
    await page.goto(base);
    await page.waitForTimeout(1500);
    for (const text of ["一会再说", "OK", "以后再说", "稍后再说", "好", "好"]) {
      const button = page.getByText(text, { exact: true }).first();
      if (await button.isVisible()) {
        await button.click({ timeout: 1600 }).catch(() => {});
        await page.waitForTimeout(500);
      }
    }
    const notes = page.locator("article").filter({ hasText: "星野" });
    await notes.first().waitFor({ timeout: 10000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1200);
    const cards = await notes.evaluateAll(items => items.map(note => {
      const box = node => {
        if (!node) return null;
        const { x, y, width, height } = node.getBoundingClientRect();
        return [x, y, width, height].map(x => Math.round(x * 100) / 100);
      };
      const media = [...note.querySelectorAll("[data-marker]")].map(el => {
        const file = el.getAttribute("data-marker").split(":").at(-1);
        const tile = el.parentElement.parentElement;
        return { file, tile: box(tile), image: box(el), gallery: box(tile.parentElement) };
      });
      return { media, sheet: box(note.parentElement), avatar: box(note.firstElementChild), header: box(note.querySelector("header")),
        actions: box(note.querySelector(":scope > * > footer")), preview: box(note.querySelector("a[href^='https://camp.stellasora.cafe/'] > article")), font: getComputedStyle(note).fontFamily.split(",")[0] };
    }));
    assert(matching && cards.length >= 3, "Cannot identify shared feed");
    console.log({ width, matches: matching, first: cards[0], second: cards[1] });
    let chart;
    if (width === 1440) {
      const first = page.locator(".mkw-trends").getByText("#" + trends[0].tag, { exact: true }).first();
      await first.waitFor({ timeout: 6000 });
      chart = await first.locator("../..").locator("svg").first().boundingBox();
      assert(chart && chart.width > 0);
    }
    await page.screenshot({ path: join(output, "feed-" + width + ".png") });
    const button = page.getByTestId("open-post-form").first();
    const compose = await button.boundingBox();
    if (await button.isVisible()) await button.click();
    else await page.keyboard.press("n");
    const editor = page.getByTestId("post-form-text").last();
    await editor.fill("星がきれいですね。旅人，晚上好！🌙");
    await page.waitForTimeout(750);
    const dialog = await editor.evaluate(el => {
      let parent = el.parentElement;
      while (parent && parent.getBoundingClientRect().width <= 520) {
        const { x, y, width, height } = parent.getBoundingClientRect();
        if (height >= 250 && width === 520) return { x, y, width, height };
        parent = parent.parentElement;
      }
      return null;
    });
    geometry.push({ width, height, landing, compose, dialog, chart, editor: await editor.boundingBox(), cards });
    await page.screenshot({ path: join(output, "compose-" + width + ".png") });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    const photo = page.locator('[data-marker$=":demo760"]').first();
    await photo.evaluate(el => el.scrollIntoView({ block: "center", inline: "start", behavior: "instant" }));
    await page.waitForTimeout(700);
    const carousel = await photo.boundingBox();
    assert(carousel && carousel.width > 0 && carousel.height > 0);
    geometry.at(-1).carousel = carousel;
    await page.screenshot({ path: join(output, "carousel-" + width + ".png") });
    await photo.click({ timeout: 3000 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(output, "photo-" + width + ".png") });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    assert(incoming, "Timeline channel missing");
    await photo.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    incoming({ ...feed[0], id: "n81", createdAt: new Date().toISOString(), text: "营地的新消息" });
    const notice = page.locator("button:has(.ti-circle-arrow-up)").filter({ hasText: "新帖子" }).first();
    await notice.waitFor({ timeout: 5000 });
    await page.waitForTimeout(350);
    const newNotes = await notice.boundingBox();
    assert(newNotes && Math.abs(newNotes.x + newNotes.width / 2 - cards[0].sheet[0] - cards[0].sheet[2] / 2) < 1);
    geometry.at(-1).newNotes = newNotes;
    await page.screenshot({ path: join(output, "new-notes-" + width + ".png") });
    await context.close();
  }
  writeFileSync(join(output, "layout.json"), JSON.stringify(geometry, null, 2) + "\n");
} finally { await browser.close(); }
