// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Canvas, cleanup, colorScheme, createAnimatedValue, createMotion, effect, keymap, Scroll, signal, Text, View, WebView, windowSize } from "nsh";
import { Input } from "nsh/base";
import type { AppModel } from "../app/model";
import type { Note } from "../camp";
import { CampError } from "../camp/errors";
import { Button, Icon, Loading, MenuAction, Switch } from "../ui/control";
import { mediaHidden } from "../ui/media";
import { center, colors, fill, row, scrollbar, type } from "../ui/theme";
import { reduceMotion } from "../ui/preferences";
import { Choice } from "./AccountSettingsControls";
import { Panel } from "./ComposerDialogs";

type Props = { app: AppModel; note: Note; close(): void };
const message = (cause: unknown) => cause instanceof CampError ? cause.message : "操作失败，请重试。";

export function ChannelPin(p: Props & { testID: string }) {
  const busy = signal(false);
  const pins = signal<string[] | null>(null);
  const pinned = () => pins()?.includes(p.note.id);
  async function open() {
    if (busy()) return;
    const id = p.note.channel!.id;
    busy.set(true);
    try {
      const ids = pins();
      if (!ids) {
        pins.set(await p.app.postActions().channelPins(id));
        return;
      }
      const next = pinned() ? ids.filter(item => item !== p.note.id) : [...ids, p.note.id];
      p.close();
      await p.app.withDialog(p.app.postActions().setChannelPins(id, next));
    } catch (cause) {
      p.app.inform(message(cause));
    } finally {
      busy.set(false);
    }
  }
  return (
    <MenuAction icon={!pins() ? "device-tv" : pinned() ? "pinned-off" : "pin"} disabled={busy()}
      testID={p.testID + (pins() ? "-action" : "")} label={!pins() ? "频道" : pinned() ? "取消置顶" : "置顶"}
      hint={pins() ? p.note.channel!.name : undefined} onPress={open} />
  );
}

export function ReportNote(p: Props) {
  const source = p.note.url ?? p.note.uri;
  const comment = signal((source ? "Note: " + source + "\n" : "") + "Local Note: " + p.app.origin() + "/notes/" + p.note.id + "\n-----\n");
  const busy = signal(false);
  cleanup(keymap.bind("escape", p.close, { when: "always" }));
  async function send() {
    if (!comment() || busy() || !p.app.account() || p.app.account()?.id === p.note.userId) return;
    busy.set(true);
    try {
      await p.app.withDialog(p.app.discovery().changeProfile(p.note.userId, { kind: "report", comment: comment() }));
      p.app.inform("内容已发送。感谢您提交信息。");
      p.close();
    } catch (cause) {
      p.app.inform(message(cause));
    } finally {
      busy.set(false);
    }
  }
  return (
    <Panel title={"举报 @" + p.note.user.username} width={400} close={p.close}>
      <View style={{ padding: 24, gap: 12 }}>
        <Text style={type(14)}>详情</Text>
        <Input multiline autoFocus submitBehavior="newline" testID="note-report-comment" accessibilityLabel="详情"
          value={comment()} readonly={busy()} onChange={e => comment.set(e.value)}
          style={{ ...type(14), backgroundColor: colors().bg, borderRadius: 8, padding: 12, caretColor: colors().accent,
            height: Math.min(240, windowSize().height - 318), textAlignVertical: "top" }} />
        <Text style={type(12, colors().navText)}>请填写举报的详细原因。如果有对方发的帖子，请同时填写 URL 地址。</Text>
        <Button primary label="发送" busy={busy()} disabled={!comment() || busy()} onPress={send} testID="note-report-send" />
      </View>
    </Panel>
  );
}

type EmbedTarget = "notes" | "clips" | "user-timeline" | "tags";
type Options = { colorMode: "auto" | "light" | "dark"; rounded: boolean; border: boolean; header: boolean; maxHeight: string };
const modes = { auto: "将深色模式与设备设置同步", light: "浅色", dark: "深色" };

export function embedUrl(origin: string, kind: EmbedTarget, id: string, opts: Options, preview = false) {
  const height = Math.max(0, Number(opts.maxHeight));
  const params = [
    kind !== "notes" && !opts.header && "header=false",
    kind !== "notes" && opts.maxHeight && "maxHeight=" + (preview ? Math.min(height || 500, 700) : height),
    opts.colorMode !== "auto" && "colorMode=" + opts.colorMode,
    !opts.rounded && "rounded=false", !opts.border && "border=false",
  ].filter(Boolean).join("&");
  return origin + "/embed/" + kind + "/" + encodeURIComponent(id) + (params ? "?" + params : "");
}

