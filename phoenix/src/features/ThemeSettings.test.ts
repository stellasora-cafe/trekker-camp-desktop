// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, open, test, type App } from "nsh/test";
import { author, launch } from "../../tests/fixtures";
import {
  builtins, defaultThemes, installTheme, parseTheme, selectedTheme, themeColors, themePreferences,
  type ThemePreferences,
} from "../app/themes";

const entry = "../../App.tsx";
const key = JSON.stringify(["phoenix", "http://localhost:3000", "desktop", author.id]);
const prefs = (app: App) => JSON.parse(app.storage()[key] ?? "{}").ui?.themes as ThemePreferences | undefined;
const launchApp = () => ({ ...launch({ width: 1440, height: 1400 }), reducedMotion: true });
async function settings(app: App) {
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  if (app.shows("dismiss")) await app.press("dismiss");
  await app.press("nav-settings");
  await app.press("settings-theme");
  await app.waitFor("theme-folder");
}

// Reference output from frontend-shared/js/theme.ts compile() after merging
// _light/_dark.props. Opaque colors use six-digit hex for native text styles.
const fields = ["accent","bg","fg","panel","highlight","tinted","button","buttonHover","accentEnd","link","mention","mentionMe","hashtag","border","nav","navText","onAccent","focus","title"] as const;
const expected = [
  "#09a6ad|#eef2f8|#4b5082|#ffffff|#f5f8fc|rgba(9,166,173,0.12)|#e9eef6|#dfe6f1|#12bcc3|#087f85|#087f85|#d2577a|#a86f00|rgba(75,80,130,0.18)|#ffffff|#606597|#ffffff|rgba(9,166,173,0.35)|#2e3366",
  "#86b300|#f9f9f9|#676767|#ffffff|#f7f7f7|rgba(134,179,0,0.15)|#f2f2f2|#e6e6e6|#4ab300|#44a4c1|#86b300|#00b346|#ff9156|rgba(0,0,0,0.1)|#ffffff|#676767|#ffffff|rgba(134,179,0,0.3)|#5f5f5f",
  "#9f8989|#f5f3f3|#7f6666|#ffffff|#f7f7f7|rgba(159,137,137,0.15)|#f2f2f2|#e6e6e6|#9f9089|#89979f|#9f8989|#aa9562|#9f8989|rgba(0,0,0,0.1)|#ffffff|#7f6666|#ffffff|rgba(159,137,137,0.3)|#775f5f",
  "#ea9a52|#e6e5e2|#958f8b|#eeece8|#e7e5df|rgba(234,154,82,0.15)|#e3e0d9|#d8d4cb|#eacd52|#ea9a52|#ea9a52|#ea9a52|#ea9a52|rgba(0,0,0,0.1)|#eeece8|#958f8b|#ffffff|rgba(234,154,82,0.3)|#8e8783",
  "#5db0da|#f6f8f9|#636b71|#ffffff|#f7f7f7|rgba(93,176,218,0.15)|#f2f2f2|#e6e6e6|#5d86da|#5db0da|#5db0da|#5db0da|#5db0da|rgba(0,0,0,0.1)|#ffffff|#636b71|#ffffff|rgba(93,176,218,0.3)|#5c6369",
  "#77b58c|#e2deda|#3d3d3d|#ebe7e5|#e4dfdc|rgba(119,181,140,0.15)|#e0dad7|#d5ccc8|#aab577|#77b58c|#da6d35|#d44c4c|#4cb8d4|rgba(0,0,0,0.1)|#ebe7e5|#3d3d3d|#ffffff|rgba(119,181,140,0.3)|#6bc9a0",
  "#008cff|#fafafa|#444444|#ffffff|#f7f7f7|rgba(0,140,255,0.15)|#f2f2f2|#e6e6e6|#0037ff|#ff9400|#008cff|#008cff|#92d400|rgba(0,0,0,0.1)|#ffffff|#444444|#ffffff|rgba(0,140,255,0.3)|#3c3c3c",
  "#db6072|#fef8f9|#980d1a|#ffffff|#f7f7f7|rgba(219,96,114,0.15)|#f2f2f2|#e6e6e6|#db7760|#9cbb05|#db6072|#db6072|#db6072|rgba(0,0,0,0.1)|#ffffff|#980d1a|#ffffff|rgba(219,96,114,0.3)|#8a0c18",
  "#e36749|#f0eee9|#5f5f5f|#f6f5f2|#f0eee9|rgba(227,103,73,0.15)|#ece9e3|#e2ded4|#e39a49|#e36749|#e36749|#e36749|#229e82|rgba(0,0,0,0.1)|#f6f5f2|#5f5f5f|#ffffff|rgba(227,103,73,0.3)|#575757",
  "#478384|#e7e7eb|#5f5f5f|#efeff2|#f8f8f9|rgba(71,131,132,0.15)|rgba(0,0,0,0.05)|rgba(0,0,0,0.1)|#476f84|#478384|#478384|#478384|#1f3134|rgba(255,255,255,0.1)|#efeff2|#5f5f5f|#ffffff|rgba(71,131,132,0.3)|#676767",
  "#3cc6cb|#181b2b|#c9cee0|#1f2336|#262b40|rgba(60,198,203,0.14)|#2a2f45|#32384f|#4fc9b8|#6fd0d4|#3cc6cb|#f29bb0|#e6c977|rgba(200,210,235,0.12)|#1c2031|#a9afc8|#14172a|rgba(60,198,203,0.4)|#e8ebf5",
  "#86b300|#232323|#c7d1d8|#2d2d2d|#353535|rgba(134,179,0,0.15)|#3a3a3a|#464646|#4ab300|#86b300|#da6d35|#d44c4c|#4cb8d4|rgba(255,255,255,0.1)|#363636|#c7d1d8|#ffffff|rgba(134,179,0,0.3)|#ffffff",
  "#ce6641|#1f211f|#cdd8c7|#292b29|#303330|rgba(206,102,65,0.15)|#353835|#424542|#ce9541|#a1c758|#ce6641|#de6161|#68bad0|rgba(255,255,255,0.1)|#141714|#cdd8c7|#ffffff|rgba(206,102,65,0.3)|#ffffff",
  "#81c08b|#232125|#efdab9|#2a272b|#322e33|rgba(129,192,139,0.15)|#373338|#443f46|#8cc081|#78b0a0|#ffd152|#fb5d38|#ff9156|rgba(255,255,255,0.1)|#2a272b|#efdab9|#ffffff|rgba(129,192,139,0.3)|#f2e1c5",
  "#63e2b7|#101014|#d5d5d6|#18181c|#1f1f24|rgba(99,226,183,0.15)|#24242a|#303037|#47e0fe|#e88080|#f2c97d|#63e2b7|#70c0e8|rgba(255,255,255,0.1)|#18181c|#d5d5d6|#000000|rgba(99,226,183,0.3)|#ffffff",
  "#94b300|#252624|#d8d4c7|#2f2f2c|#373733|rgba(148,179,0,0.15)|#3c3c38|#494945|#58b300|#94b300|#d4994c|#d4d24c|#5bcbb0|rgba(255,255,255,0.1)|#363636|#d8d4c7|#ffffff|rgba(148,179,0,0.3)|#ffffff",
  "#b4e900|#0c1210|#dee7e4|#192320|#1f2c28|rgba(180,233,0,0.15)|#24322e|#2e413b|#66e900|#24d7ce|#b4e900|#ffaa00|#ff9156|rgba(255,255,255,0.1)|#192320|#dee7e4|#192320|rgba(180,233,0,0.3)|#ffffff",
  "#e97f00|#0c1210|#dee7e4|#192320|#1f2c28|rgba(233,127,0,0.15)|#24322e|#2e413b|#e9cd00|#24d7ce|#e97f00|#b4e900|#ff9156|rgba(255,255,255,0.1)|#192320|#dee7e4|#192320|rgba(233,127,0,0.3)|#ffffff",
  "#ff5975|#1c1c25|#eceff4|#23232f|#2a2a38|rgba(255,89,117,0.15)|#2e2e3e|#39394c|#ff7459|#ff5975|#ff5975|#ff5975|#ff5975|rgba(255,255,255,0.1)|#23232f|#eceff4|#ffffff|rgba(255,89,117,0.3)|#f6f7fa",
  "#47bfe8|#212526|#dadada|#282d2e|#2f3536|rgba(71,191,232,0.15)|#343a3c|#404849|#4789e8|#44a4c1|#47bfe8|#47bfe8|#ff9156|rgba(255,255,255,0.1)|#282d2e|#dadada|#ffffff|rgba(71,191,232,0.3)|#e2e2e2",
  "#00a497|#172426|#dadada|#1d2d30|#233639|rgba(0,164,151,0.15)|#263c3f|#304b4f|#007aa4|#00a497|#00a497|#00a497|#e6b422|rgba(255,255,255,0.1)|#1d2d30|#dadada|#ffffff|rgba(0,164,151,0.3)|#e2e2e2",
];
test("the 21 Web themes match the reference compiler across 399 native palette entries", () => {
  expect(builtins).toHaveLength(21);
  expect(defaultThemes.light.name).toBe("营地·晴空");
  expect(defaultThemes.dark.name).toBe("营地·星夜");
  builtins.forEach((theme, index) => {
    const c = themeColors(theme);
    expect(fields.map(field => c[field]).join("|")).toBe(expected[index]);
  });
});

