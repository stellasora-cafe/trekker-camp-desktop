// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from "nsh/test";
import type { DriveFile } from "../camp/types";
import { createSoundEngine, soundEvents, soundNames, soundSettings } from "./sound";

test("sound preferences restore Web defaults, silence and only the ID of a selected drive file", () => {
  expect(soundNames).toHaveLength(51);
  const prefs = soundSettings();
  expect(soundEvents.map(event => prefs.on[event].type)).toEqual([
    "syuilo/n-cea-4va", "syuilo/n-aec", "syuilo/n-ea", "syuilo/bubble2", "syuilo/waon",
  ]);
  expect(prefs.masterVolume).toBe(0.5);
  const restored = soundSettings({
    masterVolume: Infinity, notUseSound: "false", useSoundOnlyWhenActive: true,
    on: {
      note: { type: null, volume: 0 },
      reaction: { type: "_driveFile_", fileId: "mine", fileUrl: "https://invalid.example/secret", volume: 0.45 },
      notification: { type: "../../elsewhere", volume: 1.2 },
      noteMy: { type: "_driveFile_", fileId: "", volume: NaN },
    },
  });
  expect(restored.masterVolume).toBe(0.5);
  expect(restored.notUseSound).toBe(false);
  expect(restored.useSoundOnlyWhenActive).toBe(true);
  expect(restored.on.note).toEqual({ type: null, volume: 0 });
  expect(restored.on.reaction).toEqual({ type: "_driveFile_", fileId: "mine", volume: 0.45 });
  expect(restored.on.notification).toEqual(prefs.on.notification);
  expect(restored.on.noteMy).toEqual(prefs.on.noteMy);
  expect(restored.on.chatMessage).toEqual(prefs.on.chatMessage);
});

test("inactive, muted, zero volume and silent sounds never request an asset or a drive file", async () => {
  const prefs = soundSettings();
  let hidden = true;
  const requests: string[] = [];
  const engine = createSoundEngine({
    settings: () => prefs, hidden: () => hidden,
    asset: path => { requests.push(path); return ""; },
    file: async id => { requests.push(id); throw Error(); },
  });
  prefs.on.note = { type: "_driveFile_", fileId: "mine", volume: 1 };
  prefs.useSoundOnlyWhenActive = true;
  await engine.play("note");
  hidden = false;
  prefs.notUseSound = true;
  await engine.preview(prefs.on.note);
  prefs.notUseSound = false;
  prefs.masterVolume = 0;
  await engine.play("notification");
  prefs.masterVolume = 1;
  await engine.preview({ type: "aisha/1", volume: 0 });
  await engine.preview({ type: null, volume: 1 });
  expect(requests).toEqual([]);
  await engine.play("note");
  expect(requests).toEqual(["mine", "/client-assets/sounds/syuilo/n-aec.mp3"]);
  engine.reset();
  await engine.preview(prefs.on.note);
  expect(requests.at(-1)).toBe("mine");
});

test("a pending drive lookup cannot replay after logout or suppress another account's event", async () => {
  let finish!: (value: DriveFile) => void;
  const pending = new Promise<DriveFile>(resolve => { finish = resolve; });
  const paths: string[] = [];
  const prefs = soundSettings();
  prefs.on.noteMy = { type: "_driveFile_", fileId: "old", volume: 0.5 };
  const engine = createSoundEngine({
    settings: () => prefs, hidden: () => false, file: () => pending,
    asset: path => { paths.push(path); return ""; },
  });
  const old = engine.play("noteMy");
  await engine.play("notification");
  expect(paths).toHaveLength(0);
  engine.reset();
  await engine.play("chatMessage");
  finish({ id: "old", name: "old.mp3", type: "audio/mpeg", url: "/files/old", thumbnailUrl: null, isSensitive: false });
  await old;
  expect(paths).toEqual(["/client-assets/sounds/syuilo/waon.mp3"]);
});
