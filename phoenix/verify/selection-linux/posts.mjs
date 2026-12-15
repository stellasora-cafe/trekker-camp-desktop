// SPDX-License-Identifier: Apache-2.0
// The same site, routing and guest feed as the GTK input verification.
import { icon, layoutPosts as base } from "/fixtures/base.mjs";
export { icon };

export function layoutPosts(origin) {
  const fixture = base(origin);
  const bodies = [
    "春游 $[ruby 星塔 ほし] 旅人归来",
    "$[table 日期|地点\n今天|$[ruby 東京 とうきょう]]",
    "$[border.width=2,color=08a 集合 $[unixtime 1700000000]]",
    "夜 $[bounce.speed=2s $[sparkle $[ruby 旅 たび]]] 🌙 $[sparkle :camp:] @guide ?[地图](http://localhost:3000/notes/42) 终",
  ];
  fixture.feed = bodies.map((text, i) => ({
    ...fixture.post(80 - i), text, cw: null, tags: [], files: [], fileIds: [],
  }));
  fixture.feed[3].emojis = { camp: origin + icon };
  return fixture;
}
