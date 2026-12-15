// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Picker, signal, Text, View } from "nsh";
import type { AccountInfo, Archive, Importable } from "../camp/accountSettings";
import { Button, Icon, MenuAction, RemoteImage, Switch, type IconName } from "../ui/control";
import { Popup } from "../ui/Popup";
import { colors, fade, focus, row, type } from "../ui/theme";
import { absoluteTime } from "../ui/time";
import { dataset, Feature, Folder, Group, settingsError, Status, type Section } from "./AccountSettingsControls";
import { uploadLimits } from "./Rooms";
import { ChooseDrive } from "./RoomsChat";

const archives: [Archive, string, IconName][] = [
  ["notes", "所有帖子", "pencil"], ["favorites", "收藏的帖子", "star"], ["clips", "便签", "star"],
  ["following", "关注中", "users"], ["user-lists", "列表", "users"], ["mute", "隐藏", "user-off"],
  ["blocking", "屏蔽列表", "user-off"], ["antennas", "天线", "antenna"],
];

const policy: Record<Importable, string> = {
  following: "canImportFollowing", "user-lists": "canImportUserLists", mute: "canImportMuting",
  blocking: "canImportBlocking", antennas: "canImportAntennas",
};
function canImport(info: AccountInfo, kind: Archive): kind is Importable {
  return !info.movedTo && Object.hasOwn(policy, kind) && info.policies[policy[kind as Importable]] === true;
}

function Archives(p: Section & { info: AccountInfo }) {
  const muting = signal(false);
  const inactive = signal(false);
  const replies = signal(false);
  const drive = signal<Importable | null>(null);
  const s = p.s;
  function requestExport(kind: Archive) {
    void s.change(() => s.api.exportData(kind, muting(), inactive()), () => {
      if (s.current()) s.app.inform("已请求导出，这可能需要一段时间，导出的文件将保存至网盘中。");
    });
  }
  function requestImport(kind: Archive, fileId?: string) {
    if (!canImport(p.info, kind)) return;
    const withReplies = replies();
    void s.change(async () => {
      let id = fileId;
      if (!id) {
        const maxSize = uploadLimits(s.app.account()?.policies?.maxFileSizeMb).maxSize;
        const files = await Picker.pickFiles({ multiple: false, limit: 1, maxSize });
        if (!s.current() || !files.length) return false;
        if (!files[0].file) { s.app.inform("无法上传文件，超过文件大小限制。"); return false; }
        id = (await s.app.rooms().upload(null, files[0].file)).id;
      }
      if (!s.current()) return false;
      await s.api.importData(kind, id, withReplies);
      return true;
    }, submitted => {
      if (submitted && s.current()) s.app.inform("导入请求已提交，这可能需要花一点时间。");
    });
  }
  return <View style={{ gap: 10 }}>
    <Each of={archives} key={item => item[0]}>{item =>
      <Folder id={"archive-" + item()[0]} label={item()[1]} icon={item()[2]}>{() => <View style={{ gap: 8 }}>
        <Folder open id={"archive-export-" + item()[0]} label="导出" icon="download">{() => <View style={{ gap: 8 }}>
          <If when={item()[0] === "following"}>
            <Switch testID="archive-ignore-muted" label="排除已隐藏魔王" enabled={muting()} onPress={() => muting.update(v => !v)} />
            <Switch testID="archive-ignore-inactive" label="排除不活跃魔王" enabled={inactive()} onPress={() => inactive.update(v => !v)} />
          </If>
          <View style={row}><Button primary testID={"export-" + item()[0]} label="导出" icon="download"
            disabled={s.busy()} onPress={() => requestExport(item()[0])} /></View>
        </View>}</Folder>
        <If when={canImport(p.info, item()[0])}>
          <Folder open id={"archive-import-" + item()[0]} label="导入" icon="upload">{() => <View style={{ gap: 8 }}>
            <If when={item()[0] === "following"}>
              <Switch testID="archive-replies" label="在时间线中包含导入魔王的回复" enabled={replies()} onPress={() => replies.update(v => !v)} />
            </If>
            <View style={row}>
              <Popup trigger={toggle => <Button primary icon="upload" testID={"import-" + item()[0]} label="导入" disabled={s.busy()} onPress={toggle} />}>
                {close => <View>
                  <MenuAction icon="upload" label="本地上传" testID="archive-upload" onPress={() => { close(); requestImport(item()[0]); }} />
                  <MenuAction icon="cloud" label="从网盘中" testID="archive-choose" onPress={() => {
                    const kind = item()[0];
                    close();
                    if (canImport(p.info, kind)) drive.set(kind);
                  }} />
                </View>}
              </Popup>
            </View>
          </View>}</Folder>
        </If>
      </View>}</Folder>
    }</Each>
    <If when={drive()}>{kind => <ChooseDrive s={s} id="archive" close={() => drive.set(null)} pick={file => {
      const selected = kind();
      drive.set(null);
      requestImport(selected, file.id);
    }} />}</If>
  </View>;
}

