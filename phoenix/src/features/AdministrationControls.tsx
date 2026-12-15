// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, signal, Text, View } from "nsh";
import type { AdministrationApi } from "../camp/administration";
import type { User } from "../camp/types";
import { Avatar } from "../ui/Avatar";
import { Button, Empty, Tool } from "../ui/control";
import { center, colors, fade, focus, row, type } from "../ui/theme";
import { dataset, Entry, Status, type Scope } from "./AccountSettingsControls";

export type AdminScope = Scope & { admin: AdministrationApi; web(path?: string): void };
export type Panel = { s: AdminScope };
export const handle = (user: User) => "@" + user.username + (user.host ? "@" + user.host : "");

export function Person(p: Panel & { user: User; id?: string; detail?: string }) {
  return <View testID={p.id ?? "admin-person-" + p.user.id} role="button" accessibilityLabel={handle(p.user)}
    onPress={() => p.s.app.openPage("/admin/user/" + p.user.id)} hoverStyle={{ backgroundColor: colors().tinted }}
    style={[row, fade(), { gap: 12, padding: 10, borderRadius: 10, cursor: "pointer" }]} focusVisibleStyle={focus()}>
    <Avatar size={40} user={p.user} />
    <View style={{ flex: 1, gap: 3 }}>
      <Text style={[type(14, colors().title, 700), { numberOfLines: 1 }]}>{p.user.name || p.user.username}</Text>
      <Text style={[type(13, colors().navText), { numberOfLines: 1 }]}>{handle(p.user)}</Text>
    </View>
    <If when={p.detail}><Text style={type(12, colors().navText)}>{p.detail}</Text></If>
  </View>;
}

export function pages<T extends { id: string }>(s: AdminScope, read: (cursor: string | undefined, offset: number) => Promise<T[]>, limit = 10) {
  let generation = 0;
  let cursors: string[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const index = signal(0);
  const source = dataset(s, async () => {
    const ticket = ++generation;
    const rows = await read(cursors.at(-1), cursors.length * limit);
    if (s.current() && ticket === generation) index.set(cursors.length);
    return rows.slice(0, limit);
  });
  cleanup(() => { clearTimeout(timer); generation++; });
  function load(stack: string[]) {
    clearTimeout(timer);
    if (!s.current()) return;
    cursors = stack;
    source.value.set(null);
    void source.reload();
  }
  const rows = () => source.value() ?? [];
  return {
    source, rows, index,
    reload: () => load(cursors), reset: () => load([]),
    search() { clearTimeout(timer); timer = setTimeout(() => load([]), 260); },
    prev: () => load(cursors.slice(0, -1)),
    next() {
      const id = rows().at(-1)?.id;
      if (id && !cursors.includes(id)) load([...cursors, id]);
    },
    hasMore: () => rows().length === limit,
  };
}

export function PageControls<T extends { id: string }>(p: { list: ReturnType<typeof pages<T>>; id: string }) {
  return <View style={{ gap: 8 }}>
    <Status source={p.list.source} />
    <If when={p.list.source.value()?.length === 0}>
      <Empty icon="search" label="无" />
    </If>
    <If when={p.list.index() > 0 || p.list.hasMore()}>
      <View style={[row, center, { gap: 8 }]}>
        <Tool icon="chevron-left" label="上一页" disabled={p.list.source.pending() || p.list.index() === 0} testID={p.id + "-prev"} onPress={p.list.prev} />
        <Text style={type(13)}>{p.list.index() + 1}</Text>
        <Tool icon="chevron-right" label="下一页" disabled={p.list.source.pending() || !p.list.hasMore()} testID={p.id + "-next"} onPress={p.list.next} />
      </View>
    </If>
  </View>;
}

export function NoteEditor(p: Panel & { id: string; value: string; save(text: string): Promise<void>; dialog?: boolean }) {
  const note = signal(p.value);
  const saved = signal(p.value);
  return <View style={{ gap: 8 }}>
    <Entry id={p.id} label="管理笔记" multiline value={note()} set={note.set} locked={p.s.busy()} />
    <Text style={type(12, colors().navText)}>可以用来记录仅在管理员之间共享的笔记。</Text>
    <If when={note() !== saved()}>
      <Button primary label="保存" icon="check" testID={p.id + "-save"} disabled={p.s.busy()}
        onPress={() => { const text = note(); void p.s.change(() => p.save(text), () => saved.set(text), p.dialog); }} />
    </If>
  </View>;
}
