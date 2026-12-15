// SPDX-License-Identifier: Apache-2.0
import { createRequire } from "node:module";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const lab = resolve(here, "../artifacts/phoenix");
const site = resolve(process.env.CAMP_BENCH_SITE || join(lab, "site"));
const output = join(lab, "bench");
const sharp = createRequire(join(site, "packages/backend/package.json"))("sharp");
const base = "http://localhost:3000";
const avatars = ["camp_rita", "camp_azusa", "camp_mio"];
const assets = join(site, "packages/frontend/assets");
const api = await fetch(base + "/api/client/notes/local-timeline", {
  method: "POST", redirect: "error", body: JSON.stringify({ limit: 100 }),
  headers: { "Content-Type": "application/json", "X-Camp-Host-Api": "2", "X-Camp-Desktop-Version": "0.1.0",
    "X-Camp-Client": "desktop-v1" },
});
if (!api.ok) throw new Error("Local timeline HTTP " + api.status);
const notes = (await api.json()).filter(note => avatars.includes(note.user?.username) &&
  typeof note.text === "string" && note.visibility === "public").slice(-67);
if (notes.length !== 67) throw new Error("Expected 67 posts from the isolated Phoenix accounts");
const labels = ["1分钟前", "2分钟前", "8分钟前", "15分钟前", "22分钟前", "1小时前", "2小时前", "昨天"];
const input = join(output, "input");

async function common(root) {
  for (const group of ["avatars", "emoji", "media"]) await mkdir(join(root, group), { recursive: true });
  for (const font of ["MiSans-Regular.ttf", "MiSans-Bold.ttf"]) {
    await copyFile(join(assets, "camp/fonts/misans-v1", font), join(root, font));
  }
  for (const [i, username] of avatars.entries()) {
    const url = new URL(notes.find(note => note.user.username === username).user.avatarUrl, base);
    if (url.origin !== base || !url.pathname.startsWith("/identicon/")) throw new Error("Expected local avatar");
    const avatar = await fetch(url, { redirect: "manual" });
    if (avatar.status >= 300 && avatar.status < 400) {
      const target = new URL(avatar.headers.get("location"), base);
      if (target.origin !== base) throw new Error("External avatar blocked");
      const file = await fetch(target, { redirect: "error" });
      if (!file.ok) throw new Error("Avatar not found");
      await writeFile(join(root, "avatars", i + ".png"), await file.arrayBuffer().then(b => new Uint8Array(b)));
    } else {
      if (!avatar.ok) throw new Error("Avatar not found");
      await writeFile(join(root, "avatars", i + ".png"), new Uint8Array(await avatar.arrayBuffer()));
    }
    const meta = await sharp(join(root, "avatars", i + ".png")).metadata();
    if (meta.format !== "png") throw new Error("Unexpected avatar format " + meta.format);
  }
  await copyFile(join(assets, "trekker-camp/branding/app-icon-192-v1.png"), join(root, "emoji/camp.png"));
}

// Generated local media with identical animation delays and a finite number of
// distinct texture keys. Stress cards use distinct keys even when the shapes recur.
function frame(seed, t) {
  const width = 320, height = 180;
  const bytes = Buffer.alloc(width * height * 3);
  const wave = Math.sin(t * Math.PI / 6);
  for (let x = 0; x < width; x++) {
    const ridge = 106 + 16 * Math.sin((x + seed) / 33) + 9 * Math.sin((x + seed * 3) / 17);
    for (let y = 0; y < height; y++) {
      const i = (y * width + x) * 3;
      const a = (x - (188 + (seed * 17) % 76 - 45 * wave)) ** 2 + (y - 58 - wave * 12) ** 2;
      const star = (x * 719 + y * 377 + seed * 67) % 949 < 2;
      const gradient = Math.round(y * 0.67);
      const rgb = y > 135 + 14 * Math.sin((x + seed) / 65) ? [19, 61 + seed % 38, 88] :
        y > ridge ? [36 + seed % 30, 95, 138 + seed % 46] :
        a < 540 || star ? [255, 237, 177] : [35 + gradient + (seed * 11) % 68, 79 + gradient, 135 + gradient];
      bytes[i] = rgb[0]; bytes[i + 1] = rgb[1]; bytes[i + 2] = rgb[2];
    }
  }
  return bytes;
}
async function media(root, i, motion) {
  const raw = { width: 320, height: 180, channels: 3 };
  const name = "media/" + String(i).padStart(3, "0") + (motion ? ".gif" : ".png");
  if (motion) {
    const frames = Array.from({ length: 12 }, (_, t) => frame(i, t));
    await sharp(Buffer.concat(frames), { raw: { ...raw, height: 2160, pageHeight: 180 } })
      .gif({ loop: 0, delay: frames.map(() => 100), colours: 64, dither: 0 }).toFile(join(root, name));
    const meta = await sharp(join(root, name), { animated: true }).metadata();
    if (meta.pages !== 12 || meta.delay.some(delay => delay !== 100)) throw new Error("Invalid animation");
  } else {
    await sharp(frame(i, 0), { raw }).png().toFile(join(root, name));
  }
  return name;
}
function record(i) {
  const note = notes[i % notes.length];
  const more = i % 7 === 3 ? "\n今日は新しい旅の記録をつけました。星がきれいですね。" :
    i % 11 === 4 ? "\n" + notes[(i + 16) % notes.length].text.repeat(3) : "";
  return {
    id: "n" + String(i).padStart(4, "0"), name: note.user.name, username: note.user.username,
    avatar: "avatars/" + avatars.indexOf(note.user.username) + ".png", text: note.text + more,
    emoji: i % 3 === 0 ? "emoji/camp.png" : "", media: "", time: labels[i % labels.length],
    replies: i % 8, renotes: i % 4, reactions: (i * 7 + 1) % 21,
  };
}
async function write(root, rows) {
  await writeFile(join(root, "notes.json"), JSON.stringify(rows));
  console.log(root, JSON.stringify({ source: notes.length, rows: rows.length, media: rows.filter(n => n.media).length,
    gif: rows.filter(n => n.media.endsWith(".gif")).length, emoji: rows.filter(n => n.emoji).length,
    uniqueMedia: new Set(rows.map(n => n.media).filter(Boolean)).size }));
}
await common(input);
const pool = [];
for (let i = 0; i < 32; i++) pool.push(await media(input, i, i % 4 === 0));
const rows = Array.from({ length: 1000 }, (_, i) => ({ ...record(i), media: i % 3 === 0 ? pool[(i / 3) % 32] : "" }));
await write(input, rows);
if (process.argv.includes("--stress")) {
  const stress = join(output, "images");
  await common(stress);
  const churn = [];
  for (let i = 0; i < rows.length; i++) {
    const path = await media(stress, i, false);
    churn.push({ ...rows[i], media: path });
  }
  await write(stress, churn);
  for (const n of [256, 1024, 4096]) {
    const root = join(output, "glyph-" + n);
    await common(root);
    const cjk = Array.from({ length: n }, (_, i) => String.fromCodePoint(0x4e00 + i));
    await write(root, rows.map((row, index) => ({ ...row, media: "", emoji: "",
      text: Array.from({ length: 64 }, (_, j) => cjk[(index * 64 + j) % n]).join("") })));
  }
}
