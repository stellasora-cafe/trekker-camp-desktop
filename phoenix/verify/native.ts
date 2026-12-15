// SPDX-License-Identifier: Apache-2.0
// Export as a *.test.ts in the verification copy. A real platform draws the screenshots.
import { expect, open, test } from "nsh/test";
import { launch, newNotesLayout, noticeLayout, post } from "../tests/fixtures";
import { LOCAL } from "../src/app/resources";

const capture = true;

for (const [width, height] of [[1440, 900], [900, 640]]) {
  test("desktop client reading, nested MFM, CJK preview and navigation " + width, async () => {
    const data = launch({ width, height, routes: {
      "notes/local-timeline": { body: [
        post(80, { text: "$[ruby 星塔 ほし] · **旅人** $[fg.color=09a6ad $[bounce.speed=2s 今日も元気！]]\n#营地日常 @traveller 🌙" }),
        post(79, { text: "今晚一起看星星吧！\n> 日落以后沿着溪流继续向前。\n\n[营地](https://camp.stellasora.cafe/)" }),
        post(78, { text: "收起内容", cw: "新剧情感想" }), post(77), post(76), post(75), post(74),
      ] },
    } });
    const live = new URL(LOCAL).origin === "http://127.0.0.1:30287";
    const app = await open("../App.tsx", live ? { ...data, network: "live" } : data);
    await app.setViewport(width, height);
    if (live) {
      await app.waitFor("retry");
      console.log("PHOENIX-ERROR", JSON.stringify(noticeLayout(app, "notice-error", width)));
      await app.press("retry");
    }
    await app.waitFor("login");
    if (capture) {
      if (live) {
        await app.waitFor("guest-timeline");
        if (width === 1440) {
          await app.waitFor("guest-cw-featured2");
          // Stop the intro as soon as the target is visible. Native screen
          // capture can otherwise take longer than a card stays on screen.
          await app.hover("guest-featured-featured2");
          const warning = "guest-featured-featured2";
          const folded = app.layout(warning)!.height;
          await app.press("guest-cw-featured2");
          await app.waitUntil(() => app.layout(warning)!.height > folded);
          await app.press("guest-cw-featured2");
          await app.waitUntil(() => app.layout(warning)!.height === folded);
          await app.press("guest-media-featuredemo770");
          await app.waitFor("photo-featuredemo770");
          await app.wait(350);
          await app.press("photo-close");
          await app.waitUntil(() => !app.shows("photo-dialog"));
          await app.hover("login");
          // Returning focus from the photo can reveal the selected card. Start
          // both captures and the round-trip scroll at the dashboard origin.
          await app.scroll("guest-scroll", -1200);
          await app.waitUntil(() => Math.abs(app.layout("guest-dashboard")!.y - 132) < 1);
        } else expect(app.shows("guest-featured")).toBe(false);
        console.log("PHOENIX-WELCOME", JSON.stringify({ width, login: app.layout("login"), signup: app.layout("register"),
          timeline: app.layout("guest-timeline"), stats: app.layout("guest-stats"), marquee: app.layout("guest-featured") }));
      }
      await app.wait(1100);
      await app.screenshot("guest-" + width + ".png");
      if (live && width === 1440) {
        await app.wait(650);
        await app.screenshot("featured-" + width + ".png");
        await app.waitUntil(() => !!app.storage()["layout.featured12"]);
        const stats = app.storage();
        const offset = app.layout("guest-featured")!.x;
        const cards = Array.from({ length: 13 }, (_, i) => {
          const card = JSON.parse(stats["layout.featured" + i]);
          return { ...card, x: card.x + offset };
        });
        console.log("PHOENIX-FEATURED", JSON.stringify({ width, cards }));
      }
      if (live) {
        const loginY = app.layout("login")!.y;
        await app.scroll("guest-scroll", 1200);
        await app.waitFor("guest-chart");
        await app.waitUntil(() => app.layout("guest-chart")!.y + app.layout("guest-chart")!.height <= height);
        await app.wait(650);
        console.log("PHOENIX-VISITORS", JSON.stringify({ width, chart: app.layout("guest-chart") }));
        await app.screenshot("visitors-" + width + ".png");
        await app.scroll("guest-scroll", -1200);
        await app.waitUntil(() => Math.abs(app.layout("login")!.y - loginY) < 1);
      }
    }
    await app.press("login");
    await app.waitFor("note-n80");
    await app.waitFor("preview-n79-0");
    if (width === 1440) {
      await app.waitFor("widget-alert-note-n80");
      if (live) await app.waitFor("trend-露营日记");
    }
    if (capture) {
      await app.wait(800);
      await app.screenshot("feed-" + width + ".png");
      const ids = ["nav-local", "nav-compose", "note-n80", "note-n79", "note-n78", "preview-n79-0", "reply-n80"];
      if (width === 1440) ids.push("widget-alert-note-n80", "widget-alert-reply-n80");
      console.log("PHOENIX-LAYOUT", JSON.stringify({ width, cards: ids.map(id => ({ id, ...app.layout(id) })) }));
    }
    await app.wait(350);
    if (capture) await app.screenshot("motion-" + width + ".png");
    if (capture) {
      await app.setColorScheme("dark");
      await app.wait(450);
      await app.screenshot("dark-" + width + ".png");
      await app.setColorScheme("light");
    }
    if (width === 900) {
      await app.press("nav-widgets");
      await app.waitFor("widget-inbox");
      await app.waitFor("widget-alert-note-n80");
      if (capture) await app.screenshot("widgets-" + width + ".png");
      await app.press("widgets-close");
    }
    if (live) {
      // Keep the first three reading cards at the same anchors as the Web,
      // then exercise actual list scrolling and the horizontal attachment row.
      const media = [];
      for (const [n, distance, count] of [[77, 565, 1], [76, 462, 5], [75, 386, 1]]) {
        await app.scroll("timeline", distance);
        const selector = "media-demo" + n;
        await app.waitFor(selector + "0");
        await app.wait(450);
        const shell = app.layout("note-n" + n)!;
        const tiles = Array.from({ length: count }, (_, i) => ({ file: "demo" + n + i, ...app.layout(selector + i) }));
        media.push({ shell, tiles });
        if (n !== 76) continue;
        await app.screenshot("carousel-" + width + ".png");
        await app.press("gallery-next-demo760");
        await app.waitFor("gallery-prev-demo760");
        await app.wait(450);
        expect(app.layout("media-demo761")!.x < tiles[1].x!).toBe(true);
        await app.press("gallery-prev-demo760");
        await app.waitUntil(() => !app.shows("gallery-prev-demo760"));
        await app.press("media-demo760");
        await app.waitFor("photo-demo760");
        await app.wait(400);
        await app.screenshot("photo-" + width + ".png");
        await app.press("photo-demo760");
        await app.waitFor("还原图片");
        await app.wait(250);
        await app.screenshot("zoom-" + width + ".png");
        await app.press("photo-next");
        await app.waitFor("photo-demo761");
        await app.wait(400);
        await app.waitFor("放大图片");
        await app.press("photo-next");
        await app.waitFor("photo-reveal");
        await app.wait(400);
        expect(app.shows("photo-demo762")).toBe(false);
        expect(app.shows("photo-menu")).toBe(false);
        await app.screenshot("masked-" + width + ".png");
        await app.press("photo-reveal");
        await app.waitFor("photo-demo762");
        await app.keyboard.press("ArrowLeft");
        await app.waitFor("photo-demo761");
        await app.wait(400);
        await app.press("photo-close");
        await app.waitUntil(() => !app.shows("photo-dialog"));
      }
      console.log("PHOENIX-MEDIA", JSON.stringify({ width, media }));
      await app.press("nav-local");
      await app.waitFor("note-n80");
      await app.wait(500);
    }
    await app.press("note-n80");
    await app.waitFor("明天出发！");
    if (capture) await app.screenshot("detail-" + width + ".png");
    await app.press("back");
    await app.waitFor("note-n80");
    await app.press("nav-compose");
    const first = "星がきれいですね。旅人，晚上好！🌙";
    await app.type("post-text", first);
    expect(app.value("post-text")).toBe(first);
    if (capture) {
      await app.screenshot("compose-" + width + ".png");
      console.log("PHOENIX-COMPOSE", JSON.stringify({ width, dialog: app.layout("post-dialog"), input: app.layout("post-text") }));
    }
    if (capture && live && data.platform === "windows" && width === 1440) {
      // Exercise the RichEdit memory-font path without changing the
      // original submission. Include joined, toned and text-style glyphs.
      const extra = "\nA🌙中💖文❤️单💡字💪🏼星👨‍👩‍👧‍👦尾\n漢字👍あ😁Z🦋🌸💛©️©☕🎉☀️📌!";
      await app.type("post-text", extra);
      expect(app.value("post-text")).toBe(first + extra);
      await app.screenshot("compose-emoji.png");
      await app.keyboard.press("Control+a");
      await app.screenshot("compose-selection.png");
      await app.keyboard.press("ArrowRight");
      await app.keyboard.press("Backspace");
      expect(app.value("post-text")).toBe(first + extra.slice(0, -1));
      await app.setColorScheme("dark");
      await app.wait(350);
      await app.keyboard.press("Control+a");
      const long = "🌙中文ABCあ🌸🤸‍♀️☀️".repeat(118) + "结束✨";
      await app.paste("post-text", { text: long });
      expect(app.value("post-text")).toBe(long);
      await app.screenshot("compose-wrapped.png");
      await app.setColorScheme("light");
      await app.keyboard.press("Control+a");
      await app.paste("post-text", { text: first });
      expect(app.value("post-text")).toBe(first);
    }
    await app.press("post-close");
    await app.press("nav-compose");
    expect(app.value("post-text")).toBe(first);
    await app.press("post-send");
    await app.waitFor("note-n82");
    expect(app.shows("已发帖")).toBe(false);
    if (live) {
      await app.press("nav-compose");
      await app.type("post-text", "校验回执 · 確認");
      await app.press("post-send");
      await app.waitFor("note-n83", { timeout: 20000 });
      await app.waitUntil(() => !app.shows("post-dialog"));
      await app.waitFor("note-n84", { timeout: 15000 });
      await app.wait(750);
      expect(app.shows("new-notes")).toBe(false);
      expect(Math.abs(app.layout("note-n84")!.y - app.layout("timeline")!.y - 24) < 2).toBe(true);
      for (const id of ["notice-message", "notice-error", "post-feedback", "waiting-dialog", "desktop-status"]) {
        expect(app.shows(id)).toBe(false);
      }
      if (capture) await app.screenshot("after-send-" + width + ".png");
      await app.waitFor("发帖前错过的消息");
      await app.waitUntil(() => {
        const boxes = [84, 83, 82, 81].map(n => app.layout("note-n" + n));
        return boxes.every((box, i) => !!box && (i === 0 || box.y > boxes[i - 1]!.y));
      });
      await app.press("nav-compose");
      expect(app.value("post-text")).toBe("");
      await app.press("post-close");
      expect(app.shows("notice-message")).toBe(false);
      await app.scroll("timeline", 65);
      await app.wait(450);
      await app.press("note-menu-n83");
      await app.waitFor("新帖子");
      await app.keyboard.press("Escape");
      await app.waitUntil(() => !app.shows("clip-n83"));
      if (app.shows("dismiss")) await app.press("dismiss");
      await app.wait(350);
      console.log("PHOENIX-NEW-NOTES", JSON.stringify({ width, count: 36, ...newNotesLayout(app) }));
      if (capture) await app.screenshot("new-notes-" + width + ".png");
      await app.press("new-notes");
      await app.waitFor("note-n120");
      await app.waitUntil(() => !app.shows("new-notes"));
      await app.waitUntil(() => Math.abs((app.layout("note-n120")?.y ?? -1) - app.layout("timeline")!.y - 24) < 2);
      await app.wait(750);
      await app.press("renote-n120");
      await app.waitFor("renote-send-n120");
      await app.press("renote-send-n120");
      await app.waitFor("已转发。");
      await app.wait(350);
      console.log("PHOENIX-TOAST", JSON.stringify(noticeLayout(app, "notice-message", width)));
      if (capture) await app.screenshot("notice-" + width + ".png");
      await app.keyboard.press(data.platform === "macos" ? "Meta+k" : "Control+k");
      await app.waitFor("search-input");
      await app.press("search-user");
      await app.type("search-input", "traveller");
      await app.press("search-submit");
      await app.waitFor("discovery-user-camper");
      if (capture) await app.screenshot("search-" + width + ".png");
      await app.press("discovery-user-camper");
      await app.waitFor("profile-card");
      await app.waitFor("discovery-note-n80");
      if (capture) await app.screenshot("profile-" + width + ".png");
      await app.keyboard.press("Alt+ArrowLeft");
      await app.waitFor("discovery-user-camper");
      await app.press("nav-drive");
      await app.waitFor("drive-media-demo770");
      await app.press("drive-select");
      await app.press("drive-mark-demo770");
      await app.waitFor("drive-move");
      if (capture) await app.screenshot("drive-" + width + ".png");
    }
    await app.press("nav-notifications");
    await app.waitFor("mark-read");
    await app.waitFor("inbox-alert-note-n80");
    await app.press("nav-settings");
    await app.waitFor("logout");
    const initialFonts = live && app.storage()["layout.misans"];
    await app.press("logout");
    await app.waitFor("login");
    if (live) {
      await app.waitFor("旅人营地 · 资源已更新", { timeout: 18000 });
      if (initialFonts) {
        await app.waitUntil(() => app.storage()["layout.misans"] !== initialFonts, { timeout: 20000 });
        const updated = app.storage()["layout.misans"];
        console.log("PHOENIX-FONT-REFRESH " + initialFonts + " -> " + updated);
      }
      await app.wait(450);
      await app.screenshot("hot-" + width + ".png");
    }
  }, 240000);
}