const source = "{ // Web JSON5\n id: 'test-day', name: '样例', base: 'light', author: '样例作者', " +
  "props: { $primary: '#1f98ca', accent: '$primary', link: '@accent', mention: ':alpha<0.5<@link', }, }";
test("theme imports parse data only and reject invalid references, duplicate IDs and executable expressions", () => {
  const item = parseTheme(source)!;
  expect(themeColors(item).mention).toBe("rgba(31,152,202,0.5)");
  const prefs = installTheme(themePreferences(null), item);
  expect(themePreferences(prefs).installed).toHaveLength(1);
  expect(selectedTheme(themePreferences({ dark: item.id, installed: [item] }), "dark")).toEqual(defaultThemes.dark);
  for (const candidate of ["", "{}", source.replace("'$primary'", "'@accent'"),
    source.replace("'$primary'", "'@missing'"), source.replace("'#1f98ca'", "(() => 123)()"),
    source.replace("'#1f98ca'", "'url(https://example.test/x)'")]) expect(parseTheme(candidate)).toBeUndefined();
  for (const duplicate of [item, builtins[0]]) {
    let message = "";
    try { installTheme(prefs, duplicate); } catch (e) { message = (e as Error).message; }
    expect(message).toBe("此主题已经安装");
  }
});

test("switching light themes changes the actual compose button and persists alongside a separate dark choice", async () => {
  const app = await open(entry, launchApp());
  await settings(app);
  expect(app.viewStyle("nav-compose")?.backgroundColor?.toLowerCase()).toBe("#09a6adff");
  await app.press("theme-builtin-" + builtins[1].id);
  await app.waitUntil(() => prefs(app)?.light === builtins[1].id);
  expect(app.viewStyle("nav-compose")?.backgroundColor?.toLowerCase()).toBe("#86b300ff");
  await app.press("theme-toggle");
  await app.press("manual-theme-confirm");
  await app.waitFor("theme-builtin-" + defaultThemes.dark.id);
  expect(app.viewStyle("nav-compose")?.backgroundColor?.toLowerCase()).toBe("#3cc6cbff");
  await app.press("theme-builtin-" + builtins[11].id);
  await app.waitUntil(() => prefs(app)?.dark === builtins[11].id);
  const restored = await open(entry, { ...launchApp(), storage: app.storage() });
  await settings(restored);
  await restored.waitFor("theme-builtin-" + builtins[11].id);
  expect(prefs(restored)?.light).toBe(builtins[1].id);
  expect(restored.viewStyle("nav-compose")?.backgroundColor?.toLowerCase()).toBe(themeColors(builtins[11]).accent + "ff");
});

