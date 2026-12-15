// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Clipboard, signal, Text, View } from "nsh";
import type { Bulletin, Publication, Report } from "../camp/administration";
import { Button, MenuAction, Switch, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { RichText } from "../ui/RichText";
import { colors, row, type } from "../ui/theme";
import { absoluteTime } from "../ui/time";
import { Choice, Entry, Folder, Group } from "./AccountSettingsControls";
import { handle, NoteEditor, PageControls, pages, type Panel } from "./AdministrationControls";

function Case(p: Panel & { report: Report; reload(): void }) {
  const item = p.report;
  const s = p.s;
  const note = signal(item.moderationNote ?? "");
  function resolve(as: "accept" | "reject" | null) {
    void s.change(() => s.admin.resolve(item, as), p.reload, true);
  }
  async function save(text: string) {
    await s.admin.reportNote(item.id, text);
    if (s.owns()) note.set(text);
  }
  return <Folder id={"case-" + item.id} label={handle(item.targetUser) + " (by " + handle(item.reporter) + ")"}
    icon={!item.resolved ? "exclamation-circle" : item.resolvedAs === "accept" ? "check" : item.resolvedAs === "reject" ? "x" : "slash"}>
    {() => <View style={{ gap: 10 }}>
      <Text style={type(12, colors().navText)}>{absoluteTime(item.createdAt)}</Text>
      <MenuAction icon="user" label={"对象    " + handle(item.targetUser)} onPress={() => s.app.openPage("/admin/user/" + item.targetUserId)} />
      <If when={!!item.heartlink}>
        <MenuAction icon="external-link" label="心链端到端加密案件审核" testID={"case-heartlink-" + item.id} onPress={() => s.web()} />
      </If>
      <Folder id={"case-details-" + item.id} open label="详情" icon="message-2">{() =>
        <RichText text={item.comment} origin={s.app.origin()} open={s.app.openPage} size={14} />
      }</Folder>
      <MenuAction icon="user" label={"举报者    " + handle(item.reporter)} onPress={() => s.app.openPage("/admin/user/" + item.reporterId)} />
      <Folder id={"case-note-" + item.id} label="管理笔记" icon="message-2" hint={note() ? "..." : "无"}>{() =>
        <NoteEditor s={s} id={"report-note-" + item.id} value={note()} save={save} dialog />
      }</Folder>
      <If when={item.assignee}>{user => <Text style={type()}>{"监察员    " + handle(user())}</Text>}</If>
      <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
        <If when={!item.resolved && !item.heartlink}>
          <Button label="解决 (认可)" icon="check" testID={"accept-" + item.id} disabled={s.busy()} onPress={() => resolve("accept")} />
          <Button label="解决 (驳回)" icon="x" testID={"reject-" + item.id} disabled={s.busy()} onPress={() => resolve("reject")} />
          <Button label="解决 (其他)" icon="slash" testID={"other-" + item.id} disabled={s.busy()} onPress={() => resolve(null)} />
        </If>
        <Popup trigger={toggle => <Tool icon="dots" label="更多" onPress={toggle} />}>
          {close => <View>
            <MenuAction icon="hash" label="Copy ID" onPress={() => { close(); void Clipboard.writeText(item.id); }} />
            <MenuAction icon="copy" label="Copy JSON" onPress={() => { close(); void Clipboard.writeText(JSON.stringify(item, null, "\t")); }} />
          </View>}
        </Popup>
      </View>
    </View>}
  </Folder>;
}

export function Reports(p: Panel) {
  const state = signal("unresolved");
  const category = signal("all");
  const list = pages(p.s, cursor => p.s.admin.reports(state(), "combined", "combined", category() === "heartlink", cursor));
  return <View style={{ gap: 10 }}>
    <Group>
      <View style={row}><Button primary label="通知设置" testID="admin-report-recipients" onPress={() => p.s.app.openPage("/admin/abuse-report-notification-recipient")} /></View>
      <View style={[row, { gap: 10, flexWrap: "wrap" }]}>
        <View style={{ flex: 1, minWidth: 110 }}>
          <Choice id="reports-state" label="状态" value={state()} change={v => { state.set(v); list.reset(); }}
            options={{ all: "全部", unresolved: "未解决", resolved: "已解决" }} />
        </View>
        <View style={{ flex: 1, minWidth: 206 }}>
          <Choice id="reports-kind" label="心链端到端加密案件审核" value={category()} change={v => { category.set(v); list.reset(); }}
            options={{ all: "全部举报", heartlink: "心链加密案件", legacy: "普通举报" }} />
        </View>
      </View>
    </Group>
    <Each of={list.rows().filter(item => category() === "all" || !!item.heartlink === (category() === "heartlink"))} key={item => item.id}>{item =>
      <Case s={p.s} report={item()} reload={list.reload} />
    }</Each>
    <PageControls id="reports" list={list} />
  </View>;
}

export function localTime(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const two = (n: number) => String(n).padStart(2, "0");
  return date.getFullYear() + "-" + two(date.getMonth() + 1) + "-" + two(date.getDate()) +
    "T" + two(date.getHours()) + ":" + two(date.getMinutes());
}
export function archiveTime(value: string, original?: string | null) {
  if (!value) return null;
  if (original && value === localTime(original)) return new Date(original).getTime();
  const normalized = value.trim().replace(" ", "T");
  const date = new Date(normalized);
  return Number.isFinite(date.getTime()) && localTime(date.toISOString()) === normalized ? date.getTime() : NaN;
}

function Editor(p: Panel & { item?: Bulletin; reload(): void; close?(): void }) {
  const item = p.item;
  const s = p.s;
  const title = signal(item?.title ?? "New announcement");
  const text = signal(item?.text ?? "");
  const image = signal(item?.imageUrl ?? "");
  const archive = signal(localTime(item?.autoArchiveAt));
  const icon = signal<Publication["icon"]>(item?.icon ?? "info");
  const display = signal<Publication["display"]>(item?.display ?? "normal");
  const existing = signal(!!item?.forExistingUsers);
  const silence = signal(!!item?.silence);
  const confirm = signal(!!item?.needConfirmationToRead);
  const id = "announcement-" + (item?.id ?? "new");
  function save(active?: boolean) {
    let autoArchiveAt = archiveTime(archive(), item?.autoArchiveAt);
    if (autoArchiveAt !== null && (!Number.isFinite(autoArchiveAt) || (!item && autoArchiveAt <= Date.now()))) {
      s.app.inform("请指定晚于当前时间的值。");
      return;
    }
    if (active && autoArchiveAt !== null && autoArchiveAt <= Date.now()) autoArchiveAt = null;
    const data = { title: title(), text: text(), imageUrl: image() || null, icon: icon(), display: display(),
      forExistingUsers: existing(), silence: silence(), needConfirmationToRead: confirm(), autoArchiveAt };
    void s.change<unknown>(() => item ? s.admin.updateAnnouncement(item.id, { ...data, isActive: active ?? item.isActive }) :
      s.admin.createAnnouncement(data), p.reload, true);
  }
  function remove() {
    if (item) s.ask(id + "-remove", "要删掉「" + title() + "」吗？", () =>
      void s.change(() => s.admin.deleteAnnouncement(item.id), p.reload));
  }
  return <Folder id={id} label={title()} open={!item} icon={icon() === "info" ? "info-circle" : icon() === "warning" ? "alert-triangle" : icon() === "error" ? "alert-circle" : "check"}
    hint={item?.autoArchiveAt ? absoluteTime(item.autoArchiveAt) : undefined}>{() => <View style={{ gap: 12 }}>
      <Text style={type()}>标题</Text>
      <Entry label="标题" id={id + "-title"} value={title()} set={title.set} locked={s.busy()} />
      <Text style={type()}>文本</Text>
      <Entry label="文本" id={id + "-text"} value={text()} set={text.set} multiline locked={s.busy()} />
      <If when={text()}><RichText text={text()} origin={s.app.origin()} open={s.app.openPage} size={14} /></If>
      <Text style={type()}>图片 URL</Text>
      <Entry label="图片 URL" id={id + "-url"} value={image()} set={image.set} locked={s.busy()} />
      <Text style={type()}>自动存档时间</Text>
      <Entry label="自动存档时间" id={id + "-at"} placeholder="YYYY-MM-DD HH:mm" value={archive()} set={archive.set} locked={s.busy()} />
      <Text style={type(12, colors().navText)}>当超过指定的时间时，此通知将自动存档。留空则不自动存档。</Text>
      <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
        <View style={{ flex: 1, minWidth: 105 }}>
          <Choice id={id + "-icon"} label="头像" options={{ info: "信息", warning: "警告", error: "错误", success: "成功" }}
            value={icon()} change={v => icon.set(v as Publication["icon"])} />
        </View>
        <View style={{ flex: 1, minWidth: 110 }}>
          <Choice id={id + "-display"} label="显示" options={{ normal: "正常", banner: "横幅", dialog: "对话框" }}
            value={display()} change={v => display.set(v as Publication["display"])} />
        </View>
      </View>
      <If when={display() === "dialog"}><Text style={type(13, colors().warning)}>同时存在 2 个或以上的对话框公告极有可能对使用体验产生负面的影响，建议谨慎使用。</Text></If>
      <Switch label="仅限现有用户" enabled={existing()} onPress={() => existing.update(v => !v)} disabled={s.busy()} />
      <Switch label="不发送通知" enabled={silence()} onPress={() => silence.update(v => !v)} disabled={s.busy()} testID={id + "-silence"} />
      <Switch label="需要确认才能标记为已读" enabled={confirm()} onPress={() => confirm.update(v => !v)} disabled={s.busy()} />
      <If when={!!item?.reads}><Text style={type(12, colors().navText)}>{item?.reads + "人已读"}</Text></If>
      <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
        <Button primary label="保存" icon="check" testID={id + "-save"} disabled={s.busy()} onPress={() => save()} />
        <If when={!!item} else={<Button label="取消" disabled={s.busy()} onPress={() => p.close?.()} />}>
          <Button label={item?.isActive ? "归档" : "取消归档"} icon="archive" disabled={s.busy()} testID={id + "-archive"}
            onPress={() => save(!item?.isActive)} />
          <Button danger label="删除" icon="trash" disabled={s.busy()} testID={id + "-remove"} onPress={remove} />
        </If>
      </View>
    </View>}</Folder>;
}

export function Bulletins(p: Panel) {
  const status = signal("active");
  const creating = signal(false);
  const list = pages(p.s, cursor => p.s.admin.announcements(status(), cursor));
  function reset() { creating.set(false); list.reset(); }
  return <View style={{ gap: 10 }}>
    <Group>
      <View style={row}><Button primary label="新建" icon="plus" testID="admin-add-announcement" disabled={creating() || p.s.busy()}
        onPress={() => creating.set(true)} /></View>
      <If when={status() === "active" && list.rows().length > 5}>
        <Text style={type(13, colors().warning)}>若有大量活动公告，可能会造成使用体验下降。请考虑归档已完成的公告。</Text>
      </If>
      <Choice id="announcement-status" label="筛选" options={{ active: "活动", archived: "已归档" }} disabled={p.s.busy()}
        value={status()} change={v => { status.set(v); reset(); }} />
    </Group>
    <If when={creating()}><Editor s={p.s} reload={reset} close={() => creating.set(false)} /></If>
    <Each of={list.rows()} key={item => item.id}>{item => <Editor s={p.s} item={item()} reload={list.reload} />}</Each>
    <PageControls id="bulletins" list={list} />
  </View>;
}
