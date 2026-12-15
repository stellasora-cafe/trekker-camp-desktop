// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, Scroll, signal, Text, View, windowSize } from "nsh";
import { Input } from "nsh/base";
import { restoreContent } from "../app/composer";
import type { AppModel } from "../app/model";
import type { Note, Page } from "../camp";
import { CampError } from "../camp/errors";
import type { ServerDraft } from "../camp/postActions";
import { Confirm } from "../ui/Confirm";
import { Button, Icon, Loading, MenuAction, Tool } from "../ui/control";
import { RichText } from "../ui/RichText";
import { center, colors, row, scrollbar, type } from "../ui/theme";
import { absoluteTime } from "../ui/time";
import { Panel } from "./ComposerDialogs";
import { dateParts, pollDate } from "./ComposerPoll";
import { visibility } from "./NoteCard";

type Props = { app: AppModel; close(): void };

export function Schedule(p: Props) {
  const initial = dateParts(p.app.draft().scheduledAt ?? Date.now());
  const day = signal(initial.day);
  const time = signal(initial.time);
  const value = () => pollDate(day(), time());
  const style = () => ({ ...type(), height: 40, paddingHorizontal: 12, backgroundColor: colors().bg,
    borderRadius: 7, caretColor: colors().accent });
  return (
    <Panel title="定时发布" width={380} close={p.close} disabled={value() <= Date.now()} confirm={() => {
      if (value() > Date.now()) { p.app.setSchedule(value()); p.close(); }
    }}>
      <View style={[row, center, { gap: 10, padding: 20 }]}>
        <Input testID="schedule-date" accessibilityLabel="日期" value={day()} autoFocus placeholder="YYYY-MM-DD"
          onChange={e => day.set(e.value)} style={{ ...style(), width: 170 }} />
        <Input testID="schedule-time" accessibilityLabel="时间" value={time()} placeholder="HH:mm"
          onChange={e => time.set(e.value)} style={{ ...style(), width: 108 }} />
      </View>
    </Panel>
  );
}

export const acceptanceLabel = (value?: string | null) => value === "likeOnly" ? "仅点赞" :
  value === "nonSensitiveOnly" || value === "nonSensitiveOnlyForLocalLikeOnlyForRemote" ? "仅限非敏感内容" : "全部";

export function Acceptance(p: Props) {
  const selected = signal(acceptanceLabel(p.app.draft().reactionAcceptance));
  const choices = [null, "nonSensitiveOnly", "likeOnly"];
  return (
    <Panel title="接受表情回应" width={340} close={p.close}
      confirm={() => { p.app.setReactionAcceptance(choices.find(it => acceptanceLabel(it) === selected()) ?? null); p.close(); }}>
      <View style={{ padding: 12 }}>
        <Each of={choices} key={item => item ?? "all"}>
          {item => <MenuAction icon={selected() === acceptanceLabel(item()) ? "check" : "point"}
            label={acceptanceLabel(item())} active={selected() === acceptanceLabel(item())}
            testID={"accept-" + (item() ?? "all")} onPress={() => selected.set(acceptanceLabel(item()))} />}
        </Each>
      </View>
    </Panel>
  );
}

function name(note?: Note | null) {
  return note ? note.user.name || "@" + note.user.username : "已删除的帖子";
}

function Entry(p: { app: AppModel; draft: ServerDraft; disabled: boolean; remove(): void; cancel(): void; restore(): void }) {
  const d = () => p.draft;
  return (
    <View style={{ backgroundColor: colors().panel, padding: 16, borderRadius: 10, gap: 8 }}>
      <If when={d().scheduledAt != null && d().isActuallyScheduled}>
        <Text style={[type(13, colors().info), { backgroundColor: colors().infoBg, borderRadius: 8, padding: 10 }]}>
          {"已预定在 " + absoluteTime(d().scheduledAt!) + " 发出"}
        </Text>
      </If>
      <If when={d().replyId}><Text style={type(13)}>{"回复给 " + name(d().reply)}</Text></If>
      <If when={d().renoteId}><Text style={type(13)}>{"引用自 " + name(d().renote) + " 的帖子"}</Text></If>
      <If when={d().channel}><Text style={type(13)}>{"向 " + d().channel!.name + " 的投稿"}</Text></If>
      <RichText plain lines={2} author={p.app.account()!} origin={p.app.origin()} open={p.app.openPage}
        text={d().cw || d().text || (d().poll ? "投票" : d().files?.map(file => file.name).join(" ") ?? "")} />
      <View style={[row, { gap: 8 }]}>
        <Icon name={visibility[d().visibility].icon} size={15} />
        <Text style={[type(12, colors().navText), { flex: 1 }]}>{absoluteTime(d().createdAt)}</Text>
        <If when={d().isActuallyScheduled} else={
          <Button icon="arrow-back-up" label="恢复" testID={"draft-restore-" + d().id} disabled={p.disabled} onPress={p.restore} />
        }>
          <Button icon="calendar-time" label="取消定时" testID={"draft-unschedule-" + d().id} disabled={p.disabled} onPress={p.cancel} />
        </If>
        <Tool icon="trash" label="删除草稿" color={colors().error} testID={"draft-delete-" + d().id} disabled={p.disabled} onPress={p.remove} />
      </View>
    </View>
  );
}

