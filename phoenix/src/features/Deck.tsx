// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, computed, createAnimatedValue, Scroll, signal, Text, View, windowSize } from "nsh";
import { changeLayout, columnKeys, columnsByStack, columnTypes, usesTarget, type Move } from "../app/deck";
import type { ColumnType, DeckColumn } from "../app/interface";
import type { AppModel } from "../app/model";
import { Empty, Icon, Loading, MenuAction, Tool, type IconName } from "../ui/control";
import { MediaActive } from "../ui/media";
import { Confirm } from "../ui/Confirm";
import { Popup } from "../ui/Popup";
import { center, colors, ColumnWidth, navWidth, row, scrollbar, sheet, type } from "../ui/theme";
import { ColumnSettings } from "./DeckSettings";
import { columnTargets, DeckFeed, type ColumnTarget } from "./DeckFeed";
import { DeckSoundSettings } from "./SoundSettings";
import { InboxList } from "./Notifications";
import { ChatColumn } from "./Rooms";
import { Timeline } from "./Reading";
import { Widgets } from "./Widgets";

function TargetPicker(p: { app: AppModel; column: DeckColumn; select(target: ColumnTarget): void }) {
  const items = signal<ColumnTarget[]>([]);
  const pending = signal(false);
  const failed = signal(false);
  let closed = false;
  cleanup(() => { closed = true; });
  async function load() {
    if (pending()) return;
    pending.set(true);
    failed.set(false);
    try {
      const result = await columnTargets(p.app, p.column);
      if (!closed) items.set(result);
    } catch {
      if (!closed) failed.set(true);
    } finally {
      if (!closed) pending.set(false);
    }
  }
  void load();
  return (
    <Scroll style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()} contentStyle={{ padding: 12 }}>
      <If when={pending()}><Loading /></If>
      <If when={failed()}><Empty icon="alert-circle" label="加载失败" action="重试" onPress={() => void load()} /></If>
      <If when={!pending() && !failed() && !items().length}><Empty icon={columnTypes[p.column.type][1]} label="没有内容" /></If>
      <Each of={items()} key={target => target.id}>
        {target => <MenuAction label={target().name} testID={"deck-target-" + target().id}
          active={p.column.target === target().id} onPress={() => p.select(target())} />}
      </Each>
    </Scroll>
  );
}

function ColumnBody(p: { app: AppModel; column: DeckColumn }) {
  const kind = p.column.type;
  if (kind === "main") return <Timeline app={p.app} onList={() => {}} />;
  if (kind === "widgets") return <Widgets app={p.app} deck />;
  if (kind === "chat") return <ChatColumn app={p.app} />;
  if (kind === "notifications" || kind === "mentions" || kind === "direct") {
    return <InboxList app={p.app} tab={kind === "notifications" ? "all" : kind === "direct" ? "directNotes" : "mentions"} filter="" />;
  }
  return <DeckFeed app={p.app} column={p.column} />;
}

