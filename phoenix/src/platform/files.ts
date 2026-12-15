// SPDX-License-Identifier: Apache-2.0

import { openUrl, Picker, platform } from "nsh";

export async function openExternal(url: string): Promise<void> {
  const target = new URL(url);
  if (!["http:", "https:"].includes(target.protocol) || target.username || target.password) {
    throw new Error("仅支持打开网页链接");
  }
  if (!(await openUrl(target.href)).opened) throw new Error("无法打开系统浏览器，请设置默认浏览器后重试");
}

function detectImageType(bytes: Uint8Array) {
  const starts = (...magic: number[]) => magic.every((n, i) => n === bytes[i]);
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  const label = String.fromCharCode(...bytes);
  if (/^GIF8[79]a/.test(label)) return "image/gif";
  if (label.startsWith("RIFF") && label.slice(8, 12) === "WEBP") return "image/webp";
  if (/^ftypavi[fs]$/.test(label.slice(4, 12))) return "image/avif";
  return null;
}

/** The picker grants only the files the user chose. No filesystem access is required. */
export async function pickImages(limit = 16, maxBytes = 30 * 1024 * 1024): Promise<File[]> {
  if (limit <= 0) return [];
  const options = { multiple: limit > 1, limit: Math.min(limit, 16) };
  const files = platform.desktop
    ? await Picker.pickFiles({
      ...options,
      filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "gif", "webp", "avif"] }],
      maxSize: maxBytes,
    })
    : await Picker.pickImages(options);
  return validateImages(files.map(selection => selection.file), limit, maxBytes);
}

/** Pasted screenshots and file picker results must meet identical upload rules. */
export async function validateImages(files: (File | null)[], limit: number, maxBytes = 30 * 1024 * 1024): Promise<File[]> {
  if (files.length > limit) throw new Error(`最多还能添加 ${limit} 张图片`);
  return Promise.all(files.map(async file => {
    if (!file || file.size > maxBytes) throw new Error(`单张图片不得超过 ${maxBytes / 1024 / 1024} MiB`);
    const type = detectImageType(new Uint8Array(await file.slice(0, 12).arrayBuffer()));
    if (!type) throw new Error("请选择 PNG、JPEG、GIF、WebP 或 AVIF 格式的图片");
    return file.type === type ? file : new File([file], file.name, { type });
  }));
}
