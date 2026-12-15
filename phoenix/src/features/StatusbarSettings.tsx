// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, effect, Scroll, signal, Text, View, windowSize } from "nsh";
import { Input, Slider } from "nsh/base";
import type { AppModel } from "../app/model";
import { newStatusbar, selectStatusbar, statusbarSizes, validSource, type Statusbar, type StatusbarSize } from "../app/statusbar";
import { Button, FadeIn, Icon, MenuAction, Switch } from "../ui/control";
import { Popup } from "../ui/Popup";
import { reduceMotion } from "../ui/preferences";
import { colors, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";

type Choice = { id: string; name: string };

function ChoiceField(p: { id: string; label: string; selected?: string | null; options: Choice[]; pick(id: string): void }) {
  const current = () => p.options.find(option => option.id === p.selected)?.name ?? "";
  return (
    <View style={{ gap: 5 }}>
      <Text style={type(13, colors().navText)}>{p.label}</Text>
      <Popup width={Math.min(300, windowSize().width - 42)} trigger={toggle => (
        <View role="button" accessibilityLabel={p.label + " " + current()} testID={p.id} onPress={toggle}
          style={[row, fade(), { borderRadius: 7, borderWidth: 1, borderColor: colors().border, minHeight: 42,
            paddingHorizontal: 12, gap: 6, cursor: "pointer" }]} hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
          <Text style={[type(), { flex: 1, numberOfLines: 1 }]}>{current()}</Text>
          <Icon name="chevron-down" color={colors().navText} size={17} />
        </View>
      )}>
        {close => (
          <Scroll scrollbar={scrollbar()} style={{ maxHeight: Math.max(96, Math.min(340, windowSize().height - 165)) }}>
            <If when={!p.options.length}><Text style={[type(13, colors().navText), { padding: 9 }]}>无</Text></If>
            <Each of={p.options} key={option => option.id}>{option => (
              <MenuAction label={option().name} active={p.selected === option().id} testID={p.id + "-" + option().id}
                onPress={() => { const key = option().id; close(); p.pick(key); }} />
            )}</Each>
          </Scroll>
        )}
      </Popup>
    </View>
  );
}

// MkInput.manualSave exposes a commit button only after the field was edited.
function ManualInput(p: { id: string; label: string; value: string; valid?(text: string): boolean; save(text: string): void }) {
  const draft = signal(p.value);
  const composing = signal(false);
  const valid = () => !composing() && (p.valid?.(draft()) ?? true);
  let saved = p.value;
  effect(() => {
    if (p.value !== saved) draft.set(saved = p.value);
  });
  function save() {
    if (draft() === p.value || !valid()) return;
    p.save(draft());
  }
  return (
    <View style={{ gap: 5 }}>
      <Text style={type(13, colors().navText)}>{p.label}</Text>
      <Input value={draft()} testID={p.id} accessibilityLabel={p.label} onChange={event => draft.set(event.value)}
        onSubmit={save} onCompositionChange={event => composing.set(event.composing)}
        style={{ ...type(), height: 42, caretColor: colors().accent, paddingHorizontal: 12, borderRadius: 7,
          borderWidth: 1, borderColor: !composing() && !valid() ? colors().error : colors().border }} />
      <If when={draft() !== p.value}>
        <Button testID={p.id + "-save"} label="保存" primary icon="check" disabled={!valid()} onPress={save}
          style={{ alignSelf: "flex-start", height: 34 }} />
      </If>
    </View>
  );
}

function Editor(p: { bar: Statusbar; lists?: Choice[]; id: string; commit(next: Statusbar): void; remove(): void }) {
  const prefix = (key: string) => p.id + "-" + key;
  const patch = (props: Statusbar["props"]) => p.commit({ ...p.bar, props: { ...p.bar.props, ...props } });
  const sources = () => p.lists ? [{ id: "rss", name: "RSS" }, { id: "userList", name: "列表" }] : [{ id: "rss", name: "RSS" }];
  const speed = signal<number | null>(null);
  const duration = () => speed() ?? p.bar.props.marqueeDuration ?? 100;
  return (
    <View style={{ gap: 14, padding: 16, borderTopWidth: 1, borderTopColor: colors().divider }}>
      <ChoiceField id={prefix("type")} label="类型" selected={p.bar.type} options={sources()}
        pick={value => p.commit(selectStatusbar(p.bar, value === "rss" ? "rss" : "userList"))} />
      <ManualInput id={prefix("name")} label="标签" value={p.bar.name ?? ""} save={name => p.commit({ ...p.bar, name })} />
      <Switch label="Black" testID={prefix("black")} enabled={p.bar.black} onPress={() => p.commit({ ...p.bar, black: !p.bar.black })} />
      <View style={{ gap: 5 }}>
        <Text style={type(13, colors().navText)}>大小</Text>
        <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
          <Each of={Object.keys(statusbarSizes) as StatusbarSize[]} key={key => key}>{size => (
            <Button label={statusbarSizes[size()].label} testID={prefix("size-" + size())} primary={p.bar.size === size()}
              onPress={() => p.commit({ ...p.bar, size: size() })} style={{ minWidth: 46, paddingHorizontal: 12, height: 36 }} />
          )}</Each>
        </View>
      </View>
      <If when={p.bar.type === "rss"}>
        <ManualInput id={prefix("url")} label="URL" value={p.bar.props.url ?? ""} valid={text => validSource(text.trim())}
          save={value => patch({ url: value.trim() })} />
        <Switch label="随机" testID={prefix("shuffle")} enabled={!!p.bar.props.shuffle}
          onPress={() => patch({ shuffle: !p.bar.props.shuffle })} />
      </If>
      <If when={p.bar.type === "userList" && p.lists}>
        <ChoiceField id={prefix("list")} label="列表" selected={p.bar.props.userListId}
          options={p.lists ?? []} pick={userListId => patch({ userListId })} />
      </If>
      <If when={p.bar.type === "rss" || (p.bar.type === "userList" && p.lists)}>
        <ManualInput id={prefix("interval")} label="刷新间隔" value={String(p.bar.props.refreshIntervalSec ?? 120)}
          valid={text => /^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= 2147483}
          save={text => patch({ refreshIntervalSec: Number(text) })} />
        <View style={{ gap: 3 }}>
          <Text style={type(13, colors().navText)}>速度</Text>
          <Slider accessibilityLabel="速度" testID={prefix("duration")} min={5} max={150} step={1} value={duration()}
            indicatorStyle={{ backgroundColor: colors().divider, height: 5 }} rangeStyle={{ backgroundColor: colors().accent }}
            thumbStyle={{ backgroundColor: colors().accent }} trackStyle={{ height: 26 }}
            onChange={e => { if (typeof e.value === "number") speed.set(e.value); }}
            onChangeEnd={e => {
              if (typeof e.value === "number") patch({ marqueeDuration: e.value });
              speed.set(null);
            }} />
          <Text style={type(12, colors().navText)}>{"快 <-> 慢"}</Text>
        </View>
        <Switch label="翻转" testID={prefix("reverse")} enabled={!!p.bar.props.marqueeReverse}
          onPress={() => patch({ marqueeReverse: !p.bar.props.marqueeReverse })} />
      </If>
      <Button label="删除" testID={prefix("remove")} danger onPress={p.remove} style={{ alignSelf: "flex-start" }} />
    </View>
  );
}

function Folder(p: { bar: Statusbar; id: string; lists?: Choice[]; commit(next: Statusbar): void; remove(): void }) {
  const expanded = signal(false);
  const label = () => p.bar.type ?? "未设置";
  return (
    <View style={[sheet(), { overflow: "hidden" }]}>
      <View testID={p.id} role="button" accessibilityState={{ expanded: expanded() }} accessibilityLabel={label() + " " + (p.bar.name || "")}
        style={[row, fade(), { height: 54, paddingHorizontal: 16, gap: 10, cursor: "pointer" }]}
        onPress={() => expanded.update(value => !value)} hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
        <Text style={[type(14, colors().title, 600), { flex: 1, numberOfLines: 1 }]}>{label()}</Text>
        <Text style={[type(13, colors().navText), { maxWidth: "55%", numberOfLines: 1 }]}>{p.bar.name || ""}</Text>
        <Icon name={expanded() ? "chevron-up" : "chevron-down"} size={16} />
      </View>
      <If when={expanded()}>
        <FadeIn offset={reduceMotion() ? 0 : -6}>
          <Editor bar={p.bar} lists={p.lists} id={p.id} commit={p.commit} remove={p.remove} />
        </FadeIn>
      </If>
    </View>
  );
}

export function StatusbarSettings(p: { app: AppModel }) {
  const app = p.app;
  const bars = () => app.ui().statusbars;
  const lists = signal<Choice[]>();
  const failed = signal(false);
  let closed = false;
  cleanup(() => { closed = true; });
  async function load() {
    failed.set(false);
    try {
      const data = await app.collections().lists({ limit: Number.MAX_SAFE_INTEGER });
      if (!closed) lists.set(data.map(({ id, name }) => ({ id, name })));
    } catch { if (!closed) failed.set(true); }
  }
  void load();
  return (
    <View testID="statusbar-settings" style={{ gap: 16 }}>
      <Each of={bars()} key={bar => bar.id}>{(bar, i) => (
        <Folder bar={bar()} id={"statusbar-edit-" + i()} lists={lists()}
          commit={value => app.setUi({ statusbars: bars().map(item => item.id === value.id ? value : item) })}
          remove={() => app.setUi({ statusbars: bars().filter(item => item.id !== bar().id) })} />
      )}</Each>
      <Button primary testID="statusbar-add" label="添加" onPress={() => app.setUi({ statusbars: [...bars(), newStatusbar()] })}
        style={{ alignSelf: "flex-start" }} />
      <If when={failed()}><Button testID="statusbar-retry" label="重试" icon="refresh" flat onPress={load} /></If>
    </View>
  );
}