function Column(p: { app: AppModel; column: DeckColumn; x: number; y: number; stacks: number; count: number }) {
  const app = p.app;
  const column = () => p.column;
  const id = column().id;
  const [label, icon] = columnTypes[column().type];
  const choose = signal(false);
  const settings = signal(false);
  const soundSettings = signal(false);
  const width = signal(column().width);
  const moveX = createAnimatedValue(0);
  const dragging = signal(false);
  const active = MediaActive();
  const collapsed = () => p.count > 1 && column().collapsed;
  const move = (action: Move) => app.setUi({ columns: changeLayout(app.ui().columns, id, action) });
  function change(patch: Partial<DeckColumn>) {
    app.setUi({ columns: app.ui().columns.map(col => col.id === id ? { ...col, ...patch } : col) });
  }
  function option(action: Move, name: string, glyph: IconName, close: () => void) {
    return <MenuAction icon={glyph} label={name} testID={"deck-" + action + "-" + id} onPress={() => { close(); move(action); }} />;
  }
  return (
    <View testID={"deck-column-" + id} onLayout={e => width.set(e.bounds.size.width)}
      style={[sheet(), { flex: collapsed() ? undefined : 1, minHeight: 40, overflow: "hidden",
        translate: [moveX, 0], opacity: dragging() ? 0.8 : 1, zIndex: dragging() ? 2 : 0 }]}>
      <View style={[row, { height: 40, paddingHorizontal: 8, gap: 6, borderBottomColor: colors().divider, borderBottomWidth: 1 }]}>
        <If when={p.count > 1}>
          <Tool icon={collapsed() ? "chevron-down" : "chevron-up"} size={26} label={collapsed() ? "展开" : "折叠"}
            onPress={() => change({ collapsed: !collapsed() })} />
        </If>
        <View style={[row, { flex: 1, gap: 7, height: 40, cursor: "move" }]}
          pan={{ x: moveX }} onPanStart={() => dragging.set(true)} onPanEnd={e => {
            moveX.set(0);
            dragging.set(false);
            if (!e.cancelled && Math.abs(e.translation.x) >= width() / 2) move(e.translation.x > 0 ? "right" : "left");
          }}>
          <Icon name={icon} size={16} />
          <Text style={[type(13, colors().title, 600), { flex: 1, numberOfLines: 1 }]}>{column().name || column().targetName || label}</Text>
        </View>
        <Popup trigger={toggle => <Tool icon="dots" testID={"deck-menu-" + id} size={28} label="列设置" onPress={toggle} />}>
          {close => (
            <View>
              <If when={usesTarget(column().type)}>
                <MenuAction icon={icon} label={label} testID={"deck-change-" + id}
                  onPress={() => { close(); choose.set(true); }} />
                <If when={column().type !== "clip"}>
                  <MenuAction icon="bell" label="新帖子通知设定" testID={"deck-sound-" + id}
                    onPress={() => { close(); soundSettings.set(true); }} />
                </If>
              </If>
              <MenuAction icon="settings" label="列设置" testID={"deck-settings-" + id}
                onPress={() => { close(); settings.set(true); }} />
              <If when={p.x > 0}>{option("left", "向左移动", "arrow-left", close)}</If>
              <If when={p.x + 1 < p.stacks}>{option("right", "向右移动", "arrow-right", close)}</If>
              <If when={p.y > 0}>{option("up", "向上移动", "arrow-up", close)}</If>
              <If when={p.y + 1 < p.count}>{option("down", "向下移动", "arrow-down", close)}</If>
              <If when={p.x > 0}>{option("stack", "向左折叠", "arrow-bar-to-left", close)}</If>
              <If when={p.count > 1}>{option("pop", "向右弹出", "arrow-bar-to-right", close)}</If>
              <MenuAction icon="trash" danger label="删除" testID={"deck-remove-" + id} onPress={() => { close(); move("remove"); }} />
            </View>
          )}
        </Popup>
      </View>
      <If when={!collapsed()}>
        <ColumnWidth.Provider value={width}>
          <MediaActive.Provider value={() => active() && !collapsed()}>
            <If when={choose() || (usesTarget(column().type) && !column().target)} else={
              <Each of={[column()]} key={col => col.id + "-" + col.target}>
                {col => <ColumnBody app={app} column={col()} />}
              </Each>
            }>
              <TargetPicker app={app} column={column()} select={target => {
                change({ target: target.id, targetName: target.name });
                choose.set(false);
              }} />
            </If>
          </MediaActive.Provider>
        </ColumnWidth.Provider>
      </If>
      <If when={settings()}>
        <ColumnSettings column={column()} close={() => settings.set(false)}
          save={(name, nextWidth, flexible) => { settings.set(false); change({ name, width: nextWidth, flexible }); }} />
      </If>
      <If when={soundSettings()}>
        <DeckSoundSettings app={app} columnId={id} value={column().soundSetting} close={() => soundSettings.set(false)}
          save={soundSetting => { soundSettings.set(false); change({ soundSetting }); }} />
      </If>
    </View>
  );
}

