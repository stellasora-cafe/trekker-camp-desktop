// SPDX-License-Identifier: Apache-2.0
// Compare measured logical geometry and actual pixels. Raw screenshots stay in the ignored verification directories.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import assert from "node:assert/strict";

const [run, web, log] = process.argv.slice(2).map(p => resolve(p));
const lab = fileURLToPath(new URL("../../artifacts/phoenix/", import.meta.url));
const sharp = createRequire(join(lab, "site/packages/backend/package.json"))("sharp");
const read = (dir, file) => JSON.parse(readFileSync(join(dir, file), "utf8"));
const reference = read(web, "layout.json");
const lines = stripVTControlCharacters(readFileSync(log ?? join(run, "ui.log"), "utf8")).split(/\r?\n/);
const exact = n => Math.round(n * 100) / 100;
function pick(tag, width) {
  const marker = "PHOENIX-" + tag + " ";
  const entry = lines.filter(s => s.includes(marker)).map(s => JSON.parse(s.slice(s.indexOf(marker) + marker.length)))
    .find(s => s.width === width);
  assert(entry, "Missing " + tag + " for " + width);
  return entry;
}
const box = b => [b.x, b.y, b.width, b.height].map(exact);
const delta = (actual, expected) => actual.map((num, i) => exact(num - expected[i]));
const max = values => Math.max(...values.map(Math.abs));

async function frame(dir, label, width, height) {
  const image = sharp(join(dir, label + "-" + width + ".png"));
  const metadata = await image.metadata();
  assert(Math.abs(metadata.width * height - metadata.height * width) <= width, "Viewport mismatch");
  return image.removeAlpha().toColourspace("srgb").resize(width, height, { fit: "fill" }).raw().toBuffer();
}

function compare(left, right, width, rect, shift = 0) {
  const [x, y, w, h] = rect.map(Math.round);
  const dy = Math.round(shift);
  const height = left.length / 3 / width;
  assert(x >= 0 && x + w <= width && Math.min(y, y + dy) >= 0 && Math.max(y, y + dy) + h <= height, "Crop exceeds the frame");
  let pixels = 0, total = 0, changed = 0, strong = 0;
  for (let j = y; j < y + h; j++) {
    for (let i = x; i < x + w; i++) {
      const offset = (j * width + i) * 3;
      const other = offset + dy * width * 3;
      const difference = Math.max(Math.abs(left[offset] - right[other]), Math.abs(left[offset + 1] - right[other + 1]),
        Math.abs(left[offset + 2] - right[other + 2]));
      pixels++;
      total += difference;
      if (difference > 16) changed++;
      if (difference > 64) strong++;
    }
  }
  return { rect, pixels, meanMaxRGB: exact(total / pixels), over16Percent: exact(100 * changed / pixels),
    over64Percent: exact(100 * strong / pixels), changed };
}

// The first shared series rises left to right. Locate the line separately
// from the area fill so a chart painted in reverse cannot pass on whitespace.
function risingChart(image, width, chart) {
  const heights = [];
  for (const fraction of [0.2, 0.8]) {
    const x = Math.round(chart.x + fraction * chart.width);
    let top;
    for (let y = Math.floor(chart.y) - 3; y < chart.y + chart.height + 3; y++) {
      const i = (y * width + x) * 3;
      if (Math.min(image[i + 1], image[i + 2]) - image[i] > 45) {
        top = y;
        break;
      }
    }
    assert(top, "Missing trend chart");
    heights.push(top);
  }
  assert(heights[0] - heights[1] >= chart.height * 0.4, "Trend chart is reversed or flat");
  return heights;
}

// Sample both halves of 星塔's reading. Gluing the two kana together
// shifts their centers inward even when the line box is unchanged.
function ruby(frame, width, card) {
  const centers = [];
  const y = Math.round(card[1]) + 48;
  const start = Math.round(card[0]) + 104;
  for (const left of [start, start + 15]) {
    const ink = [];
    for (let row = y; row < y + 9; row++) {
      for (let x = left; x < left + 15; x++) {
        if (frame[3 * (width * row + x)] < 230) ink.push(x);
      }
    }
    assert(ink.length >= 6, "Ruby reading is missing");
    centers.push((Math.min(...ink) + Math.max(...ink)) / 2);
  }
  return [...centers, centers[1] - centers[0]];
}

