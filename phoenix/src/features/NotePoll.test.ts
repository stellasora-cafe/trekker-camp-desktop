// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App, type StubResponse } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import type { Note } from "../camp";

function card(options: { multiple?: boolean; deadline?: number; cw?: string; remote?: boolean; empty?: boolean } = {}) {
  return post(80, {
    text: "下一站去哪？", cw: options.cw, user: options.remote ? { ...author, host: "remote.test" } : author,
    poll: {
      multiple: options.multiple ?? false, expiresAt: options.deadline ? new Date(options.deadline).toISOString() : null,
      choices: [
        { text: "山顶", votes: options.empty ? 0 : 1, isVoted: false },
        { text: "**溪边**", votes: options.empty ? 0 : 2, isVoted: false },
      ],
    },
  });
}

function voted(note: Note, index: number) {
  const poll = note.poll!;
  return { ...note, poll: { ...poll, choices: poll.choices.map((choice, i) =>
    index === i ? { ...choice, isVoted: true, votes: choice.votes + 1 } : choice) } };
}

async function feed(note: Note, options: {
  guest?: boolean; time?: number; reject?: StubResponse; latest?: Note;
} = {}) {
  let current = note;
  const app = await open("../../App.tsx", {
    ...launch({ height: 1350, routes: {
      "notes/local-timeline": { body: [note] }, "notes/timeline": { body: [note] },
      "notes/polls/vote": req => {
        if (options.reject) return options.reject;
        current = voted(current, JSON.parse(req.body!).choice);
        return { status: 204 };
      },
      "notes/show": () => ({ body: options.latest ?? current }),
    } }),
    clock: options.time ? { time: options.time } : undefined,
  });
  await app.waitFor("login");
  if (!options.guest) {
    await app.press("login");
    await app.waitFor("nav-compose");
  }
  await app.waitFor("note-n80");
  return app;
}

const votes = (app: App) => app.requests().filter(req => req.url.endsWith("/notes/polls/vote"));
const first = "poll-n80-choice-0";
const second = "poll-n80-choice-1";
const toggle = "poll-n80-results";
const confirm = "poll-n80-confirm";

test("headless NoteCard poll warning, preview, cancel and single vote with server readback", async () => {
  const app = await feed(card({ cw: "小剧透" }));
  expect(app.shows(first)).toBe(false);
  await app.press("cw-n80");
  await app.waitFor(first);
  expect(app.shows("**溪边**")).toBe(true);
  expect(app.shows("(1票)")).toBe(false);
  expect(app.accessibility(first)).toMatchObject({ role: "radio", checked: "false", disabled: false });
  await app.press(toggle);
  expect(app.shows("(1票)")).toBe(true);
  await app.press(toggle);
  expect(app.shows("(1票)")).toBe(false);
  await app.press(first);
  await app.waitFor("要投给 “山顶” 吗？");
  const ok = app.layout(confirm)!;
  const cancel = app.layout("poll-n80-cancel")!;
  expect(Math.abs(ok.x + cancel.x + cancel.width - 1440)).toBeLessThan(4);
  expect(Math.abs(ok.y - 705)).toBeLessThan(48);
  await app.press("poll-n80-cancel");
  expect(votes(app)).toHaveLength(0);
  await app.press(second);
  await app.press(confirm);
  await app.waitFor("已投票");
  expect(votes(app)).toHaveLength(1);
  expect(JSON.parse(votes(app)[0].body!)).toMatchObject({ noteId: "n80", choice: 1 });
  expect(app.requests().filter(req => req.url.endsWith("/notes/show"))).toHaveLength(1);
  expect(app.shows("(3票)")).toBe(true);
  expect(app.shows("总计4票 ·")).toBe(true);
  expect(app.accessibility(second)).toMatchObject({ checked: "true", disabled: true });
  expect(app.enabled(first)).toBe(false);
  expect(app.shows(toggle)).toBe(false);
  await app.press("cw-n80");
  expect(app.shows(first)).toBe(false);
});

test("headless NoteCard long poll stays out of the tree until both gates are open", async () => {
  const app = await feed({ ...card({ cw: "长篇" }), text: "旅".repeat(650) });
  await app.press("cw-n80");
  expect(app.shows(first)).toBe(false);
  await app.press("more-n80");
  await app.waitFor(first);
  await app.press("more-n80");
  expect(app.shows(first)).toBe(false);
  await app.press("cw-n80");
  expect(app.shows("more-n80")).toBe(false);
  expect(votes(app)).toHaveLength(0);
});

test("headless NoteCard multiple choice protects a saved vote and permits the next option", async () => {
  const app = await feed(voted(card({ multiple: true }), 0));
  expect(app.accessibility(first)).toMatchObject({ role: "checkbox", checked: "true", disabled: true });
  expect(app.enabled(second)).toBe(true);
  await app.press(second);
  await app.press(confirm);
  await app.waitFor("总计5票 ·");
  await app.waitFor(toggle);
  expect(votes(app)).toHaveLength(1);
  expect(app.enabled(second)).toBe(false);
  expect(app.shows("(3票)")).toBe(false);
  await app.press(toggle);
  expect(app.shows("(3票)")).toBe(true);
});

test("headless NoteCard guest poll prompts for login before showing confirmation", async () => {
  const app = await feed(card(), { guest: true });
  await app.press(first);
  await app.waitFor("nav-compose");
  expect(app.shows(confirm)).toBe(false);
  expect(votes(app)).toHaveLength(0);
  expect(app.requests().filter(req => req.url.endsWith("/client-auth/start"))).toHaveLength(1);
});

test("headless NoteCard expired zero-vote polls show results immediately", async () => {
  const app = await feed(card({ deadline: Date.now() - 10000, empty: true }));
  expect(app.shows("已截止")).toBe(true);
  expect(app.count("(0票)")).toBe(2);
  expect(app.enabled(first)).toBe(false);
  expect(app.shows(toggle)).toBe(false);
  expect(votes(app)).toHaveLength(0);
});

test("headless NoteCard read-only polls have no local controls", async () => {
  const app = await feed(card({ remote: true }));
  expect(app.shows("(1票)")).toBe(true);
  expect(app.enabled(first)).toBe(false);
  expect(app.shows(toggle)).toBe(false);
  expect(votes(app)).toHaveLength(0);
});

test("headless NoteCard expiry closes a pending confirmation without submitting", async () => {
  const now = Date.now();
  const app = await feed(card({ deadline: now + 45_000 }), { time: now });
  expect(app.texts().join("\n")).toContain("秒后截止");
  await app.press(first);
  await app.waitFor(confirm);
  await app.clock!.fastForward(60000);
  await app.waitFor("已截止");
  expect(app.shows(confirm)).toBe(false);
  expect(app.enabled(first)).toBe(false);
  expect(votes(app)).toHaveLength(0);
});

test("headless NoteCard reconciles another device's vote without a second submission", async () => {
  const note = card();
  const app = await feed(note, {
    reject: { status: 400, body: { error: { code: "ALREADY_VOTED" } } }, latest: voted(note, 1),
  });
  await app.press(first);
  await app.press(confirm);
  await app.waitFor("你已投过票。");
  await app.waitFor("已投票");
  expect(votes(app)).toHaveLength(1);
  expect(app.accessibility(second)).toMatchObject({ checked: "true", disabled: true });
  expect(app.accessibility(first)).toMatchObject({ checked: "false", disabled: true });
});
