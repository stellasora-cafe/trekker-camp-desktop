// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Canvas, Clipboard, colorScheme, computed, Overlay, Path2D, Scroll, signal, Text, View, type ViewRef } from "nsh";
import type { AppModel } from "../app/model";
import { builtins, parseTheme, selectedTheme, selectTheme, themeColors, themePreview, uninstallTheme, type Theme } from "../app/themes";
import { FadeIn, Icon, MenuAction } from "../ui/control";
import { paths } from "../ui/tabler";
import { colors, contentWidth, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";

export function copyTheme(app: AppModel, theme: Theme) {
  void Clipboard.writeText(JSON.stringify(theme, null, "\t")).then(status => {
    if (status === "written") app.inform("已复制到剪贴板");
    else if (status === "failed") app.inform("复制失败");
  }, () => app.inform("复制失败"));
}

// Native drawing of MkThemePreview.vue's 200 × 150 viewBox.
function Preview(p: { theme: Theme; width: number }) {
  const home = new Path2D(paths.home);
  const bell = new Path2D(paths.bell);
  return (
    <Canvas accessibilityElementsHidden style={{ width: p.width, height: p.width * 0.75 }} draw={(cx, size) => {
      const c = themeColors(p.theme);
      cx.scale(size.width / 200, size.height / 150);
      function rect(x: number, y: number, w: number, h: number, color: string, radius = 0) {
        cx.fillStyle = color;
        if (!radius) return cx.fillRect(x, y, w, h);
        cx.beginPath();
        cx.roundRect(x, y, w, h, radius);
        cx.fill();
      }
      function circle(x: number, y: number, r: number, color: string) {
        cx.beginPath();
        cx.arc(x, y, r, 0, Math.PI * 2);
        cx.fillStyle = color;
        cx.fill();
      }
      rect(0, 0, 200, 150, c.bg);
      rect(0, 0, 64, 150, c.nav);
      rect(64, 0, 136, 41, c.header);
      rect(65, 40.5, 135, 0.75, c.divider);
      rect(95.5, 65.5, 128, 108, c.panel, 21);
      circle(32, 32, 16, c.accent);
      circle(32, 83, 21, c.tinted);
      circle(140, 20, 6, c.success);
      circle(160, 20, 6, c.warn);
      circle(180, 20, 6, c.error);
      rect(120, 88, 40, 6, c.fg, 3); rect(170, 88, 20, 6, c.mention, 3);
      rect(120, 108, 20, 6, c.hashtag, 3); rect(150, 108, 40, 6, c.fg, 3);
      rect(120, 128, 40, 6, c.fg, 3); rect(170, 128, 20, 6, c.link, 3);
      cx.lineCap = cx.lineJoin = "round";
      cx.lineWidth = 2;
      cx.translate(25.45, 75.755);
      cx.scale(0.60823, 0.60823);
      cx.strokeStyle = c.accent;
      cx.stroke(home);
      cx.translate(0, 69.3);
      cx.strokeStyle = c.fg;
      cx.stroke(bell);
    }} />
  );
}

function Tile(p: { app: AppModel; theme: Theme; width: number; selected: boolean; installed: boolean; prefix: string }) {
  const menu = signal(false);
  let anchor!: ViewRef;
  const close = () => menu.set(false);
  function choose() {
    themePreview.set(undefined);
    p.app.setUi({ themes: selectTheme(p.app.ui().themes, p.theme) });
  }
  return (
    <View style={{ width: p.width }}>
      <View role="radio" testID={"theme-" + p.prefix + "-" + p.theme.id} accessibilityLabel={p.theme.name}
        accessibilityState={{ checked: p.selected }} ref={node => { anchor = node; }}
        onPress={choose} onContextMenu={() => menu.set(true)} focusVisibleStyle={focus()}
        style={[fade(), { borderWidth: 2, borderColor: p.selected ? colors().accent : colors().divider,
          borderRadius: 10, overflow: "hidden", cursor: "pointer" }]} hoverStyle={{ opacity: 0.87 }} activeStyle={{ scale: 0.98 }}>
        <Preview theme={p.theme} width={p.width - 4} />
        <View style={{ paddingVertical: 8, paddingHorizontal: 12, borderTopWidth: 1, borderTopColor: colors().divider }}>
          <Text style={[type(11.2), { textAlign: "center", numberOfLines: 1 }]}>{p.theme.name}</Text>
        </View>
      </View>
      <If when={menu()}>
        <Overlay anchor={anchor} margin={10} offset={5} onPressOutside={close} onCancel={close}>
          <FadeIn popup style={{ width: 218, padding: 6, borderRadius: 10, backgroundColor: colors().popup,
            boxShadow: "0 4px 24px rgba(0,0,0,0.2)" }}>
            <Text style={[type(12, colors().navText), { padding: 10, numberOfLines: 1 }]}>{p.theme.name}</Text>
            <MenuAction label="复制主题代码" icon="clipboard" onPress={() => { close(); copyTheme(p.app, p.theme); }} />
            <If when={p.installed}>
              <MenuAction label="删除" icon="trash" danger onPress={() => {
                close();
                p.app.setUi({ themes: uninstallTheme(p.app.ui().themes, p.theme) });
              }} />
            </If>
          </FadeIn>
        </Overlay>
      </If>
    </View>
  );
}

function Group(p: { title: string; themes: Theme[]; app: AppModel; selected: Theme; prefix: string }) {
  const width = signal(600);
  const item = computed(() => {
    const columns = Math.max(1, Math.floor((width() + 14) / 164));
    return Math.floor((width() + 14) / columns - 14);
  });
  return (
    <If when={p.themes.length}>
      <View style={{ gap: 12 }} role="radiogroup" accessibilityLabel={p.title}>
        <Text style={type(13, colors().navText, 600)}>{p.title}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }} onLayout={e => {
          if (e.bounds.size.width > 28) width.set(e.bounds.size.width);
        }}>
          <Each of={p.themes} key={theme => theme.id}>{theme => (
            <Tile app={p.app} theme={theme()} width={item()} selected={p.selected.id === theme().id}
              installed={p.prefix === "installed"} prefix={p.prefix} />
          )}</Each>
        </View>
      </View>
    </If>
  );
}