// Locate the gold unread badge in the navigation rail in both renderers.
// Read the painted badge independently of the accessibility/layout tree.
// Count the edges on both sides of its icon and label, not the text color.
function newNotesPosition(image, width, expected) {
  const { feed, button, offsetX, gap } = pick("NEW-NOTES", width);
  const webCenter = expected.x + expected.width / 2;
  const accent = (x, y) => {
    const at = 3 * (width * y + x);
    return image[at] < 55 && image[at + 1] > 135 && image[at + 2] > 145;
  };
  const y = Math.round(expected.y + expected.height / 2);
  const pixels = [];
  for (let x = Math.floor(button.x); x < button.x + button.width; x++) {
    if (accent(x, y)) pixels.push(x);
  }
  assert(pixels.length > button.width / 3, "New notes badge not painted");
  const paintedCenter = (pixels[0] + pixels.at(-1) + 1) / 2;
  const x = Math.round(webCenter - button.width / 2 + 20);
  const firstRow = Array.from({ length: 11 }, (_, i) => Math.round(expected.y) + i - 5).find(y => accent(x, y));
  assert(firstRow != null && Math.abs(firstRow - expected.y) <= 1, "New notes gap differs from Web");
  assert(Math.abs(paintedCenter - webCenter) <= 1, "New notes are not centered over the Web timeline");
  return { feed: box(feed), button: box(button), web: box(expected), offsetX: exact(offsetX), gap: exact(gap),
    paintedCenter, firstRow, centerDelta: exact(paintedCenter - webCenter) };
}