function Other(p: Section & { info: AccountInfo }) {
  const s = p.s;
  const web = () => s.app.openExternal(s.app.origin() + "/settings/other");
  return <View style={{ gap: 12 }}>
    <Folder id="account-info" label="账户信息" icon="info-circle">{() => <View style={{ gap: 12 }}>
      <Text style={type(12, colors().navText)}>ID</Text>
      <Text style={type()}>{p.info.id}</Text>
      <Text style={type(12, colors().navText)}>注册于</Text>
      <Text style={type()}>{absoluteTime(p.info.createdAt)}</Text>
      <Folder id="account-policies" label="策略" icon="badges">{() =>
        <View style={{ gap: 6 }}>
          <Each of={Object.entries(p.info.policies)} key={entry => entry[0]}>{entry =>
            <Text style={type(13)}>{entry()[0] + " ... " + String(entry()[1] ?? "")}</Text>
          }</Each>
        </View>
      }</Folder>
    </View>}</Folder>
    <Folder id="account-roles" label="我的角色" icon="badges">{() =>
      <View style={{ gap: 8 }}>
        <Each of={p.info.roles} key={role => role.id}>{role =>
          <View role="button" accessibilityLabel={role().name} testID={"account-role-" + role().id}
            hoverStyle={{ backgroundColor: colors().tinted }} focusVisibleStyle={focus()}
            style={[fade(), { gap: 6, cursor: "pointer", padding: 12, borderRadius: 8, backgroundColor: colors().button }]}
            onPress={() => s.app.openPage("/roles/" + encodeURIComponent(role().id))}>
            <View style={[row, { gap: 8 }]}>
              <If when={role().iconUrl} else={<Icon name={role().isModerator || role().isAdministrator ? "shield" : "user"} size={16} />}>
                <RemoteImage url={role().iconUrl!} mode="contain" alt="" style={{ width: 18, height: 18 }} />
              </If>
              <Text style={[type(14, colors().title, 700), { flex: 1 }]}>{role().name}</Text>
            </View>
            <If when={role().description}><Text style={type(13)}>{role().description}</Text></If>
          </View>
        }</Each>
      </View>
    }</Folder>
    <Folder id="account-delete" label="永久注销账户" icon="alert-triangle">{() => <View style={{ gap: 12 }}>
      <Text style={type(13, colors().warning)}>删除账号是一个性能损耗较大的处理，如果账号持有的内容数量和上传的文件数量较多的话，完成需要花费一段时间。</Text>
      <Text style={type(13)}>账户删除完成后，将向注册的电子邮件地址发送通知。</Text>
      <Button danger icon="external-link" disabled={p.info.isDeleted} label={p.info.isDeleted ? "正在删除" : "请求删除账户"} onPress={web} />
    </View>}</Folder>
    <Group>
      <MenuAction icon="adjustments" label="注册表" testID="settings-registry" onPress={() => s.app.openPage("/registry")} />
      <If when={p.info.policies.chatAvailability !== "unavailable"}>
        <Button label="将所有心链标记为已读" testID="account-chat-read" disabled={s.busy()}
          onPress={() => void s.change(s.api.readAllChat, () => {
            void s.app.refreshAccount().catch(e => { if (s.current()) s.app.inform(settingsError(e)); });
          }, true)} />
      </If>
    </Group>
  </View>;
}

export function AccountData(p: Section & { other?: boolean }) {
  const source = dataset(p.s, () => p.s.api.accountInfo(p.s.id));
  return <View style={{ gap: 10 }}>
    <If when={!p.other}><Feature s={p.s} image="1f4e6" color="#ff9100" text="可在此导入或导出帐户数据的存档。" /></If>
    <Status source={source} />
    <If when={source.value()}>{me => p.other ? <Other s={p.s} info={me()} /> : <Archives s={p.s} info={me()} />}</If>
  </View>;
}
