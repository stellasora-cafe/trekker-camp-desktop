// SPDX-License-Identifier: Apache-2.0
// ime.ps1 copies this test and generates ime-host.tsx outside the source project.
import { expect, open, test } from "nsh/test";
import { launch } from "../tests/fixtures";

test("Windows IME composition in the Phoenix App.tsx composer", async () => {
  const app = await open("./ime-host.tsx", { ...launch(), reducedMotion: true });
  await app.waitUntil(() => app.shows("login") || app.shows("nav-compose"));
  if (app.shows("login")) await app.press("login");
  await app.waitFor("note-n80");
  await app.press("nav-compose");
  await app.waitFor("post-text");
  const posts = () => app.requests().filter(req => req.url.endsWith("/notes/create"));
  let sent = 0;
  const disabled = () => app.accessibility("post-send")?.disabled;
  const record = (step: string) => {
    const requests = posts().length;
    const sample = { step, value: app.value("post-text"), disabled: disabled(), requests, newRequests: requests - sent };
    console.log("IME-STATE", JSON.stringify(sample));
    expect(sample.newRequests).toBe(0);
    return sample;
  };
  const key = async (name: string) => {
    await app.keyboard.press(name);
    await app.wait(200);
  };
  // The composition starts after a surrogate pair and an ASCII glyph.
  const prefix = "🌙A";
  const seed = async () => {
    await app.clear("post-text");
    await app.type("post-text", prefix);
    expect(record("ready")).toMatchObject({ value: prefix, disabled: false });
  };

  await seed();
  await key("F6");
  try {
    // Ask only this window's TSF documents. A text service can decline all keys
    // in a background window. Its result is reported separately from the IMM test.
    for (const focus of ["Alt+1", "Alt+2"]) {
      await key(focus);
      try {
        await key("Alt+N");
        await key("Alt+I");
        await key("Alt+D");
        record("tsf-preedit");
        await key("Alt+S");
        record("tsf-space");
      } finally {
        await key("Alt+R");
      }
    }
    await seed();
    await key("F7");
    await app.waitUntil(() => disabled() === true);
    await key("Alt+O");
    expect(record("pinyin")).toMatchObject({ value: prefix + "ni", disabled: true });
    await key("F8");
    await key("F9");
    record("pinyin-conversion");

    await seed();
    await key("F10");
    await app.waitUntil(() => disabled() === true);
    await key("Alt+O");
    expect(record("cjk")).toMatchObject({ value: prefix + "你あ별", disabled: true });
    await app.screenshot("ime-preedit.png");
    await key("Ctrl+Enter");
    expect(record("ctrl-during-composition")).toMatchObject({ value: prefix + "你あ별", disabled: true });
    await key("Enter");
    expect(record("enter-during-composition").value).toBe(prefix + "你あ별");
    if (disabled()) await key("Alt+C");
    await app.waitUntil(() => disabled() === false);
    await key("Alt+O");
    expect(record("committed")).toMatchObject({ value: prefix + "你あ별", disabled: false });
    await app.screenshot("ime-confirmed.png");
  } finally {
    await key("Alt+X");
  }

  await key("Enter");
  expect(record("newline").value).toBe(prefix + "你あ별\n");
  await app.type("post-text", "完");
  expect(record("before-send").value).toBe(prefix + "你あ별\n完");
  await key("Ctrl+Enter");
  await app.waitUntil(() => posts().length > 0);
  expect(posts()).toHaveLength(1);
  expect(JSON.parse(posts()[0].body!).text).toBe(prefix + "你あ별\n完");
  console.log("IME-SENT one exact request");
  sent++;
  await app.waitUntil(() => !app.shows("post-text"));
  await app.press("nav-compose");
  await app.waitFor("post-text");
  await seed();
  await key("F6");
  try {
    // This path uses the Windows Pinyin conversion provider and the same
    // native IMM composition. It does not select from a third-party IME UI.
    await key("Alt+1");
    await key("Alt+R");
    await key("F7");
    await app.waitUntil(() => disabled() === true);
    await key("Alt+G");
    expect(record("windows-pinyin")).toMatchObject({ value: prefix + "ni", disabled: true });
    await key("Ctrl+Enter");
    expect(record("windows-candidates-guarded")).toMatchObject({ value: prefix + "ni", disabled: true });
    await key("Alt+P");
    await app.waitUntil(() => app.value("post-text") === prefix + "尼");
    await key("Alt+O");
    expect(record("windows-choice")).toMatchObject({ value: prefix + "尼", disabled: true });
    await app.screenshot("ime-windows-choice.png");
    await key("Ctrl+Enter");
    expect(record("windows-choice-guarded")).toMatchObject({ value: prefix + "尼", disabled: true });
    await key("Alt+C");
    await app.waitUntil(() => disabled() === false);
    await key("Alt+O");
    expect(record("windows-confirmed")).toMatchObject({ value: prefix + "尼", disabled: false });
    await app.screenshot("ime-windows-confirmed.png");
  } finally {
    await key("Alt+X");
  }
  await key("Ctrl+Enter");
  await app.waitUntil(() => posts().length > sent);
  expect(posts()).toHaveLength(sent + 1);
  expect(JSON.parse(posts()[sent].body!).text).toBe(prefix + "尼");
  console.log("IME-SENT Windows candidate one exact request");
  await app.press("nav-settings");
  await app.press("logout");
  await app.waitFor("login");
}, 120000);
