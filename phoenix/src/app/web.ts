// SPDX-License-Identifier: Apache-2.0

// Web routes which need the site's browser runtime. All other links go through
// the native router, including the catalogue and individual Play previews.
export function webTitle(path: string): string | undefined {
  const route = path.split(/[?#]/, 1)[0].replace(/\/$/, "");
  if (route === "/bubble-game") return "泡泡游戏";
  if (/^\/reversi(?:\/g\/[\w-]+)?$/.test(route)) return "Reversi";
  if (route === "/clicker") return "🍪👈";
  if (route === "/qr") return "二维码";
  if (route === "/scratchpad") return "AiScript 控制台";
  if (/^\/play\/[\w-]+(?:\/edit)?$/.test(route)) return "Play";
  if (/^\/(?:@[^/]+\/pages\/.+|pages\/(?:new|edit\/[\w-]+))$/.test(route)) return "页面";
  return undefined;
}

export function zenUrl(origin: string, path: string) {
  const url = new URL(path, origin);
  url.searchParams.set("zen", "");
  return url.href;
}
