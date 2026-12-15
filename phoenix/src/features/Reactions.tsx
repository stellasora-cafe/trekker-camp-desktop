// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { computed, createMotion, signal, Text, View } from "nsh";
import { Ask, reduceMotion } from "../ui/preferences";
import type { AppModel } from "../app/model";
import type { Note } from "../camp/types";
import { ControlPrefix, Tool } from "../ui/control";
import { Emoji } from "../ui/RichText";
import { UnicodeEmoji } from "../ui/UnicodeEmoji";
import { colors, fade, focus, row, type } from "../ui/theme";
import { EmojiPopup } from "./EmojiPicker";

function reactionHandler(app: AppModel) {
  const ask = Ask();
  return (note: Note, value: string | null, animate?: () => void) => {
    function submit() {
      if (app.ui().animation) animate?.();
      app.react(note, value);
    }
    if (value && app.ui().confirmOnReact) {
      ask({ id: "confirm-reaction", text: "要用 “" + value.replace("@.", "") + "” 进行回应吗？", confirm: submit });
    } else submit();
  };
}

export function ReactAction(p: { app: AppModel; note: Note; size: number; compact?: boolean; guest?: boolean }) {
  const prefix = ControlPrefix();
  const react = reactionHandler(p.app);
  const heart = () => p.note.reactionAcceptance === "likeOnly";
  const direct = () => p.guest || p.note.myReaction || heart();
  const style = { get minWidth() { return p.compact ? 32 : 36; }, height: 28 };
  return (
    <If when={direct()} else={
      <EmojiPopup app={p.app} reaction note={p.note} select={value => react(p.note, value)} trigger={toggle => (
        <Tool icon="plus" label="添加回应" testID={prefix() + "react-" + p.note.id} color={colors().navText}
          size={28} glyph={p.size} style={style} count={p.app.ui().showReactionsCount ? p.note.reactionCount : undefined} onPress={toggle} />
      )} />
    }>
      <Tool icon={heart() ? "heart" : p.note.myReaction ? "minus" : "plus"} size={28} glyph={p.size}
        style={style} color={p.note.myReaction ? heart() ? colors().love : colors().accent : colors().navText}
        count={heart() || p.app.ui().showReactionsCount ? p.note.reactionCount : undefined}
        label={p.note.myReaction ? "撤销回应" : "添加回应"} testID={prefix() + "react-" + p.note.id}
        onPress={() => p.guest ? p.app.login() : p.app.react(p.note, p.note.myReaction ? null : "❤")} />
    </If>
  );
}

export function ReactionLabel(p: { app: AppModel; name: string; note?: Note; size: number }) {
  const name = () => p.name.replace(/@\.:$/, ":");
  return (
    <If when={name().startsWith(":")} else={
      <UnicodeEmoji code={name()} origin={p.app.origin()} size={p.size}
        style={type(p.size, name() === "❤" ? colors().love : colors().fg)} />
    }>
      <Emoji name={name()} origin={p.app.origin()} url={p.note?.reactionEmojis?.[name().slice(1, -1)]} size={p.size * 1.25} />
    </If>
  );
}

function Reaction(p: { app: AppModel; note: Note; name: string; guest?: boolean }) {
  const react = reactionHandler(p.app);
  const mine = () => p.name === p.note.myReaction;
  const motion = createMotion();
  const over = signal(false);
  function change() {
    if (p.guest) return p.app.login();
    react(p.note, mine() ? null : p.name, () => {
      if (!reduceMotion()) void motion.play({ duration: 300, keyframes: { scale: [1, 1.3, 0.9, 1] } });
    });
  }
  return (
    <View role="button" accessibilityLabel={p.name + " " + p.note.reactions[p.name]}
      onPress={change} onMouseEnter={() => over.set(true)} onMouseLeave={() => over.set(false)}
      style={[row, fade(), { cursor: "pointer", gap: 4, paddingHorizontal: 5, height: 42, borderRadius: 6,
        backgroundColor: mine() ? colors().tinted : p.guest ? "transparent" : over() ? "rgba(0,0,0,0.1)" : colors().button,
        borderWidth: 1, borderColor: mine() ? colors().accent : "transparent" }]} focusVisibleStyle={focus()}>
      <View style={[motion.style, { maxWidth: 70 }]}><ReactionLabel app={p.app} name={p.name} note={p.note} size={21} /></View>
      <Text style={type(14.7, mine() ? colors().accent : colors().fg)}>{p.note.reactions[p.name]}</Text>
    </View>
  );
}

export function Reactions(p: { app: AppModel; note: Note; guest?: boolean; detail?: boolean }) {
  const prefix = ControlPrefix();
  let lastId = "";
  let order: string[] = [];
  // MkReactionsViewer keeps existing buttons in place when counts change.
  // A reader's own reaction is always available for undo beyond the cutoff.
  const reactions = computed(() => {
    const note = p.note;
    const maximum = p.detail ? Infinity : 16;
    const names = Object.keys(note.reactions).filter(name => note.reactions[name] > 0);
    const previous = lastId === note.id ? order.filter(name => note.reactions[name] > 0) : [];
    const sorted = names.sort((a, b) => note.reactions[b] - note.reactions[a]).slice(0, maximum);
    order = [...new Set([...previous, ...sorted])].slice(0, maximum);
    lastId = note.id;
    if (note.myReaction && !order.includes(note.myReaction) && note.reactions[note.myReaction]) order.push(note.myReaction);
    return { visible: order, more: names.length > maximum };
  });
  return (
    <View style={[row, { flexWrap: "wrap", gap: 4, marginTop: 6 }]}>
      <Each of={reactions().visible} key={name => name}>
        {name => <Reaction app={p.app} note={p.note} name={name()} guest={p.guest} />}
      </Each>
      <If when={reactions().more}>
        <View testID={prefix() + "reactions-more-" + p.note.id} role="button" style={{ cursor: "pointer", padding: 8 }}
          onPress={() => p.guest ? p.app.login() : p.app.showDetail(p.note.id, "reactions")} focusVisibleStyle={focus()}>
          <Text style={type(13, colors().accent)}>更多！</Text>
        </View>
      </If>
    </View>
  );
}
