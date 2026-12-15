// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { signal, Text, View } from "nsh";
import { Dialog, Input } from "nsh/base";
import type { DeckColumn } from "../app/interface";
import type { AppModel } from "../app/model";
import { Button, MenuAction, Switch } from "../ui/control";
import { blurEffect, reduceMotion } from "../ui/preferences";
import { colors, row, sheet, type } from "../ui/theme";

export function DeckSettings(p: { app: AppModel }) {
  const app = p.app;
  return (
    <View style={{ gap: 16 }}>
      <View style={[sheet(), { gap: 8, padding: 16 }]}>
        <Text style={type(14, colors().title, 700)}>列对齐</Text>
        <View style={row}>
          <MenuAction label="左" active={app.ui().columnAlign === "left"} testID="deck-align-left"
            style={{ flex: 1 }} onPress={() => app.setUi({ columnAlign: "left" })} />
          <MenuAction label="居中" active={app.ui().columnAlign === "center"} testID="deck-align-center"
            style={{ flex: 1 }} onPress={() => app.setUi({ columnAlign: "center" })} />
        </View>
      </View>
      <View style={[sheet(), { padding: 16, gap: 12 }]}>
        <Text style={type(14, colors().title, 700)}>列间距</Text>
        <View style={[row, { gap: 12 }]}>
          <Button label="−" testID="deck-gap-minus" disabled={app.ui().columnGap <= 0}
            onPress={() => app.setUi({ columnGap: app.ui().columnGap - 1 })} />
          <Text style={type()}>{app.ui().columnGap + "px"}</Text>
          <Button label="+" testID="deck-gap-plus" disabled={app.ui().columnGap >= 32}
            onPress={() => app.setUi({ columnGap: app.ui().columnGap + 1 })} />
        </View>
      </View>
    </View>
  );
}

export function ColumnSettings(p: { column?: DeckColumn; save(name: string, width: number, flexible: boolean): void; close(): void }) {
  const name = signal(p.column?.name ?? "");
  const width = signal(String(p.column?.width ?? 330));
  const flexible = signal(!!p.column?.flexible);
  const label = p.column ? "列设置" : "新建配置文件";
  const valid = () => p.column ? /^\d+$/.test(width()) && Number(width()) >= 100 : !!name().trim();
  const submit = () => { if (valid()) p.save(name().trim(), Number(width()), flexible()); };
  return (
    <Dialog testID="deck-config" role="dialog" accessibilityLabel={label} onCancel={p.close}
      animation={reduceMotion() ? "none" : "fade"} backdropStyle={{ backgroundColor: colors().modal, backdropFilter: blurEffect(4) }}
      style={{ ...sheet(), width: 400, maxWidth: "92%", padding: 24, gap: 14 }}>
      <Text style={type(16, colors().title, 700)}>{label}</Text>
      <Text style={type()}>名称</Text>
      <Input testID="deck-name" accessibilityLabel="名称" autoFocus value={name()} onChange={e => name.set(e.value)}
        onSubmit={submit} style={{ height: 40, backgroundColor: colors().button, borderRadius: 6 }} />
      <If when={p.column}>
        <Text style={type()}>宽度</Text>
        <Input testID="deck-width" accessibilityLabel="宽度" value={width()} onChange={e => width.set(e.value)}
          onSubmit={submit} style={{ height: 40, backgroundColor: colors().button, borderRadius: 6 }} />
        <Switch label="自适应宽度" testID="deck-flex" enabled={flexible()} onPress={() => flexible.set(!flexible())} />
      </If>
      <View style={[row, { gap: 8, justifyContent: "center" }]}>
        <Button primary round label="确定" testID="deck-save" disabled={!valid()} onPress={submit} />
        <Button round label="取消" onPress={p.close} />
      </View>
    </Dialog>
  );
}
