// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { batch, cleanup, computed, effect, List, network, Scroll, signal, Text, View, windowSize,
  type InputRef, type JSX, type ViewToken } from "nsh";
import { blurEffect } from "../ui/preferences";
import { Dialog as NativeDialog, Input } from "nsh/base";
import type { AppModel } from "../app/model";
import { mergePage } from "../app/window";
import type { DriveFile, User } from "../camp";
import { Avatar } from "../ui/Avatar";
import { Button, FadeIn, Icon, Loading, MenuAction, RemoteImage, Tool } from "../ui/control";
import { MediaActive, mediaHidden } from "../ui/media";
import { center, colors, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { decorations, grid, pasteCells, spreadsheet, tableSource, type Table } from "./ComposerText";

interface Dialog {
  close(): void;
  composition(e: { composing: boolean }): void;
}

export function Panel(p: {
  title: string; width: number; close(): void; children: JSX.Element; confirm?(): void;
  disabled?: boolean; confirmLabel?: string; showConfirmLabel?: boolean; testID?: string;
}) {
  return (
    <NativeDialog animation="none" testID="post-panel" closeOnEscape={false} accessibilityLabel={p.title}
      onOpenChange={p.close} backdropStyle={{ backgroundColor: colors().modal, backdropFilter: blurEffect(4) }}
      style={{ ...center, margin: "auto", width: p.width, maxWidth: "95%" }}>
      <FadeIn popup style={{ ...sheet(), width: "100%", maxHeight: windowSize().height - 48,
        overflow: "hidden", boxShadow: "0 4px 32px " + colors().shadow }}>
        <View style={[row, { paddingHorizontal: 10, height: 56, borderBottomColor: colors().divider, borderBottomWidth: 1 }]}>
          <Tool icon="x" label="取消" testID="post-panel-cancel" onPress={p.close} />
          <Text style={[type(15, colors().fg, 700), { flex: 1, textAlign: p.showConfirmLabel ? "left" : "center" }]}>{p.title}</Text>
          <If when={p.confirm} else={<View style={{ width: 36 }} />}>
            <If when={p.showConfirmLabel} else={
              <Tool icon="check" label={p.confirmLabel ?? "确定"} color={colors().accent} disabled={p.disabled}
                testID={p.testID ?? "post-panel-ok"} onPress={() => p.confirm?.()} />
            }>
              <Button primary round icon="check" label={p.confirmLabel ?? "确定"} disabled={p.disabled}
                testID={p.testID ?? "post-panel-ok"} onPress={() => p.confirm?.()}
                style={{ flexDirection: "row-reverse", gap: 3, minWidth: 100, height: 31, paddingHorizontal: 12, marginRight: 6 }}
                textStyle={type(12.6, colors().onAccent, 700)} />
            </If>
          </If>
        </View>
        {p.children}
      </FadeIn>
    </NativeDialog>
  );
}

function TableCell(p: {
  row: number; col: number; value: string; update(values: string[][]): void;
  composition: Dialog["composition"];
}) {
  let input: InputRef | undefined;
  return (
    <Input ref={ref => { input = ref; }} value={p.value} autoFocus={p.row === 0 && p.col === 0}
      accessibilityLabel={`第 ${p.row + 1} 行第 ${p.col + 1} 列`} testID={`post-cell-${p.row}-${p.col}`}
      onChange={e => p.update([[e.value]])} onCompositionChange={p.composition}
      pasteBehavior="report" pasteMaxSize={0} onPaste={e => {
        const pasted = spreadsheet(e.text);
        if (pasted) p.update(pasted);
        else if (e.text) input?.insertText(e.text);
      }}
      style={{ ...type(14, colors().fg, p.row === 0 ? 700 : 400), width: 140, height: 36, paddingHorizontal: 8,
        backgroundColor: p.row === 0 ? colors().bg : "transparent", caretColor: colors().accent,
        borderWidth: 1, borderColor: colors().divider }} focusStyle={{ borderColor: colors().accent }} />
  );
}

export function TableEditor(p: Dialog & { initial: Table; done(value: string): void }) {
  const rows = signal(p.initial.rows);
  const columns = () => rows()[0]?.length ?? 1;
  return (
    <Panel title="表格编辑器" width={720} close={p.close} disabled={!tableSource(rows())}
      confirm={() => p.done(tableSource(rows()))} testID="post-table-insert">
      <View style={[row, { flexWrap: "wrap", padding: 16, gap: 8 }]}>
        <Button icon="plus" label="添加行" testID="post-table-add-row" style={{ height: 32 }}
          onPress={() => rows.update(old => grid([...old, []]))} />
        <Button icon="plus" label="添加列" testID="post-table-add-column" style={{ height: 32 }}
          onPress={() => rows.update(old => grid(old, 1))} />
        <Text style={type(12, colors().navText)}>第一行作为表头</Text>
      </View>
      <Scroll scrollbar={scrollbar()} style={{ height: Math.max(140, Math.min(400, windowSize().height - 200)), flexShrink: 1 }}>
        <Scroll horizontal scrollbar={scrollbar()} style={{ marginHorizontal: 16 }}>
          <View style={{ paddingBottom: 16 }}>
            <View style={row}>
              <Each of={rows()[0]} key="index">
                {(_, column) => <View style={[center, { width: 140, height: 28 }]}>
                  <If when={columns() > 1}>
                    <Tool icon="x" size={24} glyph={14} label={`删除第 ${column() + 1} 列`} testID={"post-table-del-col-" + column()}
                      onPress={() => rows.update(old => old.map(cells => cells.filter((_, i) => i !== column())))} />
                  </If>
                </View>}
              </Each>
            </View>
            <Each of={rows()} key="index">
              {(cells, ri) => <View style={row}>
                <Each of={cells()} key="index">
                  {(cell, ci) => <TableCell row={ri()} col={ci()} value={cell()} composition={p.composition}
                    update={values => rows.update(old => pasteCells(old, ri(), ci(), values))} />}
                </Each>
                <If when={rows().length > 1}>
                  <Tool icon="x" size={28} glyph={14} label={`删除第 ${ri() + 1} 行`} testID={"post-table-del-row-" + ri()}
                    onPress={() => rows.update(old => old.filter((_, i) => i !== ri()))} />
                </If>
              </View>}
            </Each>
          </View>
        </Scroll>
      </Scroll>
    </Panel>
  );
}

export function PasteTablePrompt(p: { close(): void; choose(table: boolean): void }) {
  return (
    <Panel title="粘贴" width={390} close={p.close}>
      <View style={[center, { padding: 24, gap: 22 }]}>
        <Text style={type()}>检测到表格数据，要转换为表格吗？</Text>
        <View style={[row, { gap: 12 }]}>
          <Button label="保留原文" testID="post-paste-plain" onPress={() => p.choose(false)} />
          <Button label="转为表格" testID="post-paste-table" primary onPress={() => p.choose(true)} />
        </View>
      </View>
    </Panel>
  );
}

const DRIVE_COLUMNS = 5;
const DRIVE_PAGE = DRIVE_COLUMNS * 5;
const DRIVE_WINDOW = DRIVE_PAGE * 4;
type DriveDirection = "older" | "newer";

export function DrivePicker(p: { app: Pick<AppModel, "draft" | "browseDrive" | "addDriveFiles">; single?(file: DriveFile): void; close(): void }) {
  const files = signal<DriveFile[]>([]);
  const height = () => Math.min(windowSize().height - 178, 720, Math.ceil(files().length / DRIVE_COLUMNS) * 108 + 32);
  // NSH can keep three viewports mounted. Retain their geometry and keyboard
  // targets, but lease pixels only for visible rows and one row on either side.
  const active = MediaActive();
  const range = signal<[string, string] | null>(null);
  const nearby = computed(() => {
    const rows = files(), bounds = range();
    const first = bounds ? rows.findIndex(file => file.id === bounds[0]) : -1;
    const last = bounds ? rows.findIndex(file => file.id === bounds[1]) : -1;
    const from = Math.max(0, first - DRIVE_COLUMNS);
    const to = last < 0 ? (Math.ceil(height() / 98) + 1) * DRIVE_COLUMNS : last + 1 + DRIVE_COLUMNS;
    return new Set(rows.slice(from, to).map(file => file.id));
  });
  let pending: [string, string];
  let frame: number | undefined;
  function visibleRows(items: ViewToken<DriveFile>[]) {
    if (!items.length) return;
    // A page splice can report the previous indices and their corrected
    // positions in the same frame. Keep the final file IDs across the swap.
    pending = [items[0].item.id, items.at(-1)!.item.id];
    if (frame === undefined) frame = requestAnimationFrame(() => {
      frame = undefined;
      range.set(pending);
    });
  }
  // Selections belong to the draft in progress, independent of the four
  // pages around the viewport and the native list's recycled thumbnails.
  const picked = signal<DriveFile[]>([]);
  const busy = signal<DriveDirection | null>(null);
  const error = signal<DriveDirection | null>(null);
  const older = signal(true);
  const newer = signal(false);
  const limit = () => p.single ? 1 : 16 - p.app.draft().files.length;
  const checked = (id: string) => picked().some(item => item.id === id);
  const attached = (id: string) => !p.single && p.app.draft().files.some(item => item.id === id);
  function toggle(file: DriveFile) {
    if (checked(file.id)) picked.update(old => old.filter(item => item.id !== file.id));
    else if (p.single) picked.set([file]);
    else if (!attached(file.id) && picked().length < limit()) picked.update(old => [...old, file]);
  }
  let disposed = false;
  cleanup(() => {
    disposed = true;
    if (frame !== undefined) cancelAnimationFrame(frame);
  });
  async function load(direction: DriveDirection, manual = false) {
    const forward = direction === "older";
    const more = forward ? older : newer;
    if (disposed || mediaHidden() || busy() || !more() || (!manual && error() === direction)) return;
    busy.set(direction);
    error.set(null);
    try {
      const page = await p.app.browseDrive(forward
        ? { limit: DRIVE_PAGE, untilId: files().at(-1)?.id }
        : { limit: DRIVE_PAGE, sinceId: files()[0].id });
      if (disposed) return;
      const current = files();
      const next = mergePage(current, page, direction, DRIVE_WINDOW);
      // Drop whole rows from the top so a short last page never shifts columns.
      const removed = forward ? current.length + next.added - next.rows.length : 0;
      const partial = removed % DRIVE_COLUMNS;
      batch(() => {
        more.set(page.length === DRIVE_PAGE && next.added > 0);
        if (next.trimmed) (forward ? newer : older).set(true);
        files.set(partial ? next.rows.slice(DRIVE_COLUMNS - partial) : next.rows);
      });
    } catch {
      if (!disposed) error.set(direction);
    } finally {
      if (!disposed) busy.set(null);
    }
  }
  const edge = (direction: DriveDirection) => (
    <If when={direction === "older" ? older() : newer()}>
      <Button flat testID={direction === "older" ? "post-drive-more" : "post-drive-newer"}
        busy={busy() === direction} disabled={!!busy()} onPress={() => void load(direction, true)}
        label={error() === direction ? "加载失败，重试" : direction === "older" ? "加载更多" : "查看较新图片"} />
    </If>
  );
  effect(() => {
    if (!files().length && !mediaHidden() && !busy() && !error() && older()) void load("older");
  });
  return (
    <Panel title="从网盘选择图片" width={600} close={p.close} disabled={!picked().length || picked().length > limit()}
      testID="post-drive-insert" confirm={() => { if (p.single) p.single(picked()[0]); else p.app.addDriveFiles(picked()); p.close(); }}>
      <If when={files().length > 0} else={
        <View style={{ padding: 16 }}>
          <If when={busy()}><Loading label="正在加载网盘…" /></If>
          <If when={error()}>{edge("older")}</If>
          <If when={!busy() && !error()}><Text style={type()}>网盘中暂无图片</Text></If>
        </View>
      }>
        <List testID="post-drive-list" each={files()} keyExtractor={file => file.id} numColumns={DRIVE_COLUMNS}
          estimatedItemSize={98} smoothWheel scrollbar={scrollbar()} maintainVisibleContentPosition={{}}
          onViewableItemsChange={e => visibleRows(e.viewableItems)} viewabilityConfig={{ itemVisibleThreshold: 0.25 }}
          style={{ height: height(), flexShrink: 1 }} contentStyle={{ padding: 16, gap: 8 }}
          onLoadMore={() => void load("older")} loadMoreThreshold={0.35} footer={() => edge("older")}
          onLoadMoreAtStart={() => void load("newer")} loadMoreAtStartThreshold={0.35} header={() => edge("newer")}>
          {file => (
            <View accessibilityLabel={file().name} role="checkbox" testID={"post-drive-" + file().id}
              accessibilityState={{ checked: checked(file().id) || attached(file().id) }}
              disabled={attached(file().id) || (!p.single && picked().length >= limit() && !checked(file().id))}
              style={[fade(), { width: 104, cursor: "pointer", borderWidth: 2, borderRadius: 8,
                borderColor: checked(file().id) ? colors().accent : "transparent", padding: 2 }]}
              disabledStyle={{ opacity: 0.5 }} hoverStyle={{ backgroundColor: colors().tinted }} focusVisibleStyle={focus()}
              onPress={() => toggle(file())}>
              <If when={!file().isSensitive} else={<View style={[center, { height: 72 }]}><Icon name="eye-off" /></View>}>
                <MediaActive.Provider value={() => active() && nearby().has(file().id)}>
                  <RemoteImage url={file().thumbnailUrl || file().url} alt={file().name}
                    style={{ width: 96, height: 72, borderRadius: 6 }} />
                </MediaActive.Provider>
              </If>
              <Text style={[type(12), { numberOfLines: 1 }]}>{file().name}</Text>
              <If when={checked(file().id) || attached(file().id)}>
                <View style={{ position: "absolute", top: 6, right: 6, borderRadius: 16, backgroundColor: colors().accent }}>
                  <Icon name="check" color={colors().onAccent} />
                </View>
              </If>
            </View>
          )}
        </List>
      </If>
      <Text style={[type(12, colors().navText), { padding: 14 }]}>{`已选择 ${picked().length} / ${limit()} 张`}</Text>
    </Panel>
  );
}

export function MentionPicker(p: Dialog & { app: AppModel; recipient?: boolean; pick(text: string, user: User): void }) {
  const candidates = new Map<string, User>();
  for (const user of [p.app.draft().reply?.user, p.app.account(), ...p.app.notes().map(note => note.user)]) {
    if (user && !user.host) candidates.set(user.id, user);
  }
  const initial = Array.from(candidates.values()).slice(0, 8);
  const query = signal("");
  const results = signal(initial);
  const busy = signal(false);
  const error = signal(false);
  let serial = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => { serial++; clearTimeout(timer); });
  const search = (text: string) => {
    const request = ++serial;
    clearTimeout(timer);
    query.set(text);
    const name = text.trim().replace(/^@/, "");
    busy.set(!!name);
    error.set(false);
    results.set(name ? [] : initial);
    if (!name) return;
    const filterLoaded = () => {
      const term = name.toLowerCase();
      results.set(Array.from(candidates.values()).filter(user =>
        user.username.toLowerCase().includes(term) || user.name?.toLowerCase().includes(term)).slice(0, 10));
      busy.set(false);
    };
    if (!network().online || p.app.account()?.policies?.canSearchUsers === false) return filterLoaded();
    timer = setTimeout(async () => {
      if (!network().online) return filterLoaded();
      try {
        const users = await p.app.searchLocalUsers(name);
        if (request === serial) results.set(users);
      } catch {
        if (request === serial) error.set(true);
      } finally {
        if (request === serial) busy.set(false);
      }
    }, 200);
  };
  return (
    <Panel title={p.recipient ? "收件人" : "提及"} width={380} close={p.close}>
      <View style={{ padding: 14, gap: 8, flexShrink: 1 }}>
        <Input autoFocus placeholder="搜索用户名" accessibilityLabel="搜索用户名" testID="post-mention-query" value={query()}
          onChange={e => search(e.value)} onCompositionChange={p.composition}
          style={{ ...type(), backgroundColor: colors().bg, paddingHorizontal: 12, borderRadius: 8, height: 40 }} />
        <If when={busy()}><Loading /></If>
        <If when={!busy() && !results().length}>
          <Text style={type(13, colors().navText)}>{error() ? "搜索失败，请重试。" : "未找到匹配的旅人。"}</Text>
        </If>
        <Scroll scrollbar={scrollbar()} style={{ maxHeight: 310, flexShrink: 1 }}>
          <Each of={results()} key={user => user.id}>
            {user => <View role="button" testID={"post-mention-" + user().id} accessibilityLabel={"@" + user().username}
              onPress={() => p.pick("@" + user().username + " ", user())} hoverStyle={{ backgroundColor: colors().tinted }}
              focusVisibleStyle={focus()} style={[row, fade(), { padding: 8, gap: 10, cursor: "pointer", borderRadius: 8 }]}>
              <Avatar user={user()} size={36} />
              <View style={{ flex: 1 }}>
                <Text style={[type(14, colors().fg, 700), { numberOfLines: 1 }]}>{user().name || user().username}</Text>
                <Text style={type(12, colors().navText)}>{"@" + user().username}</Text>
              </View>
            </View>}
          </Each>
        </Scroll>
      </View>
    </Panel>
  );
}

export function DecorationPicker(p: { close(): void; pick(name: string): void }) {
  return (
    <Panel title="添加 MFM 装饰" width={390} close={p.close}>
      <Scroll scrollbar={scrollbar()} style={{ maxHeight: windowSize().height - 164, flexShrink: 1 }}>
        <View style={[row, { flexWrap: "wrap", padding: 8 }]}>
          <Each of={decorations}>
            {name => <MenuAction icon="writing-sign" label={name()} style={{ width: "50%" }}
              testID={"post-mfm-" + name()} onPress={() => p.pick(name())} />}
          </Each>
        </View>
      </Scroll>
    </Panel>
  );
}
