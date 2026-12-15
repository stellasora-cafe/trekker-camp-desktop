// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Canvas, cleanup, createAnimatedValue, effect, Scroll, signal, Text, View } from "nsh";
import type { AppModel } from "../app/model";
import { builtins, installTheme, parseTheme, type Theme } from "../app/themes";
import { CampError } from "../camp/errors";
import { Button, FadeIn, Icon, Loading } from "../ui/control";
import { MediaActive, mediaHidden, MotionCovered } from "../ui/media";
import { reduceMotion } from "../ui/preferences";
import { center, colors, contentWidth, fill, row, scrollbar, sheet, type } from "../ui/theme";
import { Folder } from "./AccountSettingsControls";
import { KeyValue } from "./InstanceControls";

export function extensionTitle(path: string): string | undefined {
  const route = path.split(/[?#]/, 1)[0];
  if (route === "/install-extensions" || route === "/install-extentions") return "从外部站点安装";
}

const errors = {
  missing: ["缺少参数", "缺少从外部站点获取数据所需的信息。请检查 URL。"],
  unsupported: ["不支持此外部资源", "不支持从此外部站点获取的资源类型。请联系站点管理员。"],
  request: ["获取数据失败", "与外部站点的通信失败。 如果重试后问题仍然存在，请联系站点管理员。"],
  schema: ["获取数据失败", "无法读取从外部站点取得的数据。请联系站点管理员。"],
  mismatch: ["无法获取正确数据", "无法验证数据的完整性。安全起见，无法继续安装。请联系站点管理员。"],
  parse: ["主题解析错误", "虽然取得了主题文件，但是由于解析时出现错误，无法加载主题。请联系主题的作者。可在 Javascript 控制台查看错误详情。"],
  duplicate: ["主题解析错误", "此主题已经安装"],
  install: ["安装主题失败", "安装主题时出错。请再试一次。可在 Javascript 控制台查看错误详情。"],
} as const;
type Problem = keyof typeof errors;

function failure(cause: unknown): Problem {
  if (cause instanceof CampError) {
    if (cause.code === "EXT_RESOURCE_RETURNED_INVALID_SCHEMA") return "schema";
    if (cause.code === "EXT_RESOURCE_HASH_DIDNT_MATCH") return "mismatch";
  }
  return "request";
}

// MkAnimBg's three color fields, painted once per resize. The host animates their offsets.
function Glow(p: { x: number; y: number; radius: number; tint: string; dx: number; dy: number }) {
  const active = MediaActive();
  const covered = MotionCovered();
  const x = createAnimatedValue(0);
  const y = createAnimatedValue(0);
  effect(() => {
    if (!active() || covered() || mediaHidden() || reduceMotion()) return;
    const offset = contentWidth() * 0.06;
    void x.keyframes([0, offset, 0, -offset, 0], { duration: Math.round(2 * Math.PI / p.dx), iterations: "infinite", easing: "easeInOut" });
    void y.keyframes([offset, 0, -offset, 0, offset], { duration: Math.round(2 * Math.PI / p.dy), iterations: "infinite", easing: "easeInOut" });
    return () => { void x.stop(); void y.stop(); };
  });
  return <Canvas accessibilityElementsHidden style={[fill, { pointerEvents: "none", translate: [x, y] }]}
    draw={(cx, { width, height }) => {
      if (!width || !height) return;
      const px = p.x * width;
      const py = height / 2 + (0.5 - p.y) * width;
      const gradient = cx.createRadialGradient(px, py, 0, px, py, width * (p.radius + 0.25));
      gradient.addColorStop(0, "rgba(" + p.tint + ",0.17)");
      gradient.addColorStop(1, "rgba(" + p.tint + ",0)");
      cx.fillStyle = gradient;
      cx.fillRect(0, 0, width, height);
    }} />;
}

function Heading(p: { error?: Problem }) {
  return <View style={{ alignItems: "center", gap: 16 }}>
    <View style={[center, { width: 48, height: 48, borderRadius: 24, backgroundColor: p.error ? "rgba(255,42,42,0.15)" : colors().tinted }]}>
      <Icon name={p.error ? "circle-x" : "palette"} size={p.error ? 24 : 20} color={p.error ? "#ff2a2a" : colors().accent} />
    </View>
    <Text role="header" accessibilityLevel={2} style={[type(16.8, colors().title, 700), { textAlign: "center" }]}>
      {p.error ? errors[p.error][0] : "要安装此主题吗？"}
    </Text>
  </View>;
}

type Preview = { theme: Theme; raw: string; url: string };
function Confirm(p: { app: AppModel; preview: Preview; done: boolean; install(): void }) {
  const theme = p.preview.theme;
  return <FadeIn testID="extension-confirm" style={{ ...sheet(), gap: 16, padding: 20 }}>
    <Heading />
    <View selectable style={[row, { gap: 4, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, backgroundColor: colors().warningBg }]}>
      <Icon name="alert-triangle" size={14} color={colors().warning} />
      <Text style={[type(12.6, colors().warning), { flex: 1 }]}>请在安装前确保来源可靠</Text>
    </View>
    <View style={{ gap: 8 }}>
      <Folder id="extension-meta" icon="info-circle" label="元数据" open>{() =>
        <View selectable style={{ gap: 8 }}>
          <View style={{ flexDirection: contentWidth() < 430 ? "column" : "row", gap: 12 }}>
            <View style={{ flexGrow: 1, flexShrink: 1 }}><KeyValue app={p.app} label="名称" text={theme.name} /></View>
            <View style={{ flexGrow: 1, flexShrink: 1 }}><KeyValue app={p.app} label="作者" text={theme.author ?? "无"} /></View>
          </View>
          <KeyValue app={p.app} label="基本配色方案" text={theme.base === "light" ? "浅色" : "深色"} />
        </View>
      }</Folder>
      <Folder id="extension-code" icon="code" label="主题代码">{() =>
        <View selectable testID="extension-source" style={{ padding: 12, backgroundColor: colors().bg, borderRadius: 7 }}>
          <Text style={[type(13), { fontFamily: "monospace" }]}>{p.preview.raw}</Text>
        </View>
      }</Folder>
    </View>
    <View style={{ borderTopWidth: 1, borderTopColor: colors().divider, paddingTop: 16, gap: 8 }}>
      <KeyValue app={p.app} label="参考端点" text={p.preview.url} link testID="extension-endpoint" />
      <View style={{ gap: 4 }} accessibilityLabel="确认文件完整性">
        <Text style={type(13, colors().navText)}>确认文件完整性</Text>
        <Icon name="check" color={colors().accent} />
      </View>
    </View>
    <View style={[center, row, { gap: 8, flexWrap: "wrap" }]}>
      <Button round danger icon="x" testID="extension-cancel" label="取消" onPress={p.app.back} style={{ minWidth: 106, height: 46 }} />
      <Button round primary icon="download" testID="extension-install" label="安装" disabled={p.done} onPress={p.install}
        style={{ minWidth: 106, height: 46 }} />
    </View>
  </FadeIn>;
}

export function ExtensionInstaller(p: { app: AppModel; path: string }) {
  const { app, path } = p;
  const user = app.account()?.id;
  const origin = app.origin();
  const location = new URL(path, origin);
  const url = location.searchParams.get("url");
  const hash = location.searchParams.get("hash");
  const error = signal<Problem>();
  const preview = signal<Preview>();
  const plugin = signal(false);
  const done = signal(false);
  let close: ReturnType<typeof setTimeout> | undefined;
  let alive = true;
  cleanup(() => { alive = false; clearTimeout(close); });
  const owns = () => alive && app.account()?.id === user && app.origin() === origin && app.browsePath() === path;
  const installed = (theme: Theme) => builtins.some(item => item.id === theme.id) || app.ui().themes.installed.some(item => item.id === theme.id);
  effect(() => {
    if (!plugin() || !owns() || app.page() !== "browse" || mediaHidden()) return;
    plugin.set(false);
    app.openExternal(origin + "/install-extensions" + location.search);
    app.back();
  });
  async function load() {
    if (!url || !hash) { error.set("missing"); return; }
    try {
      const resource = await app.extensionInstaller().fetch(url, hash);
      if (!owns()) return;
      if (resource.type === "plugin") {
        // Keep AiScript and its persistent permission grants in the site's browser session.
        plugin.set(true);
        return;
      }
      if (resource.type !== "theme") { error.set("unsupported"); return; }
      const theme = parseTheme(resource.data);
      if (!theme) { error.set("parse"); return; }
      if (installed(theme)) { error.set("duplicate"); return; }
      preview.set({ theme, url, raw: resource.data });
    } catch (cause) { if (owns()) error.set(failure(cause)); }
  }
  function install() {
    const item = preview();
    if (!item || !owns() || done() || app.page() !== "browse") return;
    try {
      app.setUi({ themes: installTheme(app.ui().themes, item.theme) });
    } catch {
      error.set(installed(item.theme) ? "duplicate" : "install");
      return;
    }
    done.set(true);
    void app.withDialog(Promise.resolve());
    close = setTimeout(() => { if (owns() && app.page() === "browse") app.back(); }, 3000);
  }
  void load();
  return <View style={{ flex: 1, overflow: "hidden" }}>
    <Glow x={0.22} y={0.80} radius={0.15} tint="195,165,242" dx={0.000201} dy={0.000151} />
    <Glow x={0.90} y={0.42} radius={0.18} tint="153,211,221" dx={0.000166} dy={0.000138} />
    <Glow x={0.19} y={0.25} radius={0.09} tint="255,156,136" dx={0.000112} dy={0.000192} />
    <Scroll testID="extension-page" style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()}
      contentStyle={{ alignItems: "center", paddingVertical: Math.min(50, contentWidth() * 0.065), paddingHorizontal: 14 }}>
      <View style={{ width: "100%", maxWidth: 550 }}>
        <If when={error()} else={
          <If when={preview()} else={<Loading />}>{item =>
            <Confirm app={app} preview={item()} done={done()} install={install} />
          }</If>
        }>{problem =>
          <FadeIn testID="extension-error" style={{ ...sheet(), padding: 21, gap: 16, alignItems: "center" }}>
            <Heading error={problem()} />
            <Text accessibilityLiveRegion="assertive" style={[type(), { textAlign: "center" }]}>{errors[problem()][1]}</Text>
            <Button label="关闭" testID="extension-close" onPress={app.back} />
          </FadeIn>
        }</If>
      </View>
    </Scroll>
  </View>;
}