export function DraftList(p: Props & { scheduled: boolean; restored(): void }) {
  const api = p.app.postActions();
  const scheduled = signal(p.scheduled);
  const count = signal(0);
  const rows = signal<ServerDraft[]>([]);
  const loading = signal(false);
  const busy = signal(false);
  const error = signal("");
  const older = signal(false);
  const newer = signal(false);
  const removing = signal("");
  const limit = () => p.app.account()?.policies?.noteDraftLimit;
  const message = (cause: unknown) => cause instanceof CampError ? cause.message : "加载失败";
  let version = 0;
  let active = true;
  let last: Page = {};
  cleanup(() => { active = false; version++; });
  async function load(page: Page = {}) {
    const run = ++version;
    last = page;
    loading.set(true);
    error.set("");
    try {
      const result = await api.drafts(scheduled(), { limit: 10, ...page });
      if (run !== version) return;
      if (!result.length && rows().length && (page.sinceId || page.untilId)) {
        (page.sinceId ? newer : older).set(false);
        return;
      }
      rows.set(page.sinceId ? result.slice().reverse() : result);
      newer.set(page.sinceId ? result.length === 10 : !!page.untilId);
      older.set(page.sinceId ? true : result.length === 10);
    } catch (cause) {
      if (run === version) error.set(message(cause));
    } finally {
      if (run === version) loading.set(false);
    }
  }
  function tab(target: boolean) {
    if (target === scheduled() || busy()) return;
    scheduled.set(target);
    rows.set([]);
    void load();
  }
  async function modify(id: string, remove: boolean) {
    if (busy()) return;
    busy.set(true);
    removing.set("");
    try {
      await p.app.withDialog(remove ? api.removeDraft(id) : api.unschedule(id));
      if (remove) p.app.forgetDraft(id);
      if (!active) return;
      if (remove) count.update(n => Math.max(n - 1, 0));
      await load();
    } catch (cause) {
      if (active) error.set(message(cause));
    } finally {
      if (active) busy.set(false);
    }
  }
  void api.count().then(n => { if (active) count.set(n); }).catch(() => {});
  void load();
  return (
    <Panel title={"草稿和定时发送 (" + count() + (limit() == null ? "" : "/" + limit()) + ")"} width={600} close={p.close}>
      <View style={{ height: Math.min(594, windowSize().height - 104), backgroundColor: colors().bg }}>
        <View style={[row, center, { backgroundColor: colors().panel, gap: 10, padding: 8 }]}>
          <Button round label="草稿" testID="draft-tab" icon="pencil" primary={!scheduled()} onPress={() => tab(false)} />
          <Button round label="定时" testID="scheduled-tab" icon="calendar-time" primary={scheduled()} onPress={() => tab(true)} />
        </View>
        <If when={loading()}><Loading /></If>
        <If when={error()}><View style={[center, { padding: 12, gap: 10 }]}>
          <Text style={type(14, colors().error)}>{error()}</Text>
          <Button label="重试" icon="refresh" testID="draft-retry" onPress={() => void load(last)} />
        </View></If>
        <If when={!loading() && !error()}>
          <If when={!rows().length}><Text style={[type(14), { padding: 32, textAlign: "center" }]}>没有草稿</Text></If>
          <Scroll smoothWheel scrollbar={scrollbar()} style={{ flex: 1 }}>
            <View style={{ padding: 16, gap: 12 }}>
              <If when={newer()}><Button icon="arrow-up" label="上一页" testID="draft-prev" disabled={busy()}
                onPress={() => void load({ sinceId: rows()[0].id })} /></If>
              <Each of={rows()} key={it => it.id}>{item =>
                <Entry app={p.app} draft={item()} disabled={busy()} remove={() => removing.set(item().id)}
                  cancel={() => void modify(item().id, false)} restore={() => {
                    p.app.restorePost(restoreContent(item()));
                    p.restored();
                    p.close();
                  }} />
              }</Each>
              <If when={older()}><Button icon="arrow-down" label="下一页" testID="draft-next" disabled={busy()}
                onPress={() => void load({ untilId: rows()[rows().length - 1].id })} /></If>
            </View>
          </Scroll>
        </If>
        <If when={removing()}>
          <Confirm id="draft-delete" label="删除草稿" description="确认删除草稿吗？" cancel={() => removing.set("")}
            confirm={() => void modify(removing(), true)}><Text style={type()}>确认删除草稿吗？</Text></Confirm>
        </If>
      </View>
    </Panel>
  );
}
