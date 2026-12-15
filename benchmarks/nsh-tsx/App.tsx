// SPDX-License-Identifier: AGPL-3.0-only
// The UI components below are the same files the Phoenix app uses.

import { readFile, writeFile } from "fs/promises";
import { Image, List, mount, registerFont, signal, Text, View, windowSize, type ListRef } from "nsh";
import { Input } from "nsh/base";
import { Application, Window } from "nsh/desktop";
import process from "process";
import { Avatar } from "./ui/Avatar";
import { RichText, Emoji } from "./ui/RichText";
import { Font, row, scrollbar, type } from "./ui/theme";

interface RecordRow {
  id: string;
  name: string;
  username: string;
  avatar: string;
  text: string;
  emoji: string;
  media: string;
  time: string;
  replies: number;
  renotes: number;
  reactions: number;
}
const env = process.env;
const input = env.PHOENIX_INPUT?.replaceAll("\\", "/") ?? "";
const run = env.PHOENIX_RUN?.replaceAll("\\", "/") ?? "";
const width = Number(env.PHOENIX_WIDTH || 1440);
const height = Number(env.PHOENIX_HEIGHT || 900);
const idleMs = Number(env.PHOENIX_IDLE_MS || 10_000);
const scrollMs = Number(env.PHOENIX_SCROLL_MS || 30_000);
const settleMs = Number(env.PHOENIX_SETTLE_MS || 12_000);
const speed = Number(env.PHOENIX_SPEED || 1200);
const span = Number(env.PHOENIX_SPAN || 60000);
const rich = env.PHOENIX_RICH === "1";
const uri = (name: string) => "file://" + (input.startsWith("/") ? "" : "/") + input + "/" + name;
const items = signal<RecordRow[]>([]);
const font = signal("");
const failure = signal("");
const cleared = signal(false);
const result = (file: string, value: unknown) => writeFile(run + "/" + file, JSON.stringify(value));
let loaded = 0;
let failed = 0;
let maxVisibleIndex = 0;
let lastVisibleIndex = 0;
let firstVisibleIndex = 0;
let list: ListRef;
let windowBounds = { width: 0, height: 0 };
let lastOffset = 0;
let maxOffset = 0;
let viewChanges = 0;
const metric = (title: string, count: number) => count ? title + " " + count : title;

function NoteCard(p: { note: RecordRow }) {
  const user = () => ({ id: p.note.username, name: p.note.name, username: p.note.username, avatarUrl: uri(p.note.avatar) });
  return (
    <View selectable testID={"card-" + p.note.id}
      style={{ paddingTop: 28, paddingBottom: 20, paddingHorizontal: 32, flexDirection: "row", gap: 14,
        backgroundColor: "#ffffff", borderBottomWidth: 1, borderColor: "#e9eef6" }}>
      <Avatar user={user()} size={58} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={[row, { height: 20, gap: 7 }]}>
          <Text style={type(14, "#4b5082", 700)}>{p.note.name}</Text>
          <Text style={type(14, "#606597")}>{"@" + p.note.username}</Text>
          <View style={{ flex: 1 }} />
          <Text style={type(13, "#606597")}>{p.note.time}</Text>
        </View>
        <Text style={{ ...type(14, "#4b5082"), lineHeight: 20 }}>
          <If when={rich} else={p.note.text}>
            <RichText text={p.note.text} size={14} origin="http://localhost:3000" open={() => {}} />
          </If>
          <If when={p.note.emoji}>
            <Emoji name=":camp:" origin="" url={uri(p.note.emoji)} size={22} />
          </If>
        </Text>
        <If when={p.note.media}>
          <Image accessibilityLabel="旅途相册" src={uri(p.note.media)} fadeDuration={0}
            onLoad={() => { loaded++; }} onError={() => { failed++; }}
            style={{ width: 320, height: 180, borderRadius: 6, marginTop: 6, objectFit: "cover" }} />
        </If>
        <View style={[row, { gap: 27, height: 28 }]}>
          <Text style={type(13, "#606597")}>{metric("回复", p.note.replies)}</Text>
          <Text style={type(13, "#606597")}>{metric("转发", p.note.renotes)}</Text>
          <Text style={type(13, "#606597")}>{metric("回应", p.note.reactions)}</Text>
          <Text style={type(13, "#606597")}>更多</Text>
        </View>
      </View>
    </View>
  );
}

