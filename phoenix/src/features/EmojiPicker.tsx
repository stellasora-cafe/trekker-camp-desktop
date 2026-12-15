// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, computed, effect, network, Scroll, signal, Text, View, windowSize, type JSX } from "nsh";
import { reduceMotion } from "../ui/preferences";
import { Dialog, Input } from "nsh/base";
import type { AppModel } from "../app/model";
import { canReactWith, refreshPalettes, selectedEmojis, setPalette } from "../app/emojiPalette";
import type { CampEmoji, Note } from "../camp";
import { Popup } from "../ui/Popup";
import { Button, Icon, Tool, type IconName } from "../ui/control";
import { Emoji } from "../ui/RichText";
import { UnicodeEmoji } from "../ui/UnicodeEmoji";
import { center, colors, fade, focus, row, scrollbar, type } from "../ui/theme";
import { emojiCatalog } from "./EmojiCatalog";

const categories = ["表情", "人物", "动物与自然", "食物与饮品", "活动", "旅行与地点", "物品", "符号"];
const tabs: { label: string; icon: IconName }[] = [
  { label: "常用", icon: "star" }, { label: "营地表情", icon: "mood-happy" },
  { label: "通用表情", icon: "world" }, { label: "标签", icon: "hash" },
];
type Choice = { value: string; title: string; remote?: CampEmoji };
type Group = { id: string; name: string; entries: Choice[] };
const pageSize = 42;

function categorize(items: CampEmoji[], byTag: boolean): Group[] {
  const groups = new Map<string, Choice[]>();
  for (const item of items) {
    const keys = byTag ? [...new Set(item.aliases ?? [])] : [item.category || "其他"];
    for (const key of keys) {
      const entries = groups.get(key) ?? [];
      entries.push({ value: ":" + item.name + ":", title: item.name, remote: item });
      groups.set(key, entries);
    }
  }
  return Array.from(groups, ([name, entries]) => ({ id: (byTag ? "tag:" : "camp:") + name, name, entries }));
}

interface Picker {
  app: AppModel;
  select(value: string): void;
  composing?: boolean;
  reaction?: boolean;
  note?: Note;
  hidePinned?: boolean;
  prefix?: string;
}

export function EmojiPopup(p: Picker & {
  trigger(toggle: () => void): JSX.Element;
  onVisible?(value: boolean): void;
}) {
  const settings = () => p.app.ui().emojiPalette;
  const width = () => Math.min(windowSize().width - 20, (35 + 5 * settings().scale) * (4 + settings().width) + 16);
  const drawer = signal(false);
  effect(() => {
    if (!drawer()) return;
    p.onVisible?.(true);
    return () => p.onVisible?.(false);
  });
  const close = () => drawer.set(false);
  return (
    <If when={settings().style === "drawer"} else={
      <Popup width={width()} placement="top" trigger={p.trigger} onVisible={p.onVisible}>
        {dismiss => <EmojiPicker {...p} close={dismiss} />}
      </Popup>
    }>
      {p.trigger(() => drawer.set(true))}
      <If when={drawer()}>
        <Dialog testID="emoji-drawer" animation={reduceMotion() ? "none" : "slide"} accessibilityLabel="表情符号选择器"
          onCancel={close} backdropStyle={{ backgroundColor: "transparent" }}
          style={{ marginTop: "auto", width: "100%", padding: 6, backgroundColor: colors().popup,
            borderTopLeftRadius: 24, borderTopRightRadius: 24, boxShadow: "0 -4px 24px rgba(0,0,0,0.2)" }}>
          <EmojiPicker {...p} close={close} />
        </Dialog>
      </If>
    </If>
  );
}

