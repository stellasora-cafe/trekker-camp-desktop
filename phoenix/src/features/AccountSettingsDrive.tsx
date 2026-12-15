// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Clipboard, Scroll, signal, Text, View } from "nsh";
import { Dialog } from "nsh/base";
import type { FileInfo, SortFile } from "../camp/accountSettings";
import { validDriveName } from "../camp/rooms";
import { Button, Empty, Icon, MenuAction, RemoteImage, Tip, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { center, colors, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { absoluteTime } from "../ui/time";
import { Choice, dataset, Entry, Feature, Group, SettingSwitch, Status, type Section } from "./AccountSettingsControls";

function bytes(value: number, digits = 0) {
  if (!value) return "0";
  const index = Math.max(0, Math.floor(Math.log(Math.abs(value)) / Math.log(1024)));
  return Number((value / 1024 ** index).toFixed(digits)) + ["B", "KB", "MB", "GB", "TB", "PB", "EB"][index];
}
function Meter(p: { size: number; total: number }) {
  const ratio = () => p.total ? Math.max(0, Math.min(1, p.size / p.total)) : 0;
  return <View style={{ height: 12, borderRadius: 6, overflow: "hidden", backgroundColor: colors().divider }}>
    <View style={{ width: ((100 * ratio()) + "%") as `${number}%`, height: 12, backgroundColor: "hsl(" + (180 - 180 * ratio()) + ",70%,50%)" }} />
  </View>;
}
function DriveStats(p: Section) {
  const chart = dataset(p.s, async () => {
    const result = await p.s.api.driveChart(p.s.id);
    const rows = result.incSize.map((v, i) => ({ i, added: Math.abs(v), removed: Math.abs(result.decSize[i] ?? 0) })).reverse();
    return { rows, max: Math.max(1, ...rows.map(r => r.added + r.removed)) };
  });
  return <Group label="统计">
    <Status source={chart} />
    <If when={chart.value()}>{data =>
      <View style={[row, { height: 92, alignItems: "flex-end", gap: 2, borderBottomWidth: 1, borderColor: colors().divider }]}>
        <Each of={data().rows} key={r => r.i}>{r => {
          const label = () => absoluteTime(Date.now() - r().i * 86400000).split(" ")[0] + "   +" + bytes(r().added) + "   −" + bytes(r().removed);
          return <View style={{ flex: 1, height: 90, justifyContent: "flex-end" }} accessibilityLabel={label()} tooltip={<Tip text={label()} />}>
            <View style={{ height: 90 * r().removed / data().max, backgroundColor: colors().love }} />
            <View style={{ height: 90 * r().added / data().max, backgroundColor: colors().accent }} />
          </View>;
        }}</Each>
      </View>}
    </If>
  </Group>;
}

export function DriveSettings(p: Section) {
  const info = dataset(p.s, p.s.api.usage);
  return <View style={{ gap: 16 }}>
    <Feature s={p.s} image="2601" color="#0059ff" text="可在此管理和设置网盘、确认使用量及配置上传文件的设置。" />
    <Group label="使用量">
      <Status source={info} />
      <If when={info.value()}>{drive => <View style={{ gap: 14 }}>
        <Meter size={drive().usage} total={drive().capacity} />
        <View style={[row, { justifyContent: "space-around" }]}>
          <Text style={type()}>{"容量  " + bytes(drive().capacity, 1)}</Text>
          <Text style={type()}>{"已使用  " + bytes(drive().usage, 1)}</Text>
        </View>
      </View>}</If>
    </Group>
    <DriveStats s={p.s} />
    <Group label="常规设置">
      <MenuAction icon="trash" testID="settings-cleaner" label="网盘整理" onPress={() => p.s.app.openPage("/settings/drive/cleaner")} />
      <SettingSwitch s={p.s} name="alwaysMarkNsfw" label="默认将媒体文件标记为敏感内容" />
      <SettingSwitch s={p.s} name="autoSensitive" label="自动 NSFW 识别"
        note="使用机器学习在可用时自动使用 NSFW 标记来标记媒体。即使您关闭此功能，根据服务器的不同，它仍然可能会自动设置。" />
    </Group>
  </View>;
}

function FileDialog(p: { file: FileInfo; caption: boolean; close(): void; save(value: string): void }) {
  const text = signal(p.caption ? p.file.comment ?? "" : p.file.name);
  const label = p.caption ? "添加描述" : "重命名文件";
  const composing = signal(false);
  return <Dialog testID="cleaner-dialog" accessibilityLabel={label} onCancel={p.close} closeOnEscape={!composing()}
    backdropStyle={{ backgroundColor: colors().modal }} style={{ ...sheet(), margin: "auto", width: 400, maxWidth: "92%", gap: 14, padding: 20 }}>
    <Text style={type(16, colors().title, 700)}>{label}</Text>
    <Entry id="file-value" label={label} value={text()} set={text.set} multiline={p.caption} composition={composing.set} />
    <View style={[row, center, { gap: 8 }]}>
      <Button primary label="OK" disabled={composing() || (!p.caption && !validDriveName(text(), true))} onPress={() => p.save(text())} />
      <Button label="取消" onPress={p.close} />
    </View>
  </Dialog>;
}

export function DriveCleaner(p: Section) {
  const sort = signal<SortFile>("+size");
  const cursors = signal<string[]>([]);
  const info = dataset(p.s, p.s.api.usage);
  const files = dataset(p.s, () => p.s.api.files(sort(), cursors().at(-1)));
  const editing = signal<{ file: FileInfo; caption: boolean } | null>(null);
  function page(path: string[]) {
    cursors.set(path);
    files.value.set(null);
    void files.reload();
  }
  function edit(file: FileInfo, patch: { name?: string; comment?: string | null; isSensitive?: boolean }) {
    editing.set(null);
    void p.s.change(() => p.s.api.editFile(file.id, patch), updated => {
      files.value.update(rows => rows?.map(f => f.id === file.id ? updated : f) ?? []);
    });
  }
  function remove(file: FileInfo) {
    p.s.ask("delete-file", "确认删除文件 “" + file.name + "” 吗？使用此文件的帖子也将被删除。", () =>
      void p.s.change(() => p.s.api.deleteFile(file.id), () => {
        page(files.value()?.length === 1 ? cursors().slice(0, -1) : cursors());
        void info.reload();
      }, true));
  }
  return <View style={{ gap: 14 }}>
    <Choice id="cleaner-sort" value={sort()} label="排序" disabled={p.s.busy() || files.pending()}
      options={{ "+size": "按大小降序排列", "-createdAt": "按添加日期降序排列" }}
      change={v => { sort.set(v as SortFile); page([]); }} />
    <Status source={info} />
    <Status source={files} />
    <If when={files.value()?.length === 0}><Empty icon="cloud" label="网盘中无文件" /></If>
    <Each of={files.value() ?? []} key={f => f.id}>{file =>
      <Popup trigger={toggle => <View testID={"cleaner-" + file().id} role="button" accessibilityLabel={file().name}
        disabled={p.s.busy()} onPress={toggle} focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().tinted }}
        style={[row, { ...sheet(), cursor: "pointer", gap: 12, padding: 10 }]}>
        <If when={!file().isSensitive && !!file().thumbnailUrl} else={
          <View style={[center, { width: 84, height: 84 }]}>
            <Icon name={file().isSensitive ? "eye-off" : "file"} size={24} />
            <If when={file().isSensitive}><Text style={type(12)}>敏感内容</Text></If>
          </View>
        }>
          <RemoteImage url={file().thumbnailUrl!} alt={file().name} mode="contain" style={{ width: 84, height: 84 }} />
        </If>
        <View style={{ flex: 1, gap: 5 }}>
          <Text style={[type(14, colors().title, 600), { numberOfLines: 2 }]}>{file().name}</Text>
          <Text style={type(13)}>{file().type + "    " + bytes(file().size)}</Text>
          <Text style={type(12, colors().navText)}>{"注册于  " + absoluteTime(file().createdAt)}</Text>
          <If when={sort() === "+size"}><Meter size={file().size} total={info.value()?.usage ?? 0} /></If>
        </View>
      </View>}>
        {close => <Scroll style={{ maxHeight: 320 }} scrollbar={scrollbar()}>
          <MenuAction icon="info-circle" label="详情" onPress={() => { close(); p.s.app.openPage("/my/drive/file/" + file().id); }} />
          <MenuAction icon="pencil" label="重命名" onPress={() => { close(); editing.set({ file: file(), caption: false }); }} />
          <MenuAction icon={file().isSensitive ? "eye" : "eye-off"} label={file().isSensitive ? "取消标记为敏感内容" : "标记为敏感内容"}
            testID={"sensitivity-" + file().id} onPress={() => { close(); edit(file(), { isSensitive: !file().isSensitive }); }} />
          <MenuAction icon="file-text" label="添加描述" onPress={() => { close(); editing.set({ file: file(), caption: true }); }} />
          <MenuAction icon="link" label="复制链接" onPress={() => { close(); void Clipboard.writeText(file().url); }} />
          <MenuAction icon="download" label="下载" onPress={() => { close(); p.s.app.openExternal(file().url); }} />
          <MenuAction icon="trash" label="删除" testID={"cleaner-delete-" + file().id} danger onPress={() => { close(); remove(file()); }} />
        </Scroll>}
      </Popup>
    }</Each>
    <If when={!!cursors().length || files.value()?.length === 10}>
      <View style={[row, center, { gap: 8 }]}>
        <Tool label="上一页" icon="chevron-left" disabled={!cursors().length || files.pending() || p.s.busy()} onPress={() => page(cursors().slice(0, -1))} />
        <Tool label="下一页" icon="chevron-right" disabled={files.value()?.length !== 10 || files.pending() || p.s.busy()}
          onPress={() => page([...cursors(), files.value()!.at(-1)!.id])} />
      </View>
    </If>
    <If when={editing()}>{editState => <FileDialog file={editState().file} caption={editState().caption} close={() => editing.set(null)}
      save={value => edit(editState().file, editState().caption ? { comment: value || null } : { name: value })} />}</If>
  </View>;
}
