// SPDX-License-Identifier: Apache-2.0
// Use one set of rich notes for the web and all three native backends.
export const icon = "/client-assets/trekker-camp/branding/app-icon-192-v1.png";
// The rightmost sample is the newest. A strictly rising first row catches
// accidental reversal of the site's newest-first data in either renderer.
export const visitors = [42, 15, 12, 20, 0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36, 39, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 1];
export const trends = [
  { tag: "露营日记", usersCount: 28, chart: [8, 7, 6, 5, 4, 3, 2, 1, 0] },
  { tag: "星塔旅人", usersCount: 20, chart: [3, 5, 2, 1, 6, 2, 0, 0, 1] },
  { tag: "今日委托", usersCount: 15, chart: [2, 5, 3, 3, 4, 1, 0, 2, 2] },
  { tag: "手绘", usersCount: 9, chart: [4, 0, 0, 1, 3, 1, 2, 2, 3] },
  { tag: "旅途留影", usersCount: 5, chart: [2, 1, 1, 4, 0, 3, 2, 4, 3] },
];
export const wordmark = "/client-assets/trekker-camp/branding/wordmark-light-v1.png";
const bodies = [
  "$[ruby 星塔 ほし] · **旅人** $[fg.color=09a6ad $[bounce.speed=2s 今日も元気！]]\n#营地日常 @traveller 🌙",
  "今晚一起看星星吧！\n> 日落以后沿着溪流继续向前。\n\n[营地](https://camp.stellasora.cafe/)", "收起内容",
];
export function layoutPosts(origin) {
  const account = { id: "camper", username: "traveller", name: "星野", host: null,
    avatarUrl: origin + icon, avatarDecorations: [], emojis: {}, badgeRoles: [],
    onlineStatus: "unknown", unreadNotificationsCount: 1 };
  function post(n) {
    const files = [77, 76, 75].includes(n) ? (n === 76 ? [icon, wordmark, icon, wordmark, icon] :
      [n === 75 ? wordmark : icon]).map((asset, index) => ({
        id: "demo" + n + index, name: "营地 " + (index + 1) + ".png",
        type: "image/png", url: origin + asset, thumbnailUrl: origin + asset,
        comment: index === 0 ? "旅人营地" : null, isSensitive: index === 2,
        properties: asset === icon ? { width: 192, height: 192 } : { width: 2164, height: 727 },
        userId: account.id, user: account, blurhash: null,
      })) : [];
    return { id: "n" + n, userId: account.id, user: account,
      text: bodies[80 - n] || "营地手记 " + n + " · 一起去看星星吧",
      cw: n === 78 ? "新剧情感想" : null, createdAt: new Date(1790000000000 + n * 1000).toISOString(),
      visibility: "public", reactionCount: 0, reactions: {}, repliesCount: 0, renoteCount: 0,
      emojis: {}, reactionEmojis: {}, files, fileIds: files.map(file => file.id), tags: n === 80 ? ["营地日常"] : [] };
  }
  const feed = Array.from({ length: 7 }, (_, i) => post(80 - i));
  // Independent IDs keep the public marquee and the interactive guest feed distinct.
  const featured = [...feed, ...Array.from({ length: 6 }, (_, i) => post(73 - i))].map((note, i) => {
    const files = note.files.map(file => ({ ...file, id: "feature" + file.id }));
    return { ...note, id: "featured" + i, files, fileIds: files.map(file => file.id),
      ...(i === 0 ? { reactionCount: 5, reactions: { "🌙": 5 } } : {}) };
  });
  return { account, post, feed, featured };
}