test("theme preview is reversible, the installed theme is selectable and only custom entries can be uninstalled", async () => {
  const app = await open(entry, launchApp());
  await settings(app);
  await app.press("theme-install");
  await app.waitFor("theme-code");
  await app.type("theme-code", source);
  await app.press("theme-preview");
  await app.waitFor("theme-previewing");
  expect(app.viewStyle("nav-compose")?.backgroundColor?.toLowerCase()).toBe("#1f98caff");
  expect(prefs(app)?.installed.length ?? 0).toBe(0);
  await app.press("theme-restore");
  expect(app.viewStyle("nav-compose")?.backgroundColor?.toLowerCase()).toBe("#09a6adff");
  await app.press("theme-save");
  await app.waitFor("样例 已安装");
  await app.press("theme-result-close");
  await app.waitFor("theme-installed-test-day");
  await app.press("theme-installed-test-day");
  await app.waitUntil(() => prefs(app)?.light === "test-day");
  await app.press("theme-manage");
  await app.waitFor("theme-options");
  await app.press("theme-options");
  await app.press("manage-theme-" + defaultThemes.light.id);
  await app.waitFor("theme-author");
  expect(app.value("theme-author")).toBe("旅人营地");
  expect(app.shows("theme-remove")).toBe(false);
  await app.press("theme-options");
  await app.press("manage-theme-test-day");
  await app.waitFor("theme-remove");
  expect(app.value("theme-author")).toBe("样例作者");
  expect(JSON.parse(app.value("theme-source")!).id).toBe("test-day");
  await app.press("theme-remove");
  await app.waitUntil(() => prefs(app)?.installed.length === 0);
  expect(app.viewStyle("nav-compose")?.backgroundColor?.toLowerCase()).toBe("#1f98caff");
});
