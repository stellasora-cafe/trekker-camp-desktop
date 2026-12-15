// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { AudioPlayer, cleanup, Picker, Scroll, signal, Text, View } from "nsh";
import { Dialog, Slider } from "nsh/base";
import type { AppModel } from "../app/model";
import type { DriveFile } from "../camp/types";
import { normalizeSoundChoice, soundEvents, soundNames, soundSettings, type SoundChoice, type SoundEvent } from "../platform/sound";
import { Button, Icon, MenuAction, Switch, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { blurEffect, reduceMotion } from "../ui/preferences";
import { center, colors, row, scrollbar, sheet, type } from "../ui/theme";
import { accountScope, Choice, Feature, Folder, Group, settingsError, type Scope } from "./AccountSettingsControls";
import { uploadLimits } from "./Rooms";
import { ChooseDrive } from "./RoomsChat";

const labels: Record<SoundEvent, string> = {
  noteMy: "发帖", note: "帖子", notification: "通知", reaction: "添加回应", chatMessage: "心链",
};
const options: Record<string, string> = {
  none: "无", _driveFile_: "使用网盘内的音频", ...Object.fromEntries(soundNames.map(name => [name, name])),
};
const missing = "选择网盘上的文件";
const fileError = "无法读取声音。请更改设置。";
const longAudio = "使用长音频可能会影响 Misskey 的使用。即使这样也要继续吗？";

function Volume(p: { id: string; label: string; value: number; change(value: number): void }) {
  return <View style={{ gap: 8 }}>
    <View style={row}>
      <Text style={[type(), { flex: 1 }]}>{p.label}</Text>
      <Text style={type(13, colors().navText)}>{Math.floor(p.value * 100)}%</Text>
    </View>
    <Slider min={0} max={1} step={0.05} value={p.value} testID={p.id} accessibilityLabel={p.label}
      trackStyle={{ height: 32, paddingHorizontal: 16, justifyContent: "center" }}
      indicatorStyle={{ height: 3, borderRadius: 2, backgroundColor: colors().border }}
      rangeStyle={{ borderRadius: 2, backgroundColor: colors().accent }}
      thumbStyle={{ width: 19, height: 19, borderRadius: 10, backgroundColor: colors().accent }}
      onChange={e => { if (typeof e.value === "number") p.change(e.value); }} />
  </View>;
}

type SoundScope = Pick<Scope, "app" | "id" | "owns" | "current">;
function Editor(p: { s: SoundScope; id: string; value: SoundChoice; save(choice: SoundChoice): void; close?(): void }) {
  const app = p.s.app;
  const id = p.id;
  const saved = () => p.value;
  const draft = signal<SoundChoice>(saved());
  const file = signal<DriveFile | undefined>(undefined);
  const failed = signal(false);
  const busy = signal(false);
  const picking = signal(false);
  const pending = signal<DriveFile | null>(null);
  const changed = () => draft().type !== saved().type || draft().fileId !== saved().fileId || draft().volume !== saved().volume;
  let mounted = true;
  let probe: AudioPlayer | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function stopProbe() {
    clearTimeout(timer);
    probe?.dispose();
    probe = undefined;
  }
  cleanup(() => { mounted = false; stopProbe(); });
  const current = () => mounted && p.s.current();

  async function restore(fileId: string) {
    busy.set(true);
    try {
      const value = await app.rooms().file(fileId, p.s.id);
      if (!current()) return;
      if (value.type.startsWith("audio/") && app.asset(value.url)) file.set(value);
      else failed.set(true);
    } catch {
      if (current()) failed.set(true);
    } finally {
      if (current()) busy.set(false);
    }
  }
  const initial = draft();
  if (initial.type === "_driveFile_" && initial.fileId) void restore(initial.fileId);

  function select(value: DriveFile) {
    pending.set(null);
    failed.set(false);
    file.set(value);
    draft.set({ type: "_driveFile_", fileId: value.id, volume: draft().volume });
  }
  function pick(value: DriveFile) {
    picking.set(false);
    if (!current()) return;
    if (!value.type.startsWith("audio/")) {
      app.inform("不支持此文件\n请选择音频文件");
      return;
    }
    const url = app.asset(value.url);
    if (!url) { app.inform(fileError); return; }
    busy.set(true);
    let done = false;
    function finish(seconds: number) {
      if (done || !current()) return;
      done = true;
      stopProbe();
      busy.set(false);
      if (seconds >= 2) pending.set(value);
      else select(value);
    }
    try {
      probe = new AudioPlayer(url);
      probe.on("load", e => finish(e.duration));
      probe.on("error", () => finish(0));
      timer = setTimeout(() => finish(0), 10000);
      probe.preload();
    } catch { finish(0); }
  }
  async function upload() {
    busy.set(true);
    try {
      const { maxSize } = uploadLimits(app.account()?.policies?.maxFileSizeMb);
      const [chosen] = await Picker.pickFiles({ multiple: false, limit: 1, maxSize });
      if (!current() || !chosen) return;
      if (!chosen.file) { app.inform("无法上传文件，超过文件大小限制。"); return; }
      pick(await app.rooms().upload(null, chosen.file));
    } catch (e) {
      if (current()) app.inform(settingsError(e));
    } finally {
      if (current() && !probe) busy.set(false);
    }
  }

  function submit(save: boolean) {
    if (!current() || busy()) return;
    const choice = draft();
    if (choice.type === "_driveFile_" && !file()) { app.inform(missing); return; }
    if (!save) { void app.sound.preview(choice, file()); return; }
    if ((!changed() && !p.close) || failed()) return;
    p.save(choice);
  }

  const fields = () => <View style={{ gap: 16 }}>
    <Choice id={id + "-type"} label="提示音" options={options} value={draft().type ?? "none"} disabled={busy()} search
      change={value => {
        failed.set(false);
        file.set(undefined);
        draft.set({ type: value === "none" ? null : value as SoundChoice["type"], volume: draft().volume });
      }} />
    <If when={draft().type === "_driveFile_"}>
      <View style={p.close ? { gap: 8, alignItems: "flex-start" } : [row, { gap: 8 }]}>
        <Popup trigger={toggle => <Button primary round testID={id + "-file"} label="选择文件" onPress={toggle} busy={busy()} />}>
          {close => <View>
            <MenuAction icon="upload" testID={id + "-upload"} label="本地上传" onPress={() => { close(); void upload(); }} />
            <MenuAction icon="cloud" testID={id + "-choose"} label="从网盘中" onPress={() => { close(); picking.set(true); }} />
          </View>}
        </Popup>
        <Text style={[type(14, failed() ? colors().error : file() ? colors().fg : colors().warning, file() ? 400 : 700),
          { flex: p.close ? undefined : 1, numberOfLines: 1 }]}>{failed() ? fileError : file()?.name || (p.close ? "未选择文件" : missing)}</Text>
      </View>
    </If>
    <Volume id={id + "-volume"} label="音量" value={draft().volume} change={volume => draft.set({ ...draft(), volume })} />
    <View style={[row, { gap: 8 }]}>
      <Button label="试听" testID={id + "-listen"} icon={p.close ? undefined : "player-play"} disabled={busy()} onPress={() => submit(false)} />
      <If when={!p.close}>
        <Button label="保存" testID={id + "-save"} primary icon="check" disabled={busy() || failed() || !changed()} onPress={() => submit(true)} />
      </If>
    </View>
    <If when={picking()}>
      <ChooseDrive s={p.s} id={id} close={() => picking.set(false)} pick={pick} />
    </If>
    <If when={pending()}>{value =>
      <Dialog testID={id + "-duration"} role="alertdialog" accessibilityLabel="音频过长" accessibilityDescription={longAudio}
        onCancel={() => pending.set(null)} backdropStyle={{ backgroundColor: colors().modal }}
        style={{ ...sheet(), alignItems: "center", margin: "auto", width: 380, maxWidth: "90%", padding: 32, gap: 16 }}>
        <Icon name="info-triangle" color={colors().warning} size={40} />
        <Text style={type(16, colors().title, 700)}>音频过长</Text>
        <Text style={[type(), { textAlign: "center" }]}>{longAudio}</Text>
        <View style={[row, center, { gap: 8 }]}>
          <Button primary round testID={id + "-continue"} label="继续" onPress={() => select(value())} />
          <Button round testID={id + "-cancel"} label="取消" onPress={() => pending.set(null)} />
        </View>
      </Dialog>
    }</If>
  </View>;
  if (!p.close) return fields();
  return <Dialog testID={id + "-dialog"} role="dialog" accessibilityLabel="提示音" onCancel={p.close}
    animation={reduceMotion() ? "none" : "fade"} backdropStyle={{ backgroundColor: colors().modal, backdropFilter: blurEffect(4) }}
    style={{ ...sheet(), width: 450, maxWidth: "92%", maxHeight: "90%", margin: "auto", overflow: "hidden" }}>
    <View style={[row, { height: 46, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: colors().divider }]}>
      <Tool testID={id + "-close"} icon="x" label="关闭" onPress={p.close} />
      <Text style={[type(15, colors().title, 700), { flex: 1, textAlign: "center" }]}>提示音</Text>
      <Button label="完成" testID={id + "-save"} primary round icon="check" style={{ height: 32 }}
        disabled={busy() || failed()} onPress={() => submit(true)} />
    </View>
    <Scroll style={{ flexShrink: 1 }} scrollbar={scrollbar()} smoothWheel contentStyle={{ padding: 24 }}>{fields()}</Scroll>
  </Dialog>;
}

export function DeckSoundSettings(p: {
  app: AppModel; columnId: string; value?: SoundChoice; close(): void; save(choice: SoundChoice): void;
}) {
  const app = p.app;
  const id = app.account()!.id;
  const origin = app.origin();
  const owns = () => app.account()?.id === id && app.origin() === origin;
  const current = () => owns() && app.page() === "timeline" && app.ui().ui === "deck";
  return <Editor s={{ app, id, owns, current }} id={"deck-sound-" + p.columnId}
    value={normalizeSoundChoice(p.value)} close={p.close} save={p.save} />;
}

export function SoundSettings(p: { app: AppModel }) {
  const s = accountScope(p.app, "/settings/sounds");
  const prefs = () => s.app.ui().sounds;
  const reset = signal(0);
  function update(change: Partial<ReturnType<typeof soundSettings>>) {
    s.app.setUi({ sounds: { ...prefs(), ...change } });
  }
  function save(event: SoundEvent, choice: SoundChoice) {
    update({ on: { ...prefs().on, [event]: choice } });
    void s.app.withDialog(Promise.resolve());
  }
  return <View style={{ gap: 16 }}>
    <Feature s={s} image="1f50a" color="#ff006f" text="可在此设置客户端播放的声音。" />
    <Group>
      <Switch label="静音" testID="sound-mute" enabled={prefs().notUseSound}
        onPress={() => update({ notUseSound: !prefs().notUseSound })} />
      <Switch label="仅在使用 Misskey 时发出音效" testID="sound-active" enabled={prefs().useSoundOnlyWhenActive}
        onPress={() => update({ useSoundOnlyWhenActive: !prefs().useSoundOnlyWhenActive })} />
      <Volume id="sound-master" label="主音量" value={prefs().masterVolume} change={masterVolume => update({ masterVolume })} />
    </Group>
    <Text style={type(14, colors().navText, 600)}>提示音</Text>
    <View style={{ gap: 8 }}>
      <Each of={soundEvents} key={event => event}>{event =>
        <Folder id={"sound-" + event()} label={labels[event()]} hint={options[prefs().on[event()].type ?? "none"]}>
          {() => <Each of={[reset()]} key={key => key}>{() =>
            <Editor s={s} id={"sound-" + event()} value={prefs().on[event()]} save={choice => save(event(), choice)} />
          }</Each>}
        </Folder>
      }</Each>
    </View>
    <Button icon="reload" label="默认" danger testID="sound-reset" style={{ alignSelf: "flex-start" }} onPress={() => {
      update({ on: soundSettings().on });
      reset.update(value => value + 1);
    }} />
  </View>;
}
