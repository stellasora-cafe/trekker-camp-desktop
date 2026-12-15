// SPDX-License-Identifier: Apache-2.0
import { expect, open, test, type App } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import { webTitle, zenUrl } from "../app/web";
import { isWordMuted } from "../ui/wordMute";

const entry = "../../App.tsx";
const requests = (app: App, path: string) => app.requests().filter(r => r.url.endsWith("/api/client/" + path));
async function login(app: App) {
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
}

test("games keep the native index and run the selected page inside the desktop client", async () => {
  const app = await open(entry, launch({ width: 900, height: 640 }));
  await login(app);
  await app.press("nav-more");
  await app.press("nav-games");
  await app.waitFor("game-bubble-game");
  await app.press("game-reversi");
  await app.waitFor("web-page");
  expect(app.openedUrls()).toHaveLength(1);
  await app.press("back");
  await app.waitFor("game-reversi");
  expect(app.shows("game-reversi")).toBe(true);
  expect(webTitle("/@traveller/pages/journal/winter")).toBe("页面");
  expect(webTitle("/reversi/g/ab90")).toBe("Reversi");
  expect(webTitle("/settings/security")).toBe(undefined);
  expect(webTitle("//example.com/reversi")).toBe(undefined);
  const url = new URL(zenUrl("https://camp.stellasora.cafe", "/pages/new?title=草稿#editor"));
  expect(url.searchParams.get("title")).toBe("草稿");
  expect(url.searchParams.has("zen")).toBe(true);
  expect(url.hash).toBe("#editor");
});

test("notification filter, mentions and specified notes keep separate rows and leave the widget intact", async () => {
  const app = await open(entry, launch({ routes: {
    "notes/mentions": req => {
      const { visibility, limit } = JSON.parse(req.body!);
      if (limit !== 10) throw Error("Unexpected mention page size");
      return { body: [visibility === "specified" ? post(92, { visibility }) : post(91)] };
    },
    "i/notifications-grouped": req => {
      const { excludeTypes } = JSON.parse(req.body!);
      return { body: excludeTypes
        ? [{ id: "f", type: "reply", note: post(90), createdAt: post(90).createdAt }]
        : [{ id: "n", type: "mention", note: post(88), createdAt: post(88).createdAt }] };
    },
  } }));
  await login(app);
  await app.press("nav-notifications");
  await app.waitFor("inbox-n-note-n88");
  await app.press("inbox-filter");
  await app.press("inbox-type-reply");
  await app.waitFor("inbox-f-note-n90");
  expect(app.shows("widget-n-note-n88")).toBe(true);
  expect(app.shows("inbox-n-note-n88")).toBe(false);
  const filter = JSON.parse(requests(app, "i/notifications-grouped").at(-1)!.body!).excludeTypes;
  expect(filter).toHaveLength(19);
  expect(filter.includes("reply")).toBe(false);
  await app.press("inbox-mentions");
  await app.waitFor("inbox-n91-note-n91");
  expect(app.shows("mark-read")).toBe(false);
  await app.press("inbox-direct");
  await app.waitFor("inbox-n92-note-n92");
  await app.press("inbox-all");
  await app.waitFor("inbox-f-note-n90");
  await app.press("inbox-filter");
  await app.press("inbox-clear");
  await app.waitFor("inbox-n-note-n88");
  expect(requests(app, "notifications/mark-all-as-read")).toHaveLength(0);
});

test("word mute matches CW and body together, restarts global regexes and ignores the author's posts", () => {
  const user = { ...author, mutedWords: [["", "雪", "山"], [""], "/SUN/gi", "/[/i"] };
  const first = post(1, { userId: "other", cw: "雪", text: "山" });
  const second = post(2, { userId: "other", text: "Sun" });
  expect(isWordMuted(first, user)).toBe(true);
  expect(isWordMuted(second, user)).toBe(true);
  expect(isWordMuted(second, user)).toBe(true);
  expect(isWordMuted({ ...first, cw: null }, user)).toBe(false);
  expect(isWordMuted({ ...second, userId: author.id }, user)).toBe(false);
});