export function Deck(p: { app: AppModel }) {
  const app = p.app;
  const ui = app.ui;
  const columns = () => ui().columns;
  const stacks = computed(() => columnsByStack(columns()));
  const gap = () => ui().columnGap;
  const newProfile = signal(false);
  const removing = signal(false);
  const switchTo = (name: string) => {
    const saved = ui().profiles.filter(profile => profile.name !== ui().deckProfile);
    const next = saved.find(profile => profile.name === name);
    app.setUi({ columns: next?.columns ?? [], deckProfile: name,
      profiles: [...saved, { name: ui().deckProfile, columns: columns() }].filter(profile => profile.name !== name) });
  };
  const add = (kind: ColumnType) => {
    const col: DeckColumn = { id: Date.now().toString(36), type: kind, width: 330 };
    app.setUi({ columns: [...columns(), col] });
  };
  return (
    <View testID="deck" style={{ flex: 1, backgroundColor: colors().bg }}>
      <View desktop={{ windowDrag: true }} style={{ height: 36 }} />
      <Scroll testID="deck-scroll" horizontal smoothWheel scrollbar={scrollbar()} style={{ flex: 1 }}
        contentStyle={{ flexGrow: 1, padding: gap(), gap: gap(), flexDirection: "row", alignItems: "stretch",
          justifyContent: ui().columnAlign === "center" ? "center" : "flex-start" }}>
        <If when={columns().length === 0}>
          <View style={[sheet(), center, { padding: 32, gap: 16, alignSelf: "center", maxWidth: windowSize().width - navWidth() - 20 }]}>
            <Text style={type()}>将各列进行组合以创建您自己的界面！</Text>
            <Text style={type()}>可以随时通过工具栏中的 + 来添加列</Text>
          </View>
        </If>
        <Each of={stacks()} key={stack => stack[0].id}>
          {(stack, x) => {
            const flexible = () => stack().some(col => col.flexible);
            return (
              <View style={{ width: Math.max(...stack().map(col => col.width)), flexGrow: flexible() ? 1 : 0,
                minWidth: flexible() ? 350 : undefined, gap: gap(), flexShrink: 0 }}>
                <Each of={stack()} key={col => col.id}>
                  {(col, y) => <Column app={app} column={col()} x={x()} y={y()} stacks={stacks().length} count={stack().length} />}
                </Each>
              </View>
            );
          }}
        </Each>
      </Scroll>
      <View style={[row, { height: 40, paddingHorizontal: 12 }]}>
        <Popup placement="top" trigger={toggle => <Tool icon="caret-down" label={"配置文件: " + ui().deckProfile}
          testID="deck-profiles" onPress={toggle} />}>
          {close => <View>
            <MenuAction label={ui().deckProfile} active onPress={close} />
            <Each of={ui().profiles} key={profile => profile.name}>
              {profile => <MenuAction label={profile().name} onPress={() => { close(); switchTo(profile().name); }} />}
            </Each>
            <MenuAction icon="plus" label="新建配置文件" onPress={() => { close(); newProfile.set(true); }} />
          </View>}
        </Popup>
        <Tool icon="trash" label="删除配置文件" onPress={() => removing.set(true)} />
        <View style={{ flex: 1 }} />
        <Popup placement="top" trigger={toggle => <Tool icon="plus" label="添加列" testID="deck-add" onPress={toggle} />}>
          {close => (
            <Scroll smoothWheel scrollbar={scrollbar()} style={{ maxHeight: windowSize().height - 120 }}>
              <Each of={columnKeys.filter(key => key !== "chat" || app.account()?.policies?.chatAvailability !== "unavailable")} key={key => key}>
                {key => <MenuAction icon={columnTypes[key()][1]} label={columnTypes[key()][0]} testID={"deck-add-" + key()}
                  onPress={() => { close(); add(key()); }} />}
              </Each>
            </Scroll>
          )}
        </Popup>
        <View style={{ flex: 1 }} />
        <Tool icon="settings-2" label="设置" testID="deck-preferences" onPress={() => app.openPage("/settings/deck")} />
      </View>
      <If when={newProfile()}>
        <ColumnSettings close={() => newProfile.set(false)} save={name => {
          newProfile.set(false);
          if (name !== ui().deckProfile) switchTo(name);
        }} />
      </If>
      <If when={removing()}>
        <Confirm id="deck-remove-profile" label="删除配置文件" description={ui().deckProfile} cancel={() => removing.set(false)}
          confirm={() => {
            removing.set(false);
            const [next, ...profiles] = ui().profiles;
            app.setUi({ deckProfile: next?.name ?? "default", columns: next?.columns ?? [], profiles });
          }}>
          <Text style={type()}>{"删除配置文件 " + ui().deckProfile}</Text>
        </Confirm>
      </If>
    </View>
  );
}