export function EmojiPicker(p: Picker & { close(): void }) {
  const page = p.app.page();
  const account = p.app.account()?.id;
  const origin = p.app.origin();
  const custom = signal<CampEmoji[]>([]);
  const search = signal("");
  const preview = signal<Choice | null>(null);
  const loading = signal(network().online);
  const failed = signal(!network().online);
  const count = signal(pageSize);
  const groupCount = signal(pageSize);
  const tab = signal(0);
  const expanded = signal("");
  const prefix = p.prefix ?? (p.composing ? "post-emoji" : "reaction");
  const settings = () => p.app.ui().emojiPalette;
  const cell = () => 35 + 5 * settings().scale;
  const height = () => Math.max(124, Math.min((2 + 2 * settings().height) * cell() + 4, windowSize().height - 132));
  const canPick = (choice: Choice) => !p.note || (choice.value.startsWith(":") && loading() && !choice.remote ? false :
    canReactWith(choice.remote, p.note, p.app.account()));
  const unicode: Group[] = categories.map(name => ({ id: "unicode:" + name, name, entries: [] }));
  for (const [value, title, group] of emojiCatalog()) unicode[group].entries.push({ value, title });
  const byName = computed(() => new Map(custom().map(item => [item.name, item])));
  function resolve(value: string): Choice {
    const title = value.startsWith(":") ? value.slice(1, -1) : value;
    return { value, title, remote: value.startsWith(":") ? byName().get(title) : undefined };
  }
  const pinned = computed(() => p.hidePinned ? [] : selectedEmojis(settings(), !!p.reaction).map(resolve));
  const recent = computed(() => settings().recent.map(resolve));
  const query = computed(() => search().trim().toLowerCase().replace(/^:|:$/g, ""));
  const results = computed(() => {
    const term = query();
    if (!term) return [];
    const options: Choice[] = [];
    for (const item of custom()) {
      if ([item.name, item.category, ...(item.aliases ?? [])].some(part => part?.toLowerCase().includes(term))) {
        options.push({ title: item.name, value: ":" + item.name + ":", remote: item });
      }
    }
    for (const group of unicode) {
      for (const item of group.entries) {
        if (group.name.includes(term) || item.value.includes(term) || item.title.includes(term)) options.push(item);
      }
    }
    return options;
  });
  const groups = computed(() => {
    if (tab() === 2) return unicode;
    const grouped = categorize(custom(), tab() === 3);
    return tab() === 0 ? [...grouped, ...unicode] : grouped;
  });
  let disposed = false;
  cleanup(() => { disposed = true; });
  effect(() => {
    if (page !== p.app.page() || account !== p.app.account()?.id || origin !== p.app.origin()) p.close();
  });
  // Only the mounted picker owns its list, thumbnails and pending response.
  if (loading()) {
    void p.app.listEmojis().then(rows => {
      if (!disposed) custom.set(rows);
    }, () => {
      if (!disposed) failed.set(true);
    }).finally(() => { if (!disposed) loading.set(false); });
  }
  if (!p.hidePinned && settings().sync && network().online) void refreshPalettes(p.app).catch(() => {});
  const pick = (choice: Choice) => {
    if (!canPick(choice)) return;
    if (!pinned().some(entry => entry.value === choice.value)) {
      setPalette(p.app, { recent: [choice.value, ...settings().recent.filter(code => code !== choice.value)].slice(0, 32) });
    }
    if (!p.composing) p.close();
    p.select(choice.value);
  };
  const reset = (text: string) => {
    search.set(text);
    preview.set(null);
    expanded.set("");
    count.set(pageSize);
    groupCount.set(pageSize);
  };
  function Choices(options: { items: Choice[]; quick?: boolean; recent?: boolean }) {
    return <View>
      <View style={[row, { flexWrap: "wrap" }]}>
        <Each of={options.items.slice(0, count())} key={(item, index) => item.value + "/" + index}>
          {(item, index) => (
            <View role="button" accessibilityLabel={item().value}
              disabled={!canPick(item())} disabledStyle={{ opacity: 0.4 }}
              testID={prefix + (options.recent ? "-recent-" + index() : options.quick ? item().value.replace(/\ufe0f/g, "") === "❤" ? "-heart" : "-" + index()
                : (item().remote ? "-custom-" : "-unicode-") + item().title)}
              onPress={() => pick(item())} onMouseEnter={() => preview.set(item())} onFocus={() => preview.set(item())}
              style={[center, fade(), { width: cell(), height: cell(), cursor: "pointer", borderRadius: 6, overflow: "hidden" }]}
              hoverStyle={{ backgroundColor: colors().tinted, scale: reduceMotion() ? 1 : 1.12 }}
              activeStyle={{ scale: 0.9 }} focusVisibleStyle={focus()}>
              <If when={item().value.startsWith(":")} else={<UnicodeEmoji code={item().value} origin={origin} size={24}
                style={type(23, item().value === "❤" ? colors().love : colors().fg)} />}>
                <Emoji name={item().value} url={item().remote?.url} origin={origin} size={30} normal />
              </If>
            </View>
          )}
        </Each>
        <If when={options.quick && options.items.length > 0}>
          <Tool icon="settings" label="设置" size={cell()} testID={prefix + "-settings"} onPress={() => {
            p.close();
            p.app.openPage("/settings/emoji-palette");
          }} />
        </If>
      </View>
      <If when={options.items.length > count()}>
        <Button label="显示更多" flat style={{ height: 30 }} onPress={() => count.update(n => n + pageSize)} />
      </If>
    </View>;
  }
  return (
    <View testID={prefix + "-picker"} style={{ height: height(), gap: 4 }}>
      <View style={[row, { paddingHorizontal: 8, gap: 6, borderRadius: 6, backgroundColor: colors().bg }]}>
        <Icon name="search" size={16} color={colors().navText} />
        <Input autoFocus value={search()} onChange={e => reset(e.value)}
          onKeyPress={e => { if (e.key === "Escape") p.close(); }} onSubmit={() => {
          const match = results().find(value => value.title === query() || value.value === query()) ?? results()[0];
          if (match) pick(match);
        }}
          testID={prefix + "-search"} placeholder="搜索表情符号" accessibilityLabel="搜索表情符号"
          style={{ ...type(13), flex: 1, height: 36, caretColor: colors().accent }} />
        <If when={search()}><Tool icon="x" size={24} glyph={15} label="清空搜索" onPress={() => reset("")} /></If>
      </View>
      <Scroll scrollbar={scrollbar()} style={{ flex: 1 }} smoothWheel>
        <If when={query()} else={
          <View>
            <If when={tab() === 0}>
              <Choices items={pinned()} quick />
              <View style={[row, { gap: 5, paddingHorizontal: 8, height: 32 }]}>
                <Icon name="clock" size={14} color={colors().navText} />
                <Text style={type(12, colors().navText)}>最近使用</Text>
              </View>
              <Choices items={recent()} recent />
            </If>
            <Each of={groups().slice(0, groupCount())} key={group => group.id}>
              {(group, index) => <View>
                <View role="button" accessibilityLabel={group().name} accessibilityState={{ expanded: expanded() === group().id }}
                  testID={prefix + "-group-" + index()} style={[row, fade(), { gap: 6, padding: 7, cursor: "pointer", borderRadius: 6 }]}
                  hoverStyle={{ backgroundColor: colors().tinted }} focusVisibleStyle={focus()}
                  onPress={() => { expanded.update(old => old === group().id ? "" : group().id); count.set(pageSize); }}>
                  <Icon name={expanded() === group().id ? "chevron-down" : "chevron-right"} size={14} />
                  <Text style={[type(13), { flex: 1, numberOfLines: 1 }]}>{group().name}</Text>
                  <Text style={type(12, colors().navText)}>{group().entries.length}</Text>
                </View>
                <If when={expanded() === group().id}><Choices items={group().entries} /></If>
              </View>}
            </Each>
            <If when={groups().length > groupCount()}>
              <Button label="更多分类" flat style={{ height: 30 }} onPress={() => groupCount.update(n => n + pageSize)} />
            </If>
          </View>
        }>
          <Choices items={results()} />
        </If>
        <If when={(loading() || failed()) && tab() !== 2}>
          <Text style={[type(12, colors().navText), { padding: 6 }]}>
            {loading() ? "正在加载营地表情…" : "营地表情暂时不可用"}
          </Text>
        </If>
        <If when={!loading() && (query() ? !results().length : !groups().length && !failed())}>
          <Text style={[type(13), { padding: 14 }]}>未找到匹配的表情符号</Text>
        </If>
      </Scroll>
      <View style={[row, { height: 40, paddingHorizontal: 4, gap: 2, borderTopWidth: 1, borderTopColor: colors().divider }]}>
        <Each of={tabs}>
          {(item, index) => <Tool label={item().label} icon={item().icon} size={30} glyph={16}
            testID={prefix + "-tab-" + index()} active={tab() === index()} onPress={() => { reset(""); tab.set(index()); }} />}
        </Each>
        <View style={{ flex: 1 }} />
        <If when={preview()}>
          {value => <View style={[row, { gap: 4, maxWidth: 126 }]}>
            <If when={value().remote} else={<UnicodeEmoji code={value().value} origin={origin} size={22} />}>
              <Emoji name={value().value} url={value().remote?.url} origin={origin} size={29} normal />
            </If>
            <Text style={[type(12), { numberOfLines: 1, flexShrink: 1 }]}>{value().title}</Text>
          </View>}
        </If>
      </View>
    </View>
  );
}
