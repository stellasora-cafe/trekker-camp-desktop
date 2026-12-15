// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { computed, createMotion, effect, signal, Text, untracked, View, type ListRef } from "nsh";
import { reduceMotion, blurEffect } from "../ui/preferences";
import type { AppModel } from "../app/model";
import { Icon } from "../ui/control";
import { mediaHidden } from "../ui/media";
import { center, colors, focus, row, type } from "../ui/theme";

// TransitionGroup only animates newly prepended keys. Virtualized rows can
// mount many times as the reader scrolls through the same page.
export function incomingRows(rows: () => readonly { id: string }[]) {
  const head = computed(() => rows()[0]?.id);
  let previous: string | undefined;
  const entering = new Set<string>();
  let until = 0;
  effect(() => {
    const current = head();
    const items = untracked(rows);
    const added = previous ? items.findIndex(item => item.id === previous) : 0;
    previous = current;
    entering.clear();
    if (added <= 0 || untracked(reduceMotion)) return;
    until = Date.now() + 700;
    for (let i = 0; i < added; i++) entering.add(items[i].id);
  });
  return (id: string) => {
    if (!entering.delete(id) || Date.now() >= until) return;
    return createMotion({ enter: {
      duration: 700, easing: [0.23, 1, 0.32, 1],
      keyframes: { opacity: [0, 1], translateY: [-64, 0] },
    } }).style;
  };
}

// MkStreamingNotesTimeline.vue uses the scroll container for both the queue and its button.
export function timelineViewport(app: AppModel) {
  let list: ListRef | undefined;
  const atTop = signal(true);
  const following = () => atTop() && !app.hasNewer();
  const top = () => list?.scrollToOffset({ offset: 0, animated: false });
  effect(() => {
    if (app.page() !== "timeline" || mediaHidden() || !following() || !app.pendingCount()) return;
    untracked(app.revealNew);
  });
  // NSH keeps the previous first row anchored when the list can page in both directions.
  const head = computed(() => app.notes()[0]?.id);
  effect(() => {
    if (head() && untracked(following)) top();
  });
  return {
    arrival: incomingRows(app.notes),
    bind(ref: ListRef) { list = ref; },
    scroll(y: number) { atTop.set(y <= 0); },
    release() { app.revealNew(); top(); },
  };
}

const blurMask = "linear-gradient(0deg, transparent, #0000000d 7.75%, #0000001b 11.25%, #00000073 23.55%, #0000008c 26.45%, #000000e4 38.75%, #000000f3 42.25%, #000000 50%)";
const nearMask = "linear-gradient(0deg, transparent, #0000000d 15.5%, #0000001b 22.5%, #00000073 47.1%, #0000008c 52.9%, #000000e4 77.5%, #000000f3 91.9%, #000000)";

export function NewNotes(p: { count: number; testID: string; onPress(): void }) {
  return (
    <If when={p.count > 0}>
      <View style={{ position: "absolute", left: 0, right: 0, top: -0.5, alignItems: "center",
        paddingTop: 10.5, paddingBottom: 10, pointerEvents: "box-none" }}>
        <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0,
          pointerEvents: "none", backdropFilter: blurEffect(2), maskImage: blurMask }} />
        <View style={{ position: "absolute", left: 0, right: 0, top: 0, height: "75%",
          pointerEvents: "none", backdropFilter: blurEffect(4), maskImage: nearMask }} />
        <View testID={p.testID} role="button" accessibilityLabel="新帖子" onPress={p.onPress}
          style={[row, center, { paddingHorizontal: 12, paddingVertical: 6, gap: 4,
            backgroundColor: colors().accent, borderRadius: 999, cursor: "pointer" }]}
          hoverStyle={{ backgroundColor: colors().accentHover }} activeStyle={{ backgroundColor: colors().accentPressed }}
          focusVisibleStyle={focus()}>
          <Icon name="circle-arrow-up" size={16} color={colors().onAccent} />
          <Text style={[type(12.6, colors().onAccent), { lineHeight: 17 }]}>新帖子</Text>
        </View>
      </View>
    </If>
  );
}
