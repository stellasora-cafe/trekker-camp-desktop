// SPDX-License-Identifier: Apache-2.0
// Copy to NotePollVisual.test.ts in an isolated copy before testing a native target.
import { expect, open, test } from "nsh/test";
import { launch, post } from "../../tests/fixtures";

test("Windows NoteCard poll preview, confirmation and committed result", async () => {
  const poll = {
    multiple: false, expiresAt: new Date(Date.now() + 93000000).toISOString(),
    choices: [
      { text: "山巅日落", votes: 12, isVoted: false },
      { text: "林间营火 🌙", votes: 17, isVoted: false },
      { text: "海边露营", votes: 6, isVoted: false },
    ],
  };
  const note = post(80, { text: "周末的营地活动，你最想去哪里？", poll });
  const long = post(79, { text: "下一站，我们去看看营地的晨雾和晚霞。".repeat(32), poll });
  const after = { ...note, poll: { ...poll, choices: poll.choices.map((choice, i) =>
    i === 1 ? { ...choice, votes: choice.votes + 1, isVoted: true } : choice) } };
  const app = await open("../../App.tsx", launch({
    width: 900, height: 640, routes: {
      "notes/timeline": { body: [note, long] }, "notes/local-timeline": { body: [note, long] },
      "notes/show": { body: after }, "notes/polls/vote": { status: 204 },
    },
  }));
  await app.setViewport(900, 640);
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("nav-compose");
  await app.waitFor("poll-n80-results");
  await app.waitFor("cw-n79");
  expect(app.shows("poll-n79-choice-0")).toBe(false);
  await app.screenshot("../poll-hidden.png");
  await app.press("poll-n80-results");
  await app.waitFor("(17票)");
  await app.screenshot("../poll-preview.png");
  await app.press("poll-n80-choice-1");
  await app.waitFor("poll-n80-confirm");
  await app.screenshot("../poll-confirm.png");
  const ok = app.layout("poll-n80-confirm")!;
  const cancel = app.layout("poll-n80-cancel")!;
  expect(Math.abs(ok.x + cancel.x + cancel.width - 900)).toBeLessThan(4);
  expect(Math.abs(ok.y - 350)).toBeLessThan(48);
  await app.press("poll-n80-confirm");
  await app.waitFor("已投票");
  await app.waitFor("(18票)");
  await app.screenshot("../poll-voted.png");
  const votes = app.requests().filter(req => req.url.endsWith("/notes/polls/vote"));
  expect(votes).toHaveLength(1);
  expect(JSON.parse(votes[0].body!)).toMatchObject({ noteId: "n80", choice: 1 });
  await app.press("nav-settings");
  await app.press("logout");
  await app.waitFor("login");
}, 90000);
