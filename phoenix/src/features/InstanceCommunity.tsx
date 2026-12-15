// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, effect, List, signal, Text, View, windowSize, type ListRef } from "nsh";
import { reduceMotion } from "../ui/preferences";
import { Dialog } from "nsh/base";
import type { AppModel } from "../app/model";
import type { DiscoveryRow } from "../camp/discovery";
import type { Advertisement, InviteCode, RoleInfo } from "../camp/instance";
import { mergeById } from "../camp/model";
import type { Note } from "../camp/types";
import { Avatar } from "../ui/Avatar";
import { Button, ControlPrefix, Empty, FadeIn, Icon, Loading, RemoteImage, Tool } from "../ui/control";
import { DateSeparator } from "../ui/DateSeparator";
import { MediaActive, mediaHidden } from "../ui/media";
import { center, colors, contentWidth, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { absoluteTime, pageTime } from "../ui/time";
import { Person } from "./Discovery";
import { copy, KeyValue, Load, problem, Reader } from "./InstanceControls";
import { NoteCard } from "./NoteCard";
import { inset } from "./Reading";

function Ad(p: { app: AppModel; item: Advertisement }) {
  const menu = signal(false);
  const working = signal(false);
  const dims = { square: [300, 300], horizontal: [600, 80], "horizontal-big": [600, 250], vertical: [100, 480] };
  const size = () => dims[p.item.place] ?? dims.square;
  const hide = () => menu.set(false);
  const host = new URL(p.app.origin()).host;
  let disposed = false;
  cleanup(() => { disposed = true; });
  async function reduce() {
    if (working()) return;
    working.set(true);
    try {
      await p.app.withDialog(p.app.instance().reduceAd(p.item.id));
      if (!disposed) hide();
    } catch (e) {
      if (!disposed) p.app.inform(problem(e));
    } finally {
      if (!disposed) working.set(false);
    }
  }
  return (
    <View style={{ alignSelf: "center", width: Math.min(contentWidth() - 40, size()[0]), minHeight: 60 }}>
      <If when={!menu()} else={
        <FadeIn style={{ ...center, gap: 8 }}>
          <Text style={type()}>{"Ads by " + host}</Text>
          <If when={p.item.ratio !== 0}><Button testID={"ad-reduce-" + p.item.id} label="减少此广告的频率" busy={working()} onPress={reduce} /></If>
          <Button testID={"ad-back-" + p.item.id} label="返回" flat onPress={hide} />
        </FadeIn>
      }>
        <View testID={"ad-" + p.item.id} role="link" accessibilityLabel={p.item.url} focusVisibleStyle={focus()}
          onPress={() => p.app.openPage(p.item.url)} style={{ cursor: "pointer" }}>
          <RemoteImage url={p.item.imageUrl} alt="广告" mode="contain" style={{ height: size()[1] }} />
        </View>
        <Tool icon="info-circle" testID={"ad-info-" + p.item.id} label="关于" size={26} color="#ffffff"
          style={{ position: "absolute", top: 4, right: 4, backgroundColor: "#00000099" }} onPress={() => menu.set(true)} />
      </If>
    </View>
  );
}

export function Advertisements(p: { app: AppModel }) {
  return (
    <Reader id="instance-ads">
      <Load read={p.app.instance().details}>
        {meta => (
          <If when={meta.ads.length} else={<Empty icon="ad" label="无" />}>
            <Each of={meta.ads} key={item => item.id}>{item => <Ad app={p.app} item={item()} />}</Each>
          </If>
        )}
      </Load>
    </Reader>
  );
}

export function resetCycle(minutes: number) {
  if (minutes < 60) return minutes + "分钟";
  if (minutes < 1440) return Math.floor(minutes / 60) + "小时";
  return Math.floor(minutes / 1440) + "天";
}

function Ticket(p: { app: AppModel; item: InviteCode; busy: boolean; remove(): void }) {
  const open = signal(false);
  const expired = () => !!p.item.expiresAt && Date.parse(p.item.expiresAt) < pageTime();
  const state = () => p.item.used ? "已使用" : expired() ? "已过期" : "未使用";
  return (
    <View style={[sheet(), { marginBottom: 8, overflow: "hidden" }]}>
      <View testID={"invite-code-" + p.item.id} role="button" accessibilityLabel={p.item.code + " " + state()}
        accessibilityState={{ expanded: open() }} onPress={() => open.set(!open())}
        style={[row, fade(), { padding: 16, gap: 8, cursor: "pointer" }]}
        hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
        <Text style={[type(15, colors().title, 700), { flex: 1 }]}>{p.item.code}</Text>
        <Text style={type(13, p.item.used ? colors().navText : expired() ? colors().error : colors().success)}>{state()}</Text>
        <Icon name={open() ? "chevron-up" : "chevron-down"} />
      </View>
      <If when={open()}>
        <FadeIn style={{ gap: 12, padding: 16, borderTopWidth: 1, borderTopColor: colors().divider }}>
          <KeyValue app={p.app} label="邀请码" text={p.item.code} />
          <If when={p.item.used}>
            <Text style={type(13, colors().navText)}>使用了邀请码的用户</Text>
            <If when={p.item.usedBy} else={<Text style={type()}>未知 (等待验证电子邮件)</Text>}>
              {user => (
                <View role="link" accessibilityLabel={user().username} testID={"invite-user-" + p.item.id}
                  style={[row, { gap: 8, cursor: "pointer" }]} focusVisibleStyle={focus()}
                  onPress={() => p.app.openPage("/@" + encodeURIComponent(user().username))}>
                  <Avatar user={user()} size={28} />
                  <Text style={type()}>{user().name || user().username}</Text>
                </View>
              )}
            </If>
          </If>
          <If when={p.item.expiresAt && !p.item.used}>
            <KeyValue app={p.app} label="有效日期" text={absoluteTime(p.item.expiresAt!)} />
          </If>
          <If when={p.item.usedAt}>
            <KeyValue app={p.app} label="邀请码被使用的日期和时间" text={absoluteTime(p.item.usedAt!)} />
          </If>
          <If when={!p.item.used}>
            <View style={[row, { gap: 10 }]}>
              <If when={!expired()}>
                <Button testID={"invite-copy-" + p.item.id} label="复制" icon="copy" round primary onPress={() => copy(p.app, p.item.code)} />
              </If>
              <Button testID={"invite-delete-" + p.item.id} label="删除" icon="trash" danger round disabled={p.busy} onPress={p.remove} />
            </View>
          </If>
        </FadeIn>
      </If>
    </View>
  );
}

export function Invitations(p: { app: AppModel }) {
  const app = p.app;
  const user = app.account();
  if (app.site().registrationOpen || !user || (!user.isAdmin && !user.policies?.canInvite)) return <Empty icon="ticket" label="无" />;
  const api = app.instance();
  const limit = user.policies?.inviteLimit;
  const period = user.policies?.inviteLimitCycle;
  const remaining = signal<number | null>(null);
  const rows = signal<InviteCode[]>([]);
  const busy = signal(false);
  const loading = signal(false);
  const error = signal("");
  const created = signal("");
  let cursor: string | undefined;
  const next = signal(false);
  const close = () => created.set("");
  let disposed = false;
  let quotaRequest = 0;
  cleanup(() => { disposed = true; });
  async function quota() {
    const request = ++quotaRequest;
    try {
      const result = await api.inviteLimit();
      if (!disposed && request === quotaRequest) remaining.set(result);
    } catch (e) {
      if (!disposed && request === quotaRequest) app.inform(problem(e));
    }
  }
  async function read() {
    if (loading() || disposed) return;
    loading.set(true);
    error.set("");
    try {
      const items = await api.invitations(cursor);
      if (disposed) return;
      const id = items.at(-1)?.id;
      next.set(items.length >= 10 && !!id && id !== cursor);
      cursor = id;
      rows.set(mergeById(rows(), items, "append").slice(-120));
    } catch (e) {
      if (!disposed) error.set(problem(e));
    } finally {
      if (!disposed) loading.set(false);
    }
  }
  void read();
  void quota();
  async function write(id?: string) {
    if (busy() || disposed) return;
    busy.set(true);
    try {
      if (id) {
        await app.withDialog(api.deleteInvite(id));
        if (!disposed) rows.update(items => items.filter(item => item.id !== id));
      } else {
        const code = await api.createInvite();
        if (disposed) return;
        rows.update(items => mergeById(items, [code]).slice(0, 120));
        created.set(code.code);
      }
      if (!disposed) void quota();
    } catch (e) {
      if (!disposed) app.inform(problem(e));
    } finally {
      if (!disposed) busy.set(false);
    }
  }
  return (
    <View style={{ flex: 1 }}>
      <List testID="instance-invites" each={rows()} style={{ flex: 1 }} scrollbar={scrollbar()} smoothWheel
        contentStyle={{ paddingVertical: 24, paddingHorizontal: inset() }} estimatedItemSize={65} keyExtractor={item => item.id}
        header={() => (
          <View style={[center, { gap: 10, paddingBottom: 16 }]}>
            <If when={limit && period}>
              <Text style={type()}>{"可以在 " + resetCycle(period!) + " 内生成最多 " + limit + " 个邀请码。"}</Text>
            </If>
            <Button primary round icon="user-plus" label="生成邀请码" testID="invite-create" busy={busy()}
              disabled={remaining() != null && remaining()! <= 0} onPress={() => void write()} />
            <If when={remaining() != null}><Text style={type()}>{"可供生成的邀请码：剩余 " + remaining() + " 个"}</Text></If>
          </View>
        )}
        footer={() => (
          <If when={!error()} else={<Empty icon="cloud-off" label={error()} action="重试" onPress={read} />}>
            <If when={loading()} else={
              <If when={next()}><Button testID="invite-more" round label="查看更多" onPress={read} /></If>
            }><Loading /></If>
          </If>
        )}>
        {item => <Ticket app={app} item={item()} busy={busy()} remove={() => void write(item().id)} />}
      </List>
      <If when={created()}>
        <Dialog testID="invite-created" accessibilityLabel="已生成邀请码" animation={reduceMotion() ? "none" : "fade"}
          onCancel={close} backdropStyle={{ backgroundColor: colors().modal }}
          style={{ ...sheet(), ...center, margin: "auto", alignSelf: "center", width: Math.min(380, windowSize().width - 44), padding: 24, gap: 14 }}>
          <Icon name="circle-check" color={colors().success} size={44} />
          <Text style={type(16, colors().title, 700)}>已生成邀请码</Text>
          <Text style={type(16)}>{created()}</Text>
          <Button primary round testID="invite-ok" label="OK" onPress={close} />
        </Dialog>
      </If>
    </View>
  );
}

function RoleFeed(p: { app: AppModel; role: RoleInfo; timeline: boolean }) {
  const rows = signal<DiscoveryRow[]>([]);
  const error = signal("");
  const loading = signal(false);
  const more = signal(false);
  const active = MediaActive();
  const visible = signal<Set<string> | null>(null);
  const pending = signal<Note[]>([]);
  const overflow = signal(false);
  let cursor: string | undefined;
  let disposed = false;
  let list: ListRef | undefined;
  cleanup(() => { disposed = true; });
  const toRow = (note: Note): DiscoveryRow => ({ id: "note-" + note.id, note });
  async function read(first = false) {
    if (loading() || disposed) return;
    loading.set(true);
    error.set("");
    const from = first ? undefined : cursor;
    try {
      const items = p.timeline ? await p.app.instance().roleNotes(p.role.id, from) : null;
      const result = items ? { rows: items.map(toRow), next: items.length >= 15 ? items.at(-1)?.id : undefined } :
        await p.app.discovery().page({ kind: "role", roleId: p.role.id }, from);
      if (disposed) return;
      rows.set(mergeById(first ? [] : rows(), result.rows, "append").slice(-120));
      more.set(!!result.next && result.next !== from);
      cursor = typeof result.next === "string" ? result.next : undefined;
      if (first) {
        overflow.set(false);
        pending.set([]);
        list?.scrollToOffset({ offset: 0, animated: false });
      }
    } catch (e) {
      if (!disposed) error.set(problem(e));
    } finally {
      if (!disposed) loading.set(false);
    }
  }
  void read();
  if (p.timeline) {
    cleanup(p.app.watchNotes(map => {
      rows.update(items => items.map(item => item.note ? { ...item, note: map(item.note) } : item));
      pending.update(items => items.map(map));
    }));
    effect(() => {
      if (mediaHidden() || !active()) return;
      return p.app.watchFeed("role", p.role.id, note => {
        if (disposed || overflow() || rows().some(item => item.note?.id === note.id)) return;
        if (pending().length >= 40) overflow.set(true);
        else pending.update(items => mergeById(items, [note]));
      });
    });
  }
  function prepend() {
    if (overflow()) return void read(true);
    rows.update(items => mergeById(items, pending().map(toRow)).slice(0, 120));
    pending.set([]);
    list?.scrollToOffset({ offset: 0, animated: !reduceMotion() });
  }
  return (
    <View style={{ flex: 1 }}>
      <If when={pending().length}>
        <Button testID="role-new" label="新帖子" icon="arrow-up" round primary busy={loading()} onPress={prepend}
          style={{ alignSelf: "center", marginVertical: 8 }} suffix={overflow() ? " 40+" : " " + pending().length} />
      </If>
      <List testID="role-list" ref={ref => { list = ref; }} each={rows()} keyExtractor={row => row.id}
        estimatedItemSize={p.timeline ? 165 : 96} style={{ flex: 1 }} scrollbar={scrollbar()} smoothWheel
        onViewableItemsChange={e => visible.set(new Set(e.viewableItems.map(value => value.item.id)))}
        onLoadMore={() => { if (more() && !error()) void read(); }} maintainVisibleContentPosition={{}}
        contentStyle={{ paddingHorizontal: inset(), paddingVertical: 16 }}
        header={() => (
          <If when={!p.timeline && p.role.description}>
            <Text style={[type(14), { marginBottom: 16 }]}>{p.role.description}</Text>
          </If>
        )}
        empty={() => <If when={!loading() && !error()}><Empty icon="badge" label="无" /></If>}
        footer={() => (
          <If when={!error()} else={<Empty icon="cloud-off" label={error()} action="重试" onPress={() => void read()} />}>
            <If when={loading()} else={
              <If when={more()}><Button testID="role-more" label="查看更多" round onPress={() => void read()} /></If>
            }><Loading /></If>
          </If>
        )}>
        {(item, index) => (
          <MediaActive.Provider value={() => active() && (visible()?.has(item().id) ?? true)}>
            <View style={{ backgroundColor: colors().panel, borderBottomColor: colors().divider, borderBottomWidth: 1 }}>
              <If when={item().user}>{user => <Person app={p.app} user={user()} />}</If>
              <If when={item().note}>
                {note => (
                  <View>
                    <DateSeparator previous={rows()[index() - 1]?.note?.createdAt} next={note().createdAt} />
                    <ControlPrefix.Provider value={() => "role-"}><NoteCard app={p.app} note={note()} /></ControlPrefix.Provider>
                  </View>
                )}
              </If>
            </View>
          </MediaActive.Provider>
        )}
      </List>
    </View>
  );
}

export function RolePage(p: { app: AppModel; id: string }) {
  const timeline = signal(false);
  return (
    <Load read={() => p.app.instance().role(p.id)}>
      {role => (
        <View style={{ flex: 1 }}>
          <View style={[row, { gap: 12, paddingHorizontal: inset(), paddingVertical: 10, backgroundColor: colors().panel }]}>
            <Icon name="badge" color={colors().accent} />
            <Text style={[type(15, colors().title, 700), { flex: 1, numberOfLines: 1 }]}>{role.name}</Text>
            <Button testID="role-users" icon="users" label="魔王" round flat={timeline()} primary={!timeline()} onPress={() => timeline.set(false)} />
            <Button testID="role-timeline" icon="pencil" label="时间线" round flat={!timeline()} primary={timeline()} onPress={() => timeline.set(true)} />
          </View>
          <If when={role.isExplorable && role.isPublic} else={<Empty icon="badge" label="无" />}>
            <Each of={[timeline()]} key={flag => flag ? "notes" : "users"}>
              {flag => <RoleFeed app={p.app} timeline={flag()} role={role} />}
            </Each>
          </If>
        </View>
      )}
    </Load>
  );
}