function embedCode(origin: string, kind: EmbedTarget, id: string, opts: Options) {
  const src = embedUrl(origin, kind, id, opts);
  const key = "v1_" + Math.random().toString(36).slice(2);
  return '<iframe src="' + src + '" data-misskey-embed-id="' + key + '" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" ' +
    'style="border: none; width: 100%; max-width: 500px; height: 300px; color-scheme: light dark;"></iframe>\n' +
    '<script defer src="' + origin + '/embed.js"></script>';
}

export function EmbedNote(p: Props & { copy(text: string): void }) {
  return <EmbedDialog app={p.app} kind="notes" id={p.note.id} title={p.note.user.name || "@" + p.note.user.username}
    body={p.note.cw ?? p.note.text ?? p.note.files?.map(file => file.name).join(" ") ?? ""} close={p.close} copy={p.copy} />;
}

function PreviewStripes() {
  const offset = createAnimatedValue(0);
  effect(() => {
    if (reduceMotion() || mediaHidden()) return;
    void offset.keyframes([0, -20], { duration: 1200, iterations: "infinite", easing: "linear" });
    return () => { void offset.stop(); };
  });
  return <Canvas accessibilityElementsHidden style={{ ...fill, right: -20, bottom: -20, translate: [offset, offset], pointerEvents: "none" }}
    draw={(cx, size) => {
      // MkPreviewWithControls repeats two 20%-wide bands on each 20 px diagonal tile.
      cx.strokeStyle = colors().panel;
      cx.lineWidth = 8 / Math.SQRT2;
      cx.beginPath();
      for (let x = 16; x < size.width + size.height + 4; x += 20) {
        cx.moveTo(x, 0);
        cx.lineTo(x - size.height, size.height);
      }
      cx.stroke();
    }} />;
}

