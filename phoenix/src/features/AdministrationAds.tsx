// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { signal, Text, View } from "nsh";
import type { Advertisement } from "../camp/administration";
import { Button, RemoteImage, Switch } from "../ui/control";
import { colors, focus, row, type } from "../ui/theme";
import { Choice, Entry, Folder, Group } from "./AccountSettingsControls";
import { PageControls, pages, type Panel } from "./AdministrationControls";
import { archiveTime, localTime } from "./AdministrationReports";

const weekdays = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];

function Editor(p: Panel & { item?: Advertisement; done(): void }) {
  const s = p.s;
  const item = p.item;
  const id = "ad-" + (item?.id ?? "new");
  const url = signal(item?.url ?? "");
  const image = signal(item?.imageUrl ?? "");
  const memo = signal(item?.memo ?? "");
  const place = signal(item?.place ?? "square");
  const ratio = signal(String(item?.ratio ?? 1));
  const now = new Date().toISOString();
  const start = signal(localTime(item?.startsAt ?? now));
  const end = signal(localTime(item?.expiresAt ?? now));
  const days = signal(item?.dayOfWeek ?? 0);
  const sensitive = signal(!!item?.isSensitive);
  function save() {
    const startsAt = archiveTime(start(), item?.startsAt);
    const expiresAt = archiveTime(end(), item?.expiresAt);
    if (startsAt === null || expiresAt === null || !Number.isFinite(startsAt) || !Number.isFinite(expiresAt)) {
      s.app.inform("日期和时间格式无效。");
      return;
    }
    const data = { url: url(), imageUrl: image(), ratio: Number(ratio()), place: place(), priority: item?.priority ?? "middle",
      startsAt, expiresAt, isSensitive: sensitive(), dayOfWeek: days(), memo: memo() };
    void s.change<unknown>(() => item ? s.admin.updateAd(item.id, data) : s.admin.createAd(data), () => {
      if (s.current()) { s.app.inform("已保存"); if (!item) p.done(); }
    });
  }
  function remove() {
    s.ask(id + "-remove", "要删掉「" + url() + "」吗？", () => {
      if (!item) p.done();
      else void s.change(() => s.admin.deleteAd(item.id), p.done, true);
    });
  }
  return <Group>
    <If when={url() && image()}>
      <View role="button" accessibilityLabel={url()} focusVisibleStyle={focus()} style={{ cursor: "pointer", alignItems: "center" }}
        onPress={() => s.app.openExternal(url())}>
        <RemoteImage url={image()} alt={url()} mode="contain" style={{ width: "100%", height: place() === "square" ? 196 : 96 }} />
      </View>
    </If>
    <Text style={type()}>URL</Text>
    <Entry id={id + "-url"} label="URL" value={url()} set={url.set} locked={s.busy()} />
    <Text style={type()}>图片 URL</Text>
    <Entry id={id + "-image"} label="图片 URL" value={image()} set={image.set} locked={s.busy()} />
    <Choice id={id + "-place"} label="Form" value={place()} change={place.set} disabled={s.busy()}
      options={{ square: "square", horizontal: "horizontal", "horizontal-big": "horizontal-big" }} />
    <View style={[row, { gap: 10, flexWrap: "wrap" }]}>
      <View style={{ flex: 1, minWidth: 95, gap: 6 }}>
        <Text style={type()}>比率</Text>
        <Entry id={id + "-ratio"} label="比率" value={ratio()} set={ratio.set} locked={s.busy()} />
      </View>
      <View style={{ flex: 2, minWidth: 154, gap: 6 }}>
        <Text style={type()}>开始时间</Text>
        <Entry id={id + "-start"} label="开始时间" value={start()} set={start.set} locked={s.busy()} />
      </View>
      <View style={{ flex: 2, minWidth: 154, gap: 6 }}>
        <Text style={type()}>截止时间</Text>
        <Entry id={id + "-end"} label="截止时间" value={end()} set={end.set} locked={s.busy()} />
      </View>
    </View>
    <Switch label="敏感内容" testID={id + "-sensitive"} enabled={sensitive()} disabled={s.busy()} onPress={() => sensitive.update(v => !v)} />
    <Folder id={id + "-advanced"} label="高级设置">{() => <View style={{ gap: 4 }}>
      <Text style={type(12, colors().navText)}>星期几是根据服务器的时区确定的。</Text>
      <Each of={weekdays} key={label => label}>{(label, index) =>
        <Switch testID={id + "-day-" + index()} label={label()} enabled={!!(days() & (1 << index()))}
          disabled={s.busy()} onPress={() => days.update(v => v ^ (1 << index()))} />
      }</Each>
    </View>}</Folder>
    <Text style={type()}>备注</Text>
    <Entry id={id + "-memo"} label="备注" value={memo()} set={memo.set} locked={s.busy()} multiline />
    <View style={[row, { gap: 10 }]}>
      <Button primary testID={id + "-save"} label="保存" icon="device-floppy" onPress={save}
        disabled={s.busy() || !url() || !image() || !ratio().trim() || !Number.isInteger(Number(ratio()))} />
      <Button danger testID={id + "-remove"} label="删除" icon="trash" disabled={s.busy()} onPress={remove} />
    </View>
  </Group>;
}

export function Ads(p: Panel) {
  const state = signal("all");
  const creating = signal(false);
  const list = pages(p.s, cursor => p.s.admin.ads(state() === "all" ? null : state() === "publishing", cursor));
  function reset() { creating.set(false); list.reset(); }
  return <View style={{ gap: 14 }}>
    <View style={row}><Button primary label="添加" icon="plus" testID="ad-add" disabled={creating() || p.s.busy()} onPress={() => creating.set(true)} /></View>
    <Choice id="ads-state" label="状态" value={state()} options={{ all: "全部", publishing: "投递中", expired: "已过期" }}
      change={v => { state.set(v); reset(); }} />
    <If when={creating()}><Editor s={p.s} done={reset} /></If>
    <Each of={list.rows()} key={ad => ad.id}>{ad => <Editor s={p.s} item={ad()} done={list.reload} />}</Each>
    <PageControls list={list} id="ads" />
  </View>;
}
