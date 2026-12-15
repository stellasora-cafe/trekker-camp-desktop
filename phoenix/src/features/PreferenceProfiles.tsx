// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, Picker, signal, Text, View } from "nsh";
import { Dialog, Input } from "nsh/base";
import type { AppModel } from "../app/model";
import { profileSession } from "../app/preferenceProfiles";
import { Button, Icon, Loading, MenuAction, Switch } from "../ui/control";
import { Popup } from "../ui/Popup";
import { reduceMotion } from "../ui/preferences";
import { center, colors, row, sheet, type } from "../ui/theme";
import { Choice, Folder } from "./AccountSettingsControls";

async function pickProfile() {
  const [picked] = await Picker.pickFiles({
    filters: [{ name: "设置的配置文件", extensions: ["misskeypreferences"] }], maxSize: 5_000_000,
  });
  if (!picked) return null;
  if (!picked.file) throw new Error("配置文件过大。");
  return picked.file.text();
}

type Prompt = "rename" | "restore" | "empty" | "unnamed";
const titles: Record<Prompt, string> = {
  rename: "配置文件名", restore: "请选择要恢复的备份",
  empty: "没有找到备份", unnamed: "需指定配置名以开启自动备份。",
};

export function PreferenceProfileMenu(p: { app: AppModel }) {
  const session = profileSession(p.app);
  const prompt = signal<Prompt | null>(null);
  const name = signal("");
  const keys = signal<string[]>([]);
  const selected = signal<string | null>(null);
  const cancel = () => prompt.set(null);
  let mounted = true;
  cleanup(() => { mounted = false; });
  const restore = () => session.run(async () => {
    const backups = await session.list();
    if (!mounted || !session.active()) return;
    keys.set(backups);
    selected.set(null);
    prompt.set(backups.length ? "restore" : "empty");
  });
  function confirm() {
    const mode = prompt();
    cancel();
    if (mode === "rename") void session.rename(name());
    if (mode === "restore" && selected() !== null) void session.restore(selected()!);
  }

  return <View>
    <Popup width={236} trigger={toggle => <MenuAction icon="settings-2" label="设置的配置文件"
      testID="settings-profiles" disabled={session.busy()} onPress={toggle} />}>
      {close => <View>
        <Text testID="profile-current" style={[type(12, colors().navText), {
          paddingHorizontal: 12, paddingVertical: 6, numberOfLines: 1,
        }]}>{session.name() || "(未命名)"}</Text>
        <MenuAction label="重命名" icon="pencil" testID="profile-rename" onPress={() => {
          close(); name.set(session.name()); prompt.set("rename");
        }} />
        <Switch label="自动备份" testID="profile-auto" enabled={session.auto()} style={{ paddingHorizontal: 12 }}
          onPress={() => {
            close();
            if (!session.name().trim()) prompt.set("unnamed");
            else void session.toggle();
          }} />
        <MenuAction label="导出" testID="profile-export" icon="download" onPress={() => { close(); void session.exportFile(); }} />
        <View style={{ height: 1, backgroundColor: colors().divider, marginVertical: 4 }} />
        <MenuAction label="从备份恢复" testID="profile-restore" icon="cloud-download" onPress={() => { close(); void restore(); }} />
        <MenuAction label="导入" testID="profile-import" icon="upload"
          onPress={() => { close(); void session.importFile(pickProfile); }} />
        <View style={{ height: 1, backgroundColor: colors().divider, marginVertical: 4 }} />
        <MenuAction label="管理配置文件..." icon="settings-cog" testID="profile-manage"
          onPress={() => { close(); p.app.openPage("/settings/profiles"); }} />
      </View>}
    </Popup>
    <If when={prompt()}>
      {mode => <Dialog testID={"profile-dialog-" + mode()} accessibilityLabel={titles[mode()]} onCancel={cancel}
        animation={reduceMotion() ? "none" : "fade"} backdropStyle={{ backgroundColor: colors().modal }}
        style={{ ...sheet(), margin: "auto", maxWidth: "95%", width: 390, padding: 24, gap: 16 }}>
        <If when={mode() === "unnamed" || mode() === "empty"}>
          <View style={center}><Icon name="alert-triangle" size={32} color={colors().accent} /></View>
        </If>
        <Text style={[type(16, colors().title, 700), { textAlign: "center" }]}>{titles[mode()]}</Text>
        <If when={mode() === "rename"}>
          <Text style={[type(), { textAlign: "center" }]}>{"请指定用于识别此设备的名称\n例如：“PC\"、“手机” 等"}</Text>
          <Input autoFocus testID="preference-profile-name" value={name()} onChange={e => name.set(e.value)}
            placeholder={session.name()} onSubmit={confirm} style={{ ...type(), backgroundColor: colors().bg,
              height: 42, paddingHorizontal: 10, borderRadius: 8, caretColor: colors().accent }} />
        </If>
        <If when={mode() === "restore"}>
          <Text style={type()}>ℹ️ 不建议在多个设备间共用同一个配置文件。 若想在多个设备间同步某些设置，请为每个设置打开 “多设备间同步” 选项。</Text>
          <Choice id="profile-selection" hiddenLabel label={titles.restore} value={selected()} change={v => selected.set(v)}
            options={Object.fromEntries(keys().map(key => [key, key]))} />
        </If>
        <If when={mode() === "empty"}><Text style={type()}>没有找到自动备份。若有手动保存备份文件，可将其导入来恢复。</Text></If>
        <View style={[row, center, { gap: 8 }]}>
          <Button round primary label="OK" testID="profile-ok" onPress={confirm} />
          <If when={mode() === "rename" || mode() === "restore"}>
            <Button round label="取消" testID="profile-cancel" onPress={cancel} />
          </If>
        </View>
      </Dialog>}
    </If>
  </View>;
}

export function PreferenceProfiles(p: { app: AppModel }) {
  const session = profileSession(p.app);
  const backups = signal<string[]>([]);
  const error = signal("");
  const loading = signal(true);
  let mounted = true;
  cleanup(() => { mounted = false; });
  void session.list().then(keys => {
    if (mounted && session.active()) backups.set(keys);
  }).catch(e => {
    if (mounted && session.active()) error.set(e instanceof Error ? e.message : "出错了");
  }).finally(() => { if (mounted) loading.set(false); });

  return <View style={{ gap: 12 }}>
    <If when={loading()}><Loading /></If>
    <If when={error()}><Text style={type(14, colors().error)}>{error()}</Text></If>
    <Each of={backups()} key={name => name}>{(name, index) =>
      <Folder id={"profile-folder-" + index()} label={name()}>
        {() => <Button danger label="删除" disabled={session.busy()} testID={"profile-delete-" + index()}
          onPress={() => {
            const selected = name();
            void session.remove(selected, () => {
              if (mounted) backups.update(list => list.filter(item => item !== selected));
            });
          }} />}
      </Folder>}
    </Each>
  </View>;
}
