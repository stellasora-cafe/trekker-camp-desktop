// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, colorScheme, computed, List, platform, Scroll, signal, Text, View, windowSize } from "nsh";
import { reduceMotion, blurEffect } from "../ui/preferences";
import { Dialog, Input } from "nsh/base";
import type { AppModel } from "../app/model";
import type { DetailedEmoji, InstanceDetails } from "../camp/instance";
import type { CampEmoji } from "../camp/types";
import { Button, Empty, Icon, MenuAction, RemoteImage, Tool } from "../ui/control";
import { ManagedImage } from "../ui/ManagedImage";
import { MediaActive } from "../ui/media";
import { Popup } from "../ui/Popup";
import { Emoji, RichText } from "../ui/RichText";
import { asset, center, colors, contentWidth, fade, fill, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { copy, Fold, KeyValue, Link, Load, problem, Reader } from "./InstanceControls";
import { inset } from "./Reading";

function ContactFields(p: { app: AppModel; details: InstanceDetails; copyInquiry?: boolean }) {
  const info = p.details;
  return (
    <View style={[sheet(), { padding: 18, gap: 15 }]}>
      <KeyValue app={p.app} testID="instance-maintainer" label="管理员" text={info.maintainerName} copyAs={info.maintainerName || undefined} />
      <KeyValue app={p.app} testID="instance-contact" label="联系方式" text={info.maintainerEmail} copyAs={info.maintainerEmail || undefined} />
      <KeyValue app={p.app} testID="instance-inquiry" label="联系我们" link text={info.inquiryUrl}
        copyAs={p.copyInquiry && info.inquiryUrl || undefined} />
    </View>
  );
}

function Environment(p: { app: AppModel }) {
  const value = JSON.stringify({ os: platform.os, application: "旅人营地 Phoenix " + p.app.version(),
    serverVersion: p.app.site().version, theme: colorScheme(), window: { width: windowSize().width, height: windowSize().height },
    reduceMotion: reduceMotion() }, null, 2);
  return (
    <View testID="device-info" style={[sheet(), { padding: 16, gap: 8 }]}>
      <Text style={type(13, colors().navText)}>咨询技术问题时，将以下信息一并发送有助于解决问题。</Text>
      <Text style={type(13)}>{value}</Text>
      <Tool icon="copy" label="复制" testID="device-copy" style={{ alignSelf: "flex-end" }} onPress={() => copy(p.app, value)} />
    </View>
  );
}

export function Contact(p: { app: AppModel }) {
  return (
    <Reader id="instance-contact-page" width={600}>
      <Load read={p.app.instance().details}>{info => <ContactFields app={p.app} details={info} copyInquiry />}</Load>
      <Fold id="device-toggle" label="设备信息" icon="device-desktop" closed><Environment app={p.app} /></Fold>
    </Reader>
  );
}

export function SourceLink(p: { app: AppModel; info: InstanceDetails }) {
  const url = p.info.repositoryUrl || (p.info.providesTarball ?
    p.app.origin() + "/tarball/misskey-" + encodeURIComponent(p.app.site().version || "") + ".tar.gz" : "");
  return (
    <If when={url} else={<Text style={type(13, colors().navText)}>还未提供源代码。要解决此问题请联系管理员。</Text>}>
      <Link app={p.app} label="源代码" to={url} external icon="code" testID="instance-source" />
    </If>
  );
}

const references = ["/.well-known/host-meta", "/.well-known/host-meta.json", "/.well-known/nodeinfo", "/robots.txt", "/manifest.json"];
export function Overview(p: { app: AppModel }) {
  const app = p.app;
  const site = app.site();
  return (
    <Reader id="instance-overview">
      <Load read={app.instance().details}>
        {info => (
          <View style={{ gap: 12 }}>
            <View style={[sheet(), center, { height: 200, overflow: "hidden", gap: 14, backgroundColor: site.themeColor || colors().accent }]}>
              <If when={info.bannerUrl}>
                <ManagedImage src={asset(info.bannerUrl!)} accessibilityElementsHidden style={[fill, { objectFit: "cover" }]} />
              </If>
              <View style={{ ...fill, backgroundColor: "#00000044" }} />
              <RemoteImage alt={site.name} url={site.iconUrl || app.origin() + "/favicon.ico"} style={{ width: 86, height: 86, borderRadius: 18 }} />
              <Text style={type(22, "#ffffff", 700)}>{site.name}</Text>
            </View>
            <View style={[sheet(), { padding: 18, gap: 15 }]}>
              <KeyValue app={app} label="描述" text={site.description} />
              <KeyValue app={app} label="Misskey" text={site.version} copyAs={site.version} testID="instance-version" />
              <Text style={type(14)}>{site.name + " 是开源平台 Misskey 的服务器之一。"}</Text>
            </View>
            <Link app={app} to="/about-camp" label="关于营地" icon="backpack" testID="instance-camp" />
            <Link app={app} external to="https://hyperos.mi.com/font/zh/download/" label="本应用使用 MiSans 字体" icon="typography" />
            <SourceLink app={app} info={info} />
            <ContactFields app={app} details={info} />
            <If when={site.impressumUrl}><Link app={app} external to={site.impressumUrl!} label="运营商信息" icon="info-circle" /></If>
            <If when={info.serverRules.length}>
              <Fold label="服务器规则" id="instance-rules" icon="list" closed>
                <View style={[sheet(), { padding: 16, gap: 12 }]}>
                  <Each of={info.serverRules}>
                    {(rule, i) => (
                      <View style={{ flexDirection: "row", gap: 10 }}>
                        <Text style={type(14, colors().navText)}>{i() + 1}</Text>
                        <View style={{ flex: 1 }}><RichText text={rule()} size={14} origin={app.origin()} open={app.openPage} /></View>
                      </View>
                    )}
                  </Each>
                </View>
              </Fold>
            </If>
            <If when={site.tosUrl}><Link app={app} external to={site.tosUrl!} label="服务条款" icon="file-text" /></If>
            <If when={site.privacyPolicyUrl}><Link app={app} external to={site.privacyPolicyUrl!} label="隐私政策" icon="shield" /></If>
            <If when={info.feedbackUrl}><Link app={app} external to={info.feedbackUrl!} label="反馈" icon="message-circle" /></If>
          </View>
        )}
      </Load>
      <Text style={type(15, colors().title, 700)}>统计</Text>
      <Load read={app.instance().stats}>
        {stats => (
          <View style={[sheet(), row, { padding: 18, gap: 20 }]}>
            <View style={{ flex: 1 }}><KeyValue app={app} label="魔王" text={stats.originalUsersCount?.toLocaleString()} /></View>
            <View style={{ flex: 1 }}><KeyValue app={app} label="帖子" text={stats.originalNotesCount?.toLocaleString()} /></View>
          </View>
        )}
      </Load>
      <Text style={type(15, colors().title, 700)}>Well-known resources</Text>
      <Each of={references}>{path => <Link app={app} external to={app.origin() + path()} label={path().split("/").at(-1)!} icon="link" />}</Each>
    </Reader>
  );
}

export function emojiMatches(query: string, source: CampEmoji[]) {
  if (!query) return [];
  const codes = query.match(/:[a-z0-9_]*:/g);
  if (codes) {
    const exact = new Set(codes);
    return source.filter(emoji => exact.has(":" + emoji.name + ":"));
  }
  return source.filter(item => item.name.includes(query) || item.aliases?.includes(query));
}

function EmojiDetails(p: { app: AppModel; item: DetailedEmoji; close(): void }) {
  const data = p.item;
  const code = ":" + data.name + ":";
  return (
    <Dialog testID="emoji-info" accessibilityLabel={code} animation={reduceMotion() ? "none" : "fade"} onCancel={p.close}
      backdropStyle={{ backgroundColor: colors().modal, backdropFilter: blurEffect(4) }}
      style={{ ...sheet(), width: Math.min(460, windowSize().width - 40), maxHeight: windowSize().height - 48,
        margin: "auto", alignSelf: "center", overflow: "hidden" }}>
      <View style={[row, { padding: 12, gap: 10 }]}>
        <Tool testID="emoji-info-close" icon="x" onPress={p.close} label="关闭" />
        <Text style={[type(15, colors().title, 700), { flex: 1, numberOfLines: 1 }]}>{code}</Text>
      </View>
      <Scroll smoothWheel scrollbar={scrollbar()} contentStyle={{ padding: 20, gap: 12 }}
        style={{ maxHeight: Math.min(600, windowSize().height - 120) }}>
        <View style={center}><Emoji name={code} url={data.url} origin={p.app.origin()} size={84} normal /></View>
        <KeyValue app={p.app} label="名称" text={data.name} copyAs={code} testID="emoji-name" />
        <KeyValue app={p.app} label="标签" text={data.aliases?.join(" ") || "无"} />
        <KeyValue app={p.app} label="类别" text={data.category || "无"} />
        <KeyValue app={p.app} label="敏感内容" text={data.isSensitive ? "是" : "否"} />
        <Text style={type(13, colors().navText)}>许可信息</Text>
        <RichText text={data.license || "无"} size={14} origin={p.app.origin()} open={p.app.openPage} />
        <KeyValue app={p.app} label="emoji 地址" text={data.url} link copyAs={data.url} testID="emoji-source" />
      </Scroll>
    </Dialog>
  );
}

type EmojiRow = { id: string; label?: string; items?: CampEmoji[] };
function EmojiList(p: { app: AppModel; items: CampEmoji[] }) {
  const app = p.app;
  const query = signal("");
  const categories = new Map<string, CampEmoji[]>();
  for (const item of p.items) {
    const category = item.category ?? "";
    if (!categories.has(category)) categories.set(category, []);
    categories.get(category)!.push(item);
  }
  const columns = () => Math.max(1, Math.floor((contentWidth() - 2 * inset() + 12) / 202));
  const expanded = signal(new Set(["search"]));
  const detail = signal<DetailedEmoji>();
  const active = MediaActive();
  const visible = signal<Set<string> | null>(null);
  const manager = !!(app.account()?.isModerator || app.account()?.policies?.canManageCustomEmojis);
  let revision = 0;
  cleanup(() => { revision++; });
  const data = computed(() => {
    const rows: EmojiRow[] = [];
    const cols = columns();
    function group(id: string, label: string, items: CampEmoji[]) {
      rows.push({ id, label });
      if (!expanded().has(id)) return;
      for (let i = 0; i < items.length; i += cols) {
        rows.push({ id: id + "-" + i + "-" + items[i].name, items: items.slice(i, i + cols) });
      }
    }
    if (query()) group("search", "搜索结果", emojiMatches(query(), p.items));
    let index = 0;
    for (const [category, items] of categories) group("category-" + index++, category || "其他", items);
    return rows;
  });
  function toggle(id: string) {
    const next = new Set(expanded());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    expanded.set(next);
  }
  async function inspect(name: string) {
    const token = ++revision;
    try {
      const info = await app.instance().emoji(name);
      if (token === revision) detail.set(info);
    } catch (e) {
      if (token === revision) app.inform(problem(e));
    }
  }
  const manage = () => app.openPage("/custom-emojis-manager");
  return (
    <View style={{ flex: 1 }}>
      <List testID="instance-emojis" each={data()} keyExtractor={item => item.id} estimatedItemSize={64}
        style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()} contentStyle={{ paddingHorizontal: inset(), paddingVertical: 16 }}
        onViewableItemsChange={e => visible.set(new Set(e.viewableItems.map(value => value.item.id)))}
        header={() => (
          <View style={{ gap: 10, marginBottom: 12 }}>
            <If when={manager}><Button testID="emoji-manager" icon="pencil" label="管理自定义表情符号" primary onPress={manage} /></If>
            <View style={[sheet(), row, { paddingHorizontal: 14, gap: 10 }]}>
              <Icon name="search" />
              <Input testID="instance-emoji-search" placeholder="搜索" accessibilityLabel="搜索" value={query()}
                onChange={event => query.set(event.value)} style={{ ...type(15), flex: 1, height: 48 }} />
              <If when={query()}><Tool icon="x" label="清空搜索" onPress={() => query.set("")} /></If>
            </View>
          </View>
        )} empty={() => <Empty icon="mood-happy" label="无" />}>
        {group => (
          <If when={group().label} else={
            <MediaActive.Provider value={() => active() && (visible()?.has(group().id) ?? true)}>
              <View style={[row, { gap: 12, paddingVertical: 6 }]}>
                <Each of={group().items ?? []} key={emoji => emoji.name}>
                  {item => (
                    <View style={{ width: (contentWidth() - 2 * inset() + 12) / columns() - 12 }}>
                      <Popup trigger={toggle => (
                        <View testID={"instance-emoji-" + item().name} role="button" accessibilityLabel={":" + item().name + ":"}
                          style={[sheet(), row, fade(), { padding: 12, height: 66, gap: 12, cursor: "pointer", borderRadius: 8 }]}
                          hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()} onPress={toggle}>
                          <View style={[center, { width: 42, height: 42, overflow: "hidden" }]}>
                            <Emoji name={":" + item().name + ":"} url={item().url} size={34} origin={app.origin()} normal ignoreMuted />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={[type(13, colors().title, 600), { numberOfLines: 1 }]}>{item().name}</Text>
                            <Text style={[type(12, colors().navText), { numberOfLines: 1 }]}>{item().aliases?.join(" ") || ""}</Text>
                          </View>
                        </View>
                      )}>
                        {close => (
                          <View>
                            <Text style={[type(13, colors().navText), { padding: 10 }]}>{":" + item().name + ":"}</Text>
                            <MenuAction icon="copy" label="复制" testID="emoji-action-copy" onPress={() => { close(); copy(app, ":" + item().name + ":"); }} />
                            <MenuAction icon="info-circle" label="关于" testID="emoji-action-info"
                              onPress={() => { close(); void inspect(item().name); }} />
                            <If when={app.account()?.isModerator}>
                              <MenuAction icon="pencil" label="编辑" testID="emoji-action-edit" onPress={() => { close(); manage(); }} />
                            </If>
                          </View>
                        )}
                      </Popup>
                    </View>
                  )}
                </Each>
              </View>
            </MediaActive.Provider>
          }>
            <View role="button" testID={"emoji-" + group().id} accessibilityLabel={group().label!}
              accessibilityState={{ expanded: expanded().has(group().id) }} onPress={() => toggle(group().id)}
              style={[row, fade(), { paddingHorizontal: 10, height: 46, borderRadius: 8, cursor: "pointer" }]}
              focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().highlight }}>
              <Text style={[type(15, colors().title, 700), { flex: 1 }]}>{group().label}</Text>
              <Icon name={expanded().has(group().id) ? "chevron-up" : "chevron-down"} />
            </View>
          </If>
        )}
      </List>
      <If when={detail()}>{emoji => <EmojiDetails app={app} item={emoji()} close={() => detail.set(undefined)} />}</If>
    </View>
  );
}

export function AboutEmoji(p: { app: AppModel }) {
  return <Load read={p.app.listEmojis}>{items => <EmojiList app={p.app} items={items} />}</Load>;
}
