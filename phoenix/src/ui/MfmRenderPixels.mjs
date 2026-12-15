// SPDX-License-Identifier: Apache-2.0
// Read-only comparison of the Windows screenshots from MfmRenderBench.mjs.
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const site = resolve(process.env.CAMP_BENCH_SITE ||
  fileURLToPath(new URL("../../../artifacts/phoenix/site", import.meta.url)));
const sharp = createRequire(join(site, "packages/backend/package.json"))("sharp");
const directory = process.argv[2];
assert.ok(directory, "Pass the render-* result directory");
const log = readFileSync(join(directory, "windows.log"), "utf8");
function bounds(name) {
  const line = log.split(/\r?\n/).find(value => value.includes(name + " "));
  if (line) return JSON.parse(line.slice(line.indexOf(name + " ") + name.length + 1));
}
async function pixels(name, width, height) {
  const file = join(directory, name + ".png");
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const scale = info.width / width;
  assert.equal(info.channels, 4);
  assert.ok(Math.abs(info.height - height * scale) <= 1, name + " has an unexpected aspect ratio");
  return { data, width: info.width, height: info.height, scale };
}

function cardRegions(frame) {
  const boxes = bounds("MFM_BOUNDS");
  if (!boxes) {
    // The 14 pt run saved no bounds. Its original regions use 150% scale.
    assert.equal(frame.scale, 1.5);
    return {
      ruby: [312, 217, 211, 45],
      emoji: [551, 226, 24, 34],
      motion: [596, 212, 108, 56],
      gif: [322, 290, 720, 395],
    };
  }
  const { ruby, emoji, gif } = boxes;
  function rect(x, y, width, height) {
    return [x, y, width, height].map(point => Math.round(frame.scale * point));
  }
  return {
    ruby: rect(ruby.x, ruby.y, emoji.x - ruby.x - 4, ruby.height),
    emoji: rect(emoji.x + 3, emoji.y + 3, emoji.width - 6, emoji.height - 6),
    motion: rect(emoji.x + emoji.width + 2, emoji.y - 8, emoji.width * 2.6, emoji.height + 12),
    gif: rect(gif.x + 8, gif.y + 8, gif.width - 16, gif.height - 16),
  };
}

// Compare all frames with the first. The same GIF frame can recur in one pair.
const first = await pixels("continuous-1", 900, 640);
const regions = cardRegions(first);
const rows = [];
for (const frame of [2, 3]) {
  const next = await pixels("continuous-" + frame, 900, 640);
  assert.equal(next.width, first.width);
  for (const [name, [x, y, width, height]] of Object.entries(regions)) {
    assert.ok(width > 0 && height > 0 && x >= 0 && y >= 0 && x + width <= first.width && y + height <= first.height,
      name + " is outside the visible viewport");
    let changed = 0;
    let strong = 0;
    let ink = 0;
    for (let r = y; r < y + height; r++) {
      for (let c = x; c < x + width; c++) {
        const i = 4 * (r * first.width + c);
        const delta = Math.abs(first.data[i] - next.data[i]) + Math.abs(first.data[i + 1] - next.data[i + 1]) +
          Math.abs(first.data[i + 2] - next.data[i + 2]);
        if (delta) changed++;
        if (delta > 30) strong++;
        if (Math.min(first.data[i], first.data[i + 1], first.data[i + 2]) < 235) ink++;
      }
    }
    rows.push({ name, frame, pixels: width * height, ink, changed, strong });
  }
}
console.table(rows);
writeFileSync(join(directory, "continuous-pixels.json"), JSON.stringify({ regions, rows }, null, 2) + "\n");
assert.ok(rows.every(row => row.ink > 0), "Empty reference region");
for (const name of ["ruby", "emoji"]) {
  assert.ok(rows.filter(row => row.name === name).every(row => row.changed === 0), name + " moved");
}
for (const name of ["motion", "gif"]) {
  assert.ok(rows.some(row => row.name === name && row.strong > 0), "No motion detected in " + name);
}

// The controlled test spaces births at 500 ms and alternates vertical placement.
// At 2,750 ms the new pink star appears below the first one's retired position.
const text = bounds("MFM_SPARKLE_BOUNDS");
if (text || existsSync(join(directory, "sparkle-0.png"))) {
  assert.ok(text?.width && text.height, "Missing sparkle text bounds");
  const samples = [];
  const sequence = [
    [0, "00000"], [250, "10000"], [750, "11000"], [1250, "11100"],
    [1750, "11110"], [2250, "01111"], [2750, "10111"], ["off", "00000"],
  ];
  for (const [ms, expected] of sequence) {
    const image = await pixels("sparkle-" + ms, 480, 280);
    const { data, width, scale } = image;
    const counts = [0, 0, 0, 0, 0];
    let pinkY = 0;
    let pink = 0;
    let cyan = 0;
    let yellow = 0;
    for (let y = 0; y < (text.y + text.height + 14) * scale; y++) {
      for (let x = 0; x < width; x++) {
        const i = 4 * (y * width + x);
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (r > 240 && g < 40 && b < 175) {
          pink++;
          pinkY += y / scale;
        } else if (r < 45 && g > 232 && b > 232) {
          cyan++;
        } else if (r > 225 && g > 198 && b < 40) {
          yellow++;
        } else continue;
        const col = Math.floor(5 * (x / scale - text.x) / text.width);
        if (col >= 0 && col < counts.length) counts[col]++;
      }
    }
    const places = counts.map(n => Number(n > 0)).join("");
    const meanY = pink ? +((pinkY / pink - text.y) / text.height).toFixed(3) : null;
    samples.push({ ms, places, pink, cyan, yellow, meanY });
    assert.equal(places, expected, "Unexpected sparkle positions at " + ms + " ms");
    assert.equal(pink > 0, expected[0] === "1");
    assert.equal(cyan > 0, expected[1] === "1");
    assert.equal(yellow > 0, expected.slice(2).includes("1"));
    if (pink) assert.ok(Math.abs(meanY - (ms === 2750 ? 0.75 : 0.25)) < 0.08);
  }
  console.table(samples);
  writeFileSync(join(directory, "sparkle-pixels.json"), JSON.stringify({ text, samples }, null, 2) + "\n");
}