export function ThemeGallery(p: { app: AppModel }) {
  const app = p.app;
  const dark = () => colorScheme() === "dark";
  const choices = () => app.ui().themes;
  const mode = () => colorScheme();
  const selected = () => selectedTheme(choices(), mode());
  const site = computed(() => {
    const theme = parseTheme(dark() ? app.site().defaultDarkTheme : app.site().defaultLightTheme);
    return theme?.base === mode() ? [theme] : [];
  });
  const installed = computed(() => choices().installed.filter(theme => theme.base === mode()));
  const standard = computed(() => builtins.filter(theme => theme.base === mode()));
  const expanded = signal(true);
  const title = () => dark() ? "在深色模式下使用的主题" : "在浅色模式下使用的主题";
  const columns = () => contentWidth() < 515 ? 1 : 2;
  return (
    <View style={{ gap: 18 }}>
      <View style={[sheet(), { overflow: "hidden" }]}>
        <View role="button" testID="theme-folder" accessibilityLabel={title()} accessibilityState={{ expanded: expanded() }}
          onPress={() => expanded.update(value => !value)}
          style={[row, fade(), { cursor: "pointer", gap: 12, padding: 16 }]} focusVisibleStyle={focus()}
          hoverStyle={{ backgroundColor: colors().highlight }}>
          <Icon name={dark() ? "moon" : "sun"} size={18} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={type(14, colors().title, 600)}>{title()}</Text>
            <Text testID="theme-active-name" style={type(12, colors().navText)}>{selected().name}</Text>
          </View>
          <Icon name={expanded() ? "chevron-up" : "chevron-down"} size={16} />
        </View>
        <If when={expanded()}>
          <Scroll testID="theme-choices" scrollbar={scrollbar()} smoothWheel style={{ maxHeight: 500 }}
            contentStyle={{ padding: 16, gap: 18 }}>
            <Group title="服务器主题" app={app} themes={site()} selected={selected()} prefix="site" />
            <Group title="已安装的主题" app={app} themes={installed()} selected={selected()} prefix="installed" />
            <Group title="标准主题" app={app} themes={standard()} selected={selected()} prefix="builtin" />
          </Scroll>
        </If>
      </View>
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: columns() === 1 ? "column" : "row", gap: 10 }}>
          <MenuAction testID="theme-manage" label="主题管理" icon="tool" hint={String(choices().installed.length)}
            style={{ ...sheet(), flexGrow: 1, flexBasis: "45%", minHeight: 54 }} onPress={() => app.openPage("/settings/theme/manage")} />
          <MenuAction testID="theme-explore" label="寻找主题" icon="world" style={{ ...sheet(), flexGrow: 1, flexBasis: "45%", minHeight: 54 }}
            onPress={() => app.openExternal("https://assets.misskey.io/theme/list")} />
        </View>
        <View style={{ flexDirection: columns() === 1 ? "column" : "row", gap: 10 }}>
          <MenuAction testID="theme-install" label="安装主题" icon="download" style={{ ...sheet(), flexGrow: 1, flexBasis: "45%", minHeight: 54 }}
            onPress={() => app.openPage("/settings/theme/install")} />
          <MenuAction testID="theme-editor" label="制作主题" icon="paint" style={{ ...sheet(), flexGrow: 1, flexBasis: "45%", minHeight: 54 }}
            onPress={() => app.openPage("/theme-editor")} />
        </View>
      </View>
    </View>
  );
}