function Workspace() {
  const text = signal("");
  return (
    <Font.Provider value={font}>
      <View style={{ flex: 1, alignItems: "center", padding: 24, backgroundColor: "#eef2f8" }}>
        <View style={{ flex: 1, width: "100%", maxWidth: 792, backgroundColor: "#ffffff", borderRadius: 12, overflow: "hidden" }}>
          <View style={[row, { height: 50, gap: 32, justifyContent: "center", borderBottomWidth: 1, borderColor: "#e9eef6" }]}>
            <Text style={type(14, "#09a6ad", 700)}>首页</Text>
            <Text style={type(14, "#606597")}>关注</Text>
          </View>
          <If when={failure()}><Text style={type(14, "#a33441")}>{failure()}</Text></If>
          <If when={!cleared()} else={<View style={{ flex: 1 }}><Text style={type()}>已卸载媒体</Text></View>}>
            <List testID="timeline" each={items()} ref={ref => { list = ref; }}
              estimatedItemSize={200} keyExtractor={item => item.id} style={{ flex: 1 }} scrollbar={scrollbar()}
              onScroll={event => { lastOffset = event.offset.y; maxOffset = Math.max(lastOffset, maxOffset); }}
              onViewableItemsChange={({ viewableItems }) => {
                if (viewableItems.length) {
                  viewChanges++;
                  firstVisibleIndex = viewableItems[0].index;
                  lastVisibleIndex = viewableItems.at(-1)!.index;
                  maxVisibleIndex = Math.max(maxVisibleIndex, lastVisibleIndex);
                }
              }}>
              {item => <NoteCard note={item()} />}
            </List>
          </If>
          <View style={{ paddingHorizontal: 24, justifyContent: "center", height: 72, borderTopWidth: 1, borderColor: "#e9eef6" }}>
            <Input testID="post-text" multiline submitBehavior="newline" value={text()}
              accessibilityLabel="帖子正文" placeholder="在想些什么呢？" onChange={event => text.set(event.value)}
              style={{ ...type(14, "#4b5082"), backgroundColor: "#eef2f8", height: 44, borderRadius: 8,
                paddingVertical: 11, paddingHorizontal: 14, placeholderColor: "#606597", caretColor: "#09a6ad" }} />
          </View>
        </View>
      </View>
    </Font.Provider>
  );
}

function showError(error: unknown) {
  const message = String(error);
  failure.set(message);
  if (run) void result("failed.json", { message }).finally(() => Application.quit());
}

function startScroll() {
  const timestamps: number[] = [];
  const offsets: number[] = [];
  const limit = scrollMs > 120_000 ? 8192 : Infinity;
  let total = 0;
  const start = performance.now();
  function advance() {
    const elapsed = performance.now() - start;
    const position = Math.min(elapsed, scrollMs) * speed / 1000 % (2 * span);
    const offset = Math.min(position, 2 * span - position);
    list.scrollToOffset({ offset, animated: false });
    const slot = total++ % limit;
    timestamps[slot] = elapsed;
    offsets[slot] = offset;
    if (elapsed < scrollMs) requestAnimationFrame(advance);
    else {
      requestAnimationFrame(() => {
        if (env.PHOENIX_CLEAR === "1") cleared.set(true);
        setTimeout(() => { void finish().catch(showError); }, settleMs);
      });
    }
  }
  async function finish() {
    const done_ms = Date.now();
    const lines = timestamps.map((_, i) => {
      const slot = (total - timestamps.length + i) % limit;
      return timestamps[slot].toFixed(3) + "," + offsets[slot].toFixed(3);
    });
    await writeFile(run + "/frames.csv", "elapsed_ms,offset_px\n" + lines.join("\n") + "\n");
    await result("done.json", { done_ms, frames: total, max_visible_index: maxVisibleIndex,
      last_visible: [firstVisibleIndex, lastVisibleIndex], visible_changes: viewChanges, last_scroll_px: lastOffset,
      max_scroll_px: maxOffset, image_loads: loaded, image_errors: failed, ...windowBounds, cleared: cleared() });
    Application.quit();
  }
  requestAnimationFrame(advance);
}

async function populate() {
  const [regular, bold, raw] = await Promise.all([
    readFile(input + "/MiSans-Regular.ttf").then(registerFont),
    readFile(input + "/MiSans-Bold.ttf").then(registerFont),
    readFile(input + "/notes.json", "utf8"),
  ]);
  const rows = JSON.parse(raw) as RecordRow[];
  if (!regular.family || !bold.family || rows.length !== 1000) throw new Error("Invalid fixture");
  font.set(regular.family);
  items.set(rows);
  if (run) {
    const ready = () => {
      if (!maxVisibleIndex) { requestAnimationFrame(ready); return; }
      const stamp = Date.now();
      windowBounds = windowSize();
      void result("ready.json", { ready_ms: stamp, ...windowBounds, rows: rows.length, font: regular.family })
        .then(() => setTimeout(startScroll, Math.max(0, idleMs - (Date.now() - stamp)))).catch(showError);
    };
    requestAnimationFrame(ready);
  }
}

function App() {
  void populate().catch(showError);
  return (
    <Window id="main" title="Phoenix · NSH TSX"
      activate={!run} defaultSize={{ width, height }} defaultPosition="center">
      <Workspace />
    </Window>
  );
}
mount(App);