export function EmbedDialog(p: {
  app: AppModel; kind: EmbedTarget; id: string; title: string; body: string; close(): void; copy(text: string): void;
}) {
  cleanup(keymap.bind("escape", p.close, { when: "always" }));
  const opts = signal<Options>({ colorMode: "auto", rounded: true, border: true, header: true, maxHeight: "700" });
  const preview = signal(opts());
  const invalid = () => p.kind !== "notes" && !/^\d*$/.test(opts().maxHeight);
  const code = signal("");
  const height = () => Math.min(544, windowSize().height - 104);
  const compact = () => windowSize().width * 0.95 <= 800;
  const origin = p.app.origin();
  const url = () => embedUrl(origin, p.kind, p.id, preview(), true);
  const supported = signal(false);
  const loading = signal(false);
  const failed = signal(false);
  const phase = createMotion();
  const switching = signal(false);
  let disposed = false;
  cleanup(() => { disposed = true; });
  void WebView.available().then(ok => {
    if (ok && !disposed && !code() && !switching()) supported.set(true);
  }).catch(() => {});
  function apply() {
    preview.set(opts());
    failed.set(false);
  }
  async function generate() {
    if (switching() || loading() || invalid()) return;
    const result = embedCode(origin, p.kind, p.id, opts());
    const animated = !reduceMotion();
    switching.set(true);
    if (animated) await phase.play({ duration: 300, easing: [0, 0, 0.35, 1], keyframes: { opacity: [1, 0], translateX: [0, -50] } });
    if (disposed) return;
    code.set(result);
    if (animated) await phase.play({ duration: 300, easing: [0, 0, 0.35, 1], keyframes: { opacity: [0, 1], translateX: [50, 0] } });
  }
  const dark = () => (preview().colorMode === "auto" ? colorScheme() : preview().colorMode) === "dark";
  return (
    <Panel title="自定义嵌入代码" width={1000} close={p.close}>
      <View style={[phase.style, { height: height(), overflow: "hidden" }]}>
        <If when={code()} else={
          <View style={{ flex: 1, flexDirection: compact() ? "column" : "row" }}>
            <View style={[center, { flex: 1, overflow: "hidden", padding: 16, backgroundColor: colors().bg }]}>
              <PreviewStripes />
              <If when={supported() && !failed()} else={
                <View style={{ width: "100%", maxWidth: 500, padding: 20, gap: 14, borderRadius: preview().rounded ? 12 : 0,
                  backgroundColor: dark() ? "#1f2336" : "#ffffff", borderWidth: preview().border ? 1 : 0, borderColor: colors().divider }}>
                  <If when={preview().header}>
                    <Text style={type(14, dark() ? "#eef1ff" : "#36384a", 700)}>{p.title}</Text>
                  </If>
                  <Text style={[type(14, dark() ? "#eef1ff" : "#36384a"), { numberOfLines: 6 }]}>
                    {p.body || (!preview().header ? p.title : "")}
                  </Text>
                </View>
              }>
                <WebView testID="embed-preview" src={url()} allowOrigin={origin} incognito scrollable={false}
                  focusable={false} accessibilityElementsHidden style={{ width: "100%", maxWidth: 500,
                    height: (compact() ? height() / 2 : height()) - 32, pointerEvents: "none" }}
                  onLoadStart={() => loading.set(true)} onLoad={() => loading.set(false)} onError={() => { loading.set(false); failed.set(true); }} />
              </If>
              <View style={{ position: "absolute", top: 8, left: 8, backgroundColor: colors().panel, paddingHorizontal: 10,
                paddingVertical: 6, borderRadius: 6, pointerEvents: "none" }}><Text style={type(13)}>预览</Text></View>
              <If when={loading()}><View style={[fill, center, { backgroundColor: colors().panel, opacity: 0.7 }]}><Loading /></View></If>
            </View>
            <Scroll scrollbar={scrollbar()} style={compact() ? { flex: 1 } : { width: 400 }}>
              <View style={{ gap: 14, padding: 20 }}>
                <If when={p.kind !== "notes"}>
                  <Text style={type(14)}>最大高度</Text>
                  <Input testID="embed-height" accessibilityLabel="最大高度" value={opts().maxHeight}
                    onChange={e => opts.update(old => ({ ...old, maxHeight: e.value }))}
                    style={{ ...type(), height: 40, paddingHorizontal: 10, borderRadius: 8, backgroundColor: colors().bg }} />
                  <Text style={type(12, colors().navText)}>若将最大值设为 0 则不限制最大高度。为防止小工具无限增高，建议设置一下。</Text>
                </If>
                <Choice id="embed-color" label="主题" value={opts().colorMode} options={modes}
                  change={value => opts.update(old => ({ ...old, colorMode: value as Options["colorMode"] }))} />
                <If when={p.kind !== "notes"}>
                  <Switch label="显示标题" enabled={opts().header} onPress={() => opts.update(old => ({ ...old, header: !old.header }))} />
                </If>
                <Switch label="圆角" enabled={opts().rounded} onPress={() => opts.update(old => ({ ...old, rounded: !old.rounded }))} />
                <Switch label="外边框" enabled={opts().border} onPress={() => opts.update(old => ({ ...old, border: !old.border }))} />
                <If when={p.kind !== "notes" && Number(opts().maxHeight) === 0}>
                  <Text style={type(12, colors().warning)}>最大高度限制已禁用（0）。若这不是您想要的效果，请将最大高度设一个值。</Text>
                </If>
                <If when={p.kind !== "notes" && opts().maxHeight && (Number(opts().maxHeight) === 0 || Number(opts().maxHeight) > 700)}>
                  <Text style={type(12, colors().navText)}>由于超出了预览画面可显示的范围，因此显示内容会与实际嵌入时有所不同。</Text>
                </If>
                <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
                  <Button testID="embed-apply" label="应用预览" disabled={loading() || invalid() || switching()} onPress={apply} />
                  <Button primary label="生成嵌入代码" icon="arrow-right" testID="embed-generate"
                    disabled={loading() || invalid() || switching()} onPress={() => void generate()} />
                </View>
              </View>
            </Scroll>
          </View>
        }>
          <Scroll scrollbar={scrollbar()} style={{ flex: 1 }}>
            <View style={[center, { minHeight: height(), width: "100%", maxWidth: 700, alignSelf: "center", padding: 24, gap: 14 }]}>
              <View style={[center, { width: 64, height: 64, borderRadius: 32, backgroundColor: colors().tinted }]}>
                <Icon name="check" color={colors().accent} size={24} />
              </View>
              <Text style={type(18, colors().fg, 700)}>已生成代码</Text>
              <Text style={type(14)}>将生成的代码贴到网站上来使用。</Text>
              <View selectable style={{ padding: 16, borderRadius: 8, backgroundColor: colors().bg }}><Text style={type(13)}>{code()}</Text></View>
              <View style={[row, { gap: 12 }]}>
                <Button primary round label="复制" icon="copy" testID="embed-copy" onPress={() => p.copy(code())} />
                <Button round label="关闭" onPress={p.close} />
              </View>
            </View>
          </Scroll>
        </If>
      </View>
    </Panel>
  );
}
