// SPDX-License-Identifier: Apache-2.0

import { expect, open, test } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import { interfaceSettings, type DeckColumn } from "../app/interface";
import { LOCAL } from "../app/resources";
import type { Note } from "../camp/types";
import { normalizeSoundChoice, type SoundChoice } from "../platform/sound";
import { watchDeckFeed } from "./DeckFeed";

test("Deck restores silent defaults and strips URLs from active and inactive profile sounds", () => {
  const choice = { type: "_driveFile_" as const, fileId: "bell", volume: 0.45, fileUrl: LOCAL + "/files/private" };
  const columns: DeckColumn[] = [{ id: "one", type: "tl", width: 330, soundSetting: choice }];
  const restored = interfaceSettings({ columns, profiles: [{ name: "two", columns }] });
  const safe = { type: "_driveFile_", fileId: "bell", volume: 0.45 };
  expect(restored.columns[0].soundSetting).toEqual(safe);
  expect(restored.profiles[0].columns[0].soundSetting).toEqual(safe);
  expect(normalizeSoundChoice()).toEqual({ type: null, volume: 1 });
  expect(normalizeSoundChoice({ type: "../outside" })).toEqual({ type: null, volume: 1 });
});

test("only tl-column passes its current sound to an accepted live event, never an old or silent item", () => {
  for (const type of ["tl", "list", "antenna", "channel", "roleTimeline"] as const) {
    const column: DeckColumn = { id: "network", type, target: type === "tl" ? "home" : "selected", width: 330 };
    const played: SoundChoice[] = [];
    let receive!: (note: Note) => void;
    let removed = false;
    const stop = watchDeckFeed({
      watchFeed(kind, target, callback) {
        expect(kind).toBe(type === "tl" ? "home" : type === "roleTimeline" ? "role" : type);
        expect(target).toBe(type === "tl" ? "" : "selected");
        receive = callback;
        return () => { removed = true; };
      },
      sound: {
        async play(event) { if (typeof event !== "string") played.push(event); return true; },
        preview: async () => true, reset() {},
      },
    }, () => column, note => note.id !== "n80");
    receive(post(79));
    column.soundSetting = { type: "aisha/2", volume: 0.6 };
    receive(post(80));
    expect(played).toHaveLength(0);
    receive(post(81));
    column.soundSetting = { type: null, volume: 1 };
    receive(post(82));
    expect(played).toEqual(type === "tl" ? [{ type: "aisha/2", volume: 0.6 }] : []);
    stop?.();
    expect(removed).toBe(true);
  }
});

test("Deck opens the Web sound form for its five sources, previews without saving and keeps HTTP loads quiet", async () => {
  const key = JSON.stringify(["phoenix", LOCAL, "desktop", author.id]);
  const columns: DeckColumn[] = (["tl", "list", "antenna", "channel", "roleTimeline", "clip"] as const).map(type =>
    ({ id: type, type, target: type === "tl" ? "local" : "source", width: 220 }));
  columns[0].soundSetting = { type: "_driveFile_", fileId: "bell", volume: 0.5 };
  const file = { id: "bell", name: "铃声.mp3", type: "audio/mpeg", url: LOCAL + "/files/bell", thumbnailUrl: null, isSensitive: false };
  const options = launch({ width: 1760, height: 920, routes: {
    "drive/files/show": { body: file },
    "notes/local-timeline": { body: [post(81)] }, "notes/user-list-timeline": { body: [] },
    "antennas/notes": { body: [] }, "channels/timeline": { body: [] }, "roles/notes": { body: [] }, "clips/notes": { body: [] },
  } });
  const initial = JSON.stringify({ ui: { ui: "deck", columns } });
  const app = await open("../../App.tsx", { ...options, reducedMotion: true, storage: { ...options.storage, [key]: initial } });
  const saved = (): DeckColumn[] => JSON.parse(app.storage()[key]!).ui.columns;
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("deck-tl-note-n81");
  expect(app.audio()).toHaveLength(0);
  expect(app.requests().filter(r => r.url.endsWith("/drive/files/show"))).toHaveLength(0);
  for (const column of columns) {
    const id = "deck-sound-" + column.id;
    await app.press("deck-menu-" + column.id);
    if (column.type === "clip") {
      expect(app.shows(id)).toBe(false);
      break;
    }
    await app.press(id);
    await app.waitFor(id + "-dialog");
    if (column.type === "tl") {
      await app.waitFor(file.name);
      await app.press(id + "-listen");
      await app.waitUntil(() => app.audio().some(c => c.command === "resume" && c.src === file.url));
      expect(app.audio().find(c => c.command === "open")?.volume).toBe(0.25);
    }
    if (column.type === "list") {
      await app.press(id + "-save");
      await app.waitUntil(() => saved()[1].soundSetting?.type === null);
      expect(saved()[1].soundSetting).toEqual({ type: null, volume: 1 });
    } else {
      await app.press(id + "-close");
    }
    await app.waitUntil(() => !app.shows(id + "-dialog"));
  }
  expect(saved()[0].soundSetting).toEqual(columns[0].soundSetting);
  expect(saved()[2].soundSetting).toBeUndefined();
});
