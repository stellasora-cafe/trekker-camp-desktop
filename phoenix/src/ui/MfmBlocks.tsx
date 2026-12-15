// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Scroll, signal, Text, untracked, View, type JSX, type TextStyle } from "nsh";
import { Input, TextView } from "nsh/base";
import type { DriveFile } from "../camp/types";
import { Icon } from "./control";
import { FileTile } from "../features/Media";
import { copyText, safeTarget, tableRows, type MfmNode } from "./mfm";
import { colors, focus, row, scrollbar, type } from "./theme";

export function MfmSearch(p: { query: string; open(target: string): void }) {
  const query = signal(p.query);
  const submit = () => {
    if (query().trim()) p.open("https://www.google.com/search?q=" + encodeURIComponent(query()));
  };
  return (
    <View style={[row, { marginVertical: 8, height: 40 }]}>
      <Input value={query()} onChange={e => query.set(e.value)} onSubmit={submit} accessibilityLabel="搜索词"
        placeholder={p.query} style={{ ...type(16), flex: 1, minWidth: 0, height: 40, paddingHorizontal: 10,
          borderWidth: 1, borderColor: colors().divider, borderTopLeftRadius: 4, borderBottomLeftRadius: 4 }} />
      <View role="button" onPress={submit} accessibilityLabel="使用 Google 搜索" focusVisibleStyle={focus()}
        hoverStyle={{ backgroundColor: colors().buttonHover }} style={[row, { height: 40, cursor: "pointer",
          paddingHorizontal: 14, borderWidth: 1, borderLeftWidth: 0, borderColor: colors().divider, gap: 6,
          borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: colors().button }]}>
        <Icon name="search" size={15} />
        <Text style={type(13)}>使用 Google 搜索</Text>
      </View>
    </View>
  );
}

export function MfmImage(p: { file?: DriveFile; index: number; origin: string; open(target: string): void }) {
  const ratio = () => {
    const { width, height } = p.file?.properties ?? {};
    return width && height && width > 0 && height > 0 ? width / height : 16 / 9;
  };
  return (
    <If when={p.file && safeTarget(p.file.url, p.origin)} else={
      <Text style={[type(13), { opacity: 0.6 }]}>{"找不到第 " + p.index + " 张插图"}</Text>
    }>
      <View style={{ marginVertical: 8, width: Math.max(1, 280 * ratio()), maxWidth: "100%",
        maxHeight: 280, aspectRatio: ratio() }}>
        <FileTile app={{ openExternal: p.open }} file={p.file!} height={280} />
      </View>
    </If>
  );
}

type TableProps = {
  nodes: MfmNode[];
  size: number;
  label(cell: MfmNode[]): string | undefined;
  render(cell: MfmNode[], header: boolean, labelled: boolean): JSX.Element;
};

export function MfmTable(p: TableProps) {
  const rows = tableRows(p.nodes);
  const columns = rows.reduce((n, cells) => Math.max(n, cells.length), 1);
  // Padding every ragged row can multiply a single long row by thousands.
  // Keep the text readable for such input without allocating the full grid.
  if (rows.length * columns > 2048) {
    return <Text style={type(p.size)}>{copyText(p.nodes, false)}</Text>;
  }
  // A ticking timestamp updates its text without rebuilding the grid.
  const widths = untracked(() => Array.from({ length: columns }, (_, col) => {
    const max = rows.reduce((n, row) => Math.max(n, copyText(row[col] ?? [], false).length), 1);
    return Math.min(224, Math.max(52, Math.ceil(max * p.size + 18)));
  }));
  return (
    <Scroll horizontal scrollbar={scrollbar()} style={{ marginVertical: p.size / 2, maxWidth: "100%" }}>
      <View role="table" style={{ borderTopWidth: 1, borderLeftWidth: 1, borderColor: colors().divider }}>
        {rows.map((cells, i) => (
          <View role="row" style={{ flexDirection: "row", backgroundColor: i === 0 ? colors().bg : "transparent" }}>
            {widths.map((width, col) => {
              const cell = cells[col] ?? [];
              const label = p.label(cell);
              return (
                <View role={i === 0 ? "columnheader" : "cell"} accessible={label ? true : undefined}
                  accessibilityLabel={label}
                  style={{ width, paddingHorizontal: 8, paddingVertical: 4, borderColor: colors().divider,
                    borderRightWidth: 1, borderBottomWidth: 1 }}>
                  {p.render(cell, i === 0, !!label)}
                </View>
              );
            })}
          </View>
        ))}
      </View>
    </Scroll>
  );
}

export function MfmCode(p: { text: string; lang?: string; style: TextStyle }) {
  return (
    <View style={{ marginVertical: 6, padding: 10, borderRadius: 6, backgroundColor: colors().button }}>
      <If when={p.lang}><Text style={[type(11), { opacity: 0.7 }]}>{p.lang}</Text></If>
      <TextView selectable codeBlockLanguageLabel={false}
        document={{ blocks: [{ type: "codeBlock", code: p.text, language: p.lang, wrap: false }] }}
        codeBlockActions={[{ id: "copy", label: "复制代码" }]} renderCodeBlockAction={() => <Icon name="copy" size={14} />}
        styles={{ codeBlock: { padding: 0, backgroundColor: "transparent" },
          codeBlockCode: [p.style, { fontFamily: "monospace", padding: 0 }] }} />
    </View>
  );
}
