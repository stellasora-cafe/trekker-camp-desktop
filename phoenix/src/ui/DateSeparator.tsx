// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { computed, Text, View } from "nsh";
import { Icon } from "./control";
import { center, colors, row, type } from "./theme";

const label = (date: Date) => date.getMonth() + 1 + "/" + date.getDate();

export function DateSeparator(p: { previous?: string; next: string }) {
  const dates = computed(() => {
    if (!p.previous) return;
    const before = new Date(p.previous);
    const after = new Date(p.next);
    if (before.toDateString() === after.toDateString()) return;
    return { before: label(before), after: label(after) };
  });
  return (
    <If when={dates()}>
      {pair => (
        <View style={[row, center, { backgroundColor: colors().panel, gap: 12, paddingVertical: 8,
          borderBottomWidth: 0.5, borderBottomColor: colors().divider }]}>
          <View style={[row, { gap: 4 }]}>
            <Icon name="chevron-up" size={12} />
            <Text style={type(12)}>{pair().before}</Text>
          </View>
          <View style={{ height: 12, width: 1, backgroundColor: colors().divider }} />
          <View style={[row, { gap: 4 }]}>
            <Text style={type(12)}>{pair().after}</Text>
            <Icon name="chevron-down" size={12} />
          </View>
        </View>
      )}
    </If>
  );
}