function badge(frame, width) {
  let minX = width, maxX = 0, minY = 200, maxY = 0;
  for (let y = 115; y < 170; y++) {
    for (let x = width === 1440 ? 145 : 46; x < (width === 1440 ? 230 : 80); x++) {
      const i = 3 * (y * width + x);
      if (frame[i] < 210 || frame[i + 1] < 110 || frame[i + 2] > 90) continue;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  assert(maxX > minX && maxY > minY, "Unread notification badge missing");
  return [minX, minY, maxX - minX + 1, maxY - minY + 1];
}

// Sample the gold crescent at the end of the mixed Japanese/Chinese draft.
// A monochrome fallback inherits the editor's foreground and has no gold.
function moon(frame, width, editor) {
  const left = Math.round(editor.x + 255);
  const top = Math.round(editor.y);
  const xs = [], ys = [];
  for (let y = top - 8; y < top + 28; y++) {
    for (let x = left; x < left + 60; x++) {
      const i = (y * width + x) * 3;
      const r = frame[i], g = frame[i + 1], b = frame[i + 2];
      if (r > 180 && g > 80 && r - b > 65 && g - b > 25) {
        xs.push(x);
        ys.push(y);
      }
    }
  }
  assert(xs.length > 25, "Missing color emoji in the composer");
  return { x: Math.min(...xs), top: Math.min(...ys), bottom: Math.max(...ys), pixels: xs.length };
}

// Measure the first line of the shared CJK draft, excluding the native
// caret and the OS emoji glyph. The banner ends above this strip.
function firstLine(frame, width, editor) {
  const rows = [];
  const left = Math.round(editor.x + 20);
  const top = Math.round(editor.y);
  for (let y = top - 9; y <= top + 28; y++) {
    for (let x = left; x < left + 242; x++) {
      if (frame[3 * (width * y + x)] < 200) {
        rows.push(y);
        break;
      }
    }
  }
  assert(rows.length, "Editor text missing");
  return [rows[0], rows.at(-1)];
}

// The shared square image has an opaque forest-green border. Scan across
// the top edge and down the left side, away from the header and controls.
function photoEdges(pixels, width, height) {
  const green = (x, y) => {
    const i = (width * y + x) * 3;
    const g = pixels[i + 1];
    return g > 35 && g < 90 && g - pixels[i] > 15 && g - pixels[i + 2] > 10;
  };
  const xs = Array.from({ length: width }, (_, x) => x).filter(x => green(x, 70));
  const ys = Array.from({ length: height }, (_, y) => y).filter(y => green(xs[0] + 8, y));
  assert(xs.length && ys.length, "Image is absent from the lightbox");
  return [xs[0], ys[0], xs.at(-1) - xs[0] + 1, ys.at(-1) - ys[0] + 1];
}

async function attachments(page) {
  const { width, height } = page;
  const { media } = pick("MEDIA", width);
  const cards = media.map(({ shell, tiles }) => {
    const card = page.cards.find(c => c.media?.some(m => m.file === tiles[0].file));
    assert(card && card.media.length === tiles.length, "Missing Web gallery or file");
    const [left, top, w, h] = card.sheet;
    return {
      note: tiles[0].file, shell: delta([shell.x, shell.width, shell.height], [left, w, h]),
      tiles: tiles.map(({ file, x, y, width, height }) => {
        const expected = card.media.find(m => m.file === file).tile;
        return { file, delta: delta([x, y - shell.y, width, height], [expected[0], expected[1] - top, ...expected.slice(2)]) };
      }),
    };
  });
  assert.deepEqual(cards.map(c => c.tiles.length), [1, 5, 1]);
  const [gallery, referenceGallery, photo, referencePhoto, zoom, masked] = await Promise.all([
    [run, "carousel"], [web, "carousel"], [run, "photo"], [web, "photo"], [run, "zoom"], [run, "masked"],
  ].map(([dir, name]) => frame(dir, name, width, height)));
  const { shell, tiles: [first] } = media[1];
  // The two lists scroll independently. Align their first attachments
  // vertically while retaining their original sizes and horizontal positions.
  const rect = [first.x, first.y, shell.width - 2 * 32 - 72, first.height];
  const offset = Math.round(page.carousel.y) - Math.round(first.y);
  const edges = photoEdges(photo, width, height);
  const referenceEdges = photoEdges(referencePhoto, width, height);
  return {
    cards, edges, referenceEdges, edgeDelta: delta(edges, referenceEdges), offset,
    carousel: compare(gallery, referenceGallery, width, rect, offset),
    image: compare(photo, referencePhoto, width, referenceEdges),
    dialog: compare(photo, referencePhoto, width, [0, 0, width, height]),
    zoom: compare(zoom, photo, width, edges),
    masked: compare(masked, photo, width, edges),
  };
}

// Find the contiguous tops of nonempty bars. The sample deliberately
// starts at 1, contains a zero near the end and finishes at 42 today.
function visitors(image, width, bounds) {
  const [x, y, w, h] = bounds.map(Math.round);
  const bars = [];
  let bar;
  for (let col = x; col < x + w; col++) {
    let top = Infinity;
    for (let row = y; row < y + h - 16; row++) {
      const offset = 3 * (row * width + col);
      if (Math.min(image[offset + 1], image[offset + 2]) - image[offset] > 65) {
        top = row - y;
        break;
      }
    }
    if (!Number.isFinite(top)) {
      bar = undefined;
    } else if (bar) {
      bar.y = Math.min(top, bar.y);
      bar.width++;
    } else {
      bar = { x: col - x, y: top, width: 1 };
      bars.push(bar);
    }
  }
  return bars;
}

async function reception(page) {
  const { width, height, landing } = page;
  const boxes = pick("WELCOME", width);
  const [guest, reference, chart, referenceChart] = await Promise.all([
    [run, "guest"], [web, "guest"], [run, "visitors"], [web, "visitors"],
  ].map(([dir, name]) => frame(dir, name, width, height)));
  const login = delta(box(boxes.login), box(landing.login));
  const signup = delta(box(boxes.signup), box(landing.signup));
  const info = [landing.login.x - 32, 82, 430, Math.min(520, height - 82)];
  const updated = await frame(run, "hot", width, height);
  const mark = [boxes.login.x + boxes.login.width / 2 - 42, 85, 84, 85];
  const result = { login, signup, panel: compare(guest, reference, width, info),
    hotIcon: compare(guest, updated, width, mark) };
  if (width > 1200) {
    const rect = [width - 564, 128, 500, height - 256];
    const [later, laterWeb] = await Promise.all([run, web].map(dir => frame(dir, "featured", width, height)));
    const cards = pick("FEATURED", width).cards;
    assert.equal(cards.length, landing.featured.length);
    // The two continuously moving columns have independent phases.
    const shape = card => [card.x, card.width, card.height].map(exact);
    result.marquee = { delta: delta(box(boxes.marquee), [width - 564, 0, 500, height]),
      cards: cards.map((card, i) => {
        const web = shape(landing.featured[i]);
        return { web, native: shape(card), delta: delta(shape(card), web) };
      }),
      native: compare(guest, later, width, rect), web: compare(reference, laterWeb, width, rect) };
  } else assert(!boxes.marquee, "Small guest window should hide the marquee");
  const plot = box(pick("VISITORS", width).chart);
  const webPlot = box(landing.chart);
  result.visitors = { chart: plot, webChart: webPlot, delta: delta(plot, webPlot),
    native: visitors(chart, width, plot), web: visitors(referenceChart, width, webPlot) };
  return result;
}

const output = [];
for (const page of reference) {
  const { width, height } = page;
  const { cards } = pick("LAYOUT", width);
  const find = id => cards.find(c => c.id === id);
  const notes = [80, 79, 78].map((id, i) => {
    const webBox = page.cards[i].sheet;
    const actual = box(find("note-n" + id));
    return { id, web: webBox, native: actual, delta: delta(actual, webBox) };
  });
  const preview = delta(box(find("preview-n79-0")), page.cards[1].preview);
  const { dialog, input } = pick("COMPOSE", width);
  const editor = delta(box(dialog), box(page.dialog));
  const composeButtonY = exact(find("nav-compose").y - page.compose.y);
  const [x, y, w] = page.cards[0].sheet;
  const [feed, alt, moving, base, draft, webDraft] = await Promise.all([
    [run, "feed"], [run, "dark"], [run, "motion"], [web, "feed"], [run, "compose"], [web, "compose"],
  ].map(([dir, name]) => frame(dir, name, width, height)));
  const motion = compare(feed, moving, width, [x + 170, y + 40, 160, 34]);
  const panel = (image, xx, yy) => image.subarray(3 * (width * yy + xx), 3 * (width * yy + xx + 1)).toString("hex");
  const background = [panel(feed, x + 20, y + 10), panel(alt, x + 20, y + 10)];
  const widget = width === 1440 ? delta(box(find("widget-alert-note-n80")), page.cards.find(c => c.sheet[0] > 1100).sheet) : undefined;
  const badgeDelta = delta(badge(feed, width), badge(base, width));
  const chartDelta = page.chart && delta(risingChart(feed, width, page.chart), risingChart(base, width, page.chart));
  const measurements = {
    width, height, notes, chartDelta, widgetDelta: widget, badgeDelta, previewDelta: preview, composeButtonY, dialog: box(dialog), input: box(input),
    dialogDelta: editor, background, motion,
    rubyDelta: delta(ruby(feed, width, notes[0].web), ruby(base, width, notes[0].web)),
    textDelta: delta(firstLine(draft, width, page.editor), firstLine(webDraft, width, page.editor)),
    moon: { native: moon(draft, width, page.editor), web: moon(webDraft, width, page.editor) },
    reading: compare(feed, base, width, [x, y, w, Math.min(height, Math.floor(page.cards[2].sheet[1] + page.cards[2].sheet[3])) - y]),
    composing: compare(draft, webDraft, width, box(page.dialog)),
  };
  if (page.newNotes) {
    measurements.newNotes = newNotesPosition(await frame(run, "new-notes", width, height), width, page.newNotes);
  }
  if (page.landing?.chart) {
    const guest = measurements.guest = await reception(page);
    const visitors = guest.visitors;
    console.log(JSON.stringify({ width, login: guest.login, signup: guest.signup, welcome: guest.panel.over16Percent,
      marquee: guest.marquee?.native.changed, movement: guest.marquee?.web.changed,
      chart: visitors.delta, bars: [visitors.native.length, visitors.web.length] }));
  }
  if (page.carousel) {
    const a = measurements.media = await attachments(page);
    console.log(JSON.stringify({ width, shell: a.cards.map(c => c.shell), imageEdges: a.edgeDelta,
      carousel: a.carousel.over16Percent, image: a.image.over16Percent, preview: a.dialog.over16Percent }));
  }
  output.push(measurements);
  console.log(JSON.stringify({ width, y: notes.map(n => n.delta[1]), widget, chartDelta, badgeDelta, preview, editor, background, motion: motion.changed,
    textDelta: measurements.textDelta, ruby: measurements.rubyDelta, reading: measurements.reading.over16Percent, composing: measurements.composing.over16Percent }));
}

writeFileSync(join(run, "layout.json"), JSON.stringify(output, null, 2) + "\n");
assert.equal(output.length, 2);
for (const item of output) {
  if (item.guest) {
    const { login, signup, panel, marquee, visitors } = item.guest;
    assert(max([...login, ...signup]) < 2, "Guest buttons are not aligned");
    assert(panel.over16Percent < 10, "Guest dashboard screenshot regression");
    assert(item.guest.hotIcon.over64Percent > 50, "Stale guest icon after live revision change");
    if (marquee) {
      assert(max(marquee.delta) <= 1, "Guest marquee moved");
      assert(max(marquee.cards.flatMap(card => card.delta)) <= 4, "Featured card shape changed");
      assert(marquee.native.changed > 1000 && marquee.web.changed > 1000, "Missing guest motion");
    }
    assert(max(visitors.delta) <= 2, "Guest chart moved");
    assert.equal(visitors.web.length, 29, "Expected 29 nonzero days");
    assert.equal(visitors.native.length, visitors.web.length, "Missing visitor bars");
    for (const [i, bar] of visitors.native.entries()) {
      const ref = visitors.web[i];
      assert(max([bar.x - ref.x, bar.y - ref.y, bar.width - ref.width]) <= 2, "Visitor bars differ from Web");
    }
  }
  if (item.media) {
    const a = item.media;
    assert(max(a.cards.flatMap(c => [...c.shell, ...c.tiles.flatMap(t => t.delta)])) <= 4, "Attachment layout changed");
    assert(max(a.edgeDelta) <= 2, "Lightbox padding differs from Web");
    assert(a.carousel.over16Percent < 10 && a.image.over16Percent < 10, "Gallery screenshot regression");
    assert(a.zoom.over64Percent > 10 && a.masked.over64Percent > 80, "Zoom or sensitive media mask not drawn");
  }
  assert(max(item.notes.flatMap(n => n.delta)) <= 4, "NoteCard geometry differs by more than 4 logical pixels");
  assert(max(item.badgeDelta) <= 2, "Notification count is not aligned");
  if (item.chartDelta) assert(max(item.chartDelta) <= 4, "Trend chart placement changed");
  if (item.widgetDelta) assert(max(item.widgetDelta) <= 4, "Notification card layout changed");
  assert(max(item.previewDelta) <= 4, "Preview size or location changed");
  assert(max(item.dialogDelta) <= 1 && Math.abs(item.composeButtonY) <= 1, "Composer location changed");
  assert(max(item.rubyDelta) <= 2, "Short CJK ruby spacing differs from Web");
  assert(max(item.textDelta) <= 1, "CJK editor baseline changed");
  assert.deepEqual(item.background, ["ffffff", "1f2336"], "Day/night scheme mismatch");
  assert(item.motion.changed > 0, "Bounce text did not animate between captured frames");
  assert(item.reading.over16Percent < 10 && item.composing.over16Percent < 10, "Unexpected screenshot regression");
}
