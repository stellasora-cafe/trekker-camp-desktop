// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Canvas, cleanup, colorScheme, computed, effect, Scroll, signal, Text, untracked, View, windowSize,
  type ScrollRef, type ViewRef } from "nsh";
import { mediaPreferences, Preferences, reduceMotion } from "../ui/preferences";
import type { AppModel } from "../app/model";
import type { DriveFile } from "../camp/types";
import { ControlPrefix, Icon, MenuAction, RemoteImage, Tool } from "../ui/control";
import { MediaActive, mediaHidden } from "../ui/media";
import { Popup } from "../ui/Popup";
import { center, colors, contentWidth, fill, focus, row, type } from "../ui/theme";
import { ImageActions, PhotoPreview } from "./MediaViewer";
import { mediaTitle, previewable, SoundCover } from "./MediaPlayer";

type Links = Pick<AppModel, "openExternal">;
const isImage = (file: DriveFile) => file.type.startsWith("image/");

function ratio(file: DriveFile, fallback: number) {
  if (file.type.startsWith("audio/")) return 4 / 3;
  const { width, height } = file.properties ?? {};
  return width && width > 0 && height && height > 0 ? width / height : fallback;
}

// Match MkMediaList: one row, a shared height and per-file snap points.
export function carouselLayout(files: DriveFile[], width: number) {
  const height = Math.min(280, Math.max(160, width * 0.6));
  let x = 0;
  const items = files.map(file => {
    const w = Math.min(width * 0.85, height * Math.max(0.5, Math.min(2, ratio(file, 1))));
    const item = { file, x, width: w };
    x += w + 8;
    return item;
  });
  const end = Math.max(0, x - 8 - width);
  const stops = items.filter(item => item.x < end - 1).map(item => item.x);
  stops.push(end);
  return { height, items, stops, end };
}

function gallery(files: () => DriveFile[]) {
  const { hiddenByDefault } = mediaPreferences();
  const active = MediaActive();
  const preview = PhotoPreview();
  let disposed = false;
  cleanup(() => { disposed = true; });
  // Overrides belong to the actual file in this card. A recycled slot or a
  // replacement attachment sharing its ID starts with the server's warning.
  const overrides = signal(new Map<DriveFile, boolean>());
  const hidden = (file: DriveFile) => overrides().get(file) ?? hiddenByDefault(file.isSensitive);
  effect(() => {
    const current = files();
    const visible = !mediaHidden() && active();
    const old = untracked(overrides);
    if (old.size) overrides.set(new Map([...old].filter(([f]) => visible && current.includes(f))));
  });
  function hide(file: DriveFile, value: boolean) {
    overrides.update(prev => new Map(prev).set(file, value));
  }
  return {
    files, hidden, hide,
    async open(source: DriveFile, tile: ViewRef) {
      const anchor = !reduceMotion() ? await tile.measure() : null;
      if (disposed) return;
      const images = files().filter(previewable);
      if (!images.includes(source) || hidden(source) || mediaHidden() || !active() || preview.active()) return;
      preview.open({ source, images, hidden: new Set(images.filter(hidden)), anchor });
    },
    close: preview.close,
  };
}
type Album = ReturnType<typeof gallery>;

function PhotoTools(p: { app: Links; file: DriveFile; album: Album; open(): void }) {
  const prefix = ControlPrefix();
  const animation = () => ["image/gif", "image/apng"].includes(p.file.type);
  const tag = () => ({ ...type(11.8, colors().accent, 700), backgroundColor: "#000000", paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6 });
  const corner = { backgroundColor: "rgba(0,0,0,0.3)", borderRadius: 0, borderTopLeftRadius: 8, borderBottomRightRadius: 8 };
  return (
    <View style={[fill, { pointerEvents: "box-none" }]}>
      <If when={isImage(p.file) && (animation() || p.file.comment || p.file.isSensitive)}>
        <View style={[row, { position: "absolute", top: 10, left: 10, gap: 6, opacity: 0.5, pointerEvents: "none" }]}>
          <If when={animation()}><Text style={tag()}>GIF</Text></If>
          <If when={p.file.comment}><Text style={tag()}>ALT</Text></If>
          <If when={p.file.isSensitive}><Text style={tag()}>敏感内容</Text></If>
        </View>
      </If>
      <Tool icon="eye-off" label={p.file.isSensitive ? "隐藏敏感内容" : "隐藏" + mediaTitle(p.file)} testID={prefix() + "hide-" + p.file.id}
        size={28} glyph={14} color="#ffffff" style={{ position: "absolute", top: 0, right: 0,
          backgroundColor: corner.backgroundColor, borderRadius: 0, borderTopRightRadius: 8, borderBottomLeftRadius: 8 }}
        onPress={() => p.album.hide(p.file, true)} />
      <View style={{ position: "absolute", bottom: 0, right: 0 }}>
        <Popup placement="top" trigger={toggle =>
          <Tool icon="dots" size={28} glyph={15} label={mediaTitle(p.file) + "菜单"} color="#ffffff" style={corner}
            testID={prefix() + "photo-menu-" + p.file.id} onPress={toggle} />}>
          {close => (
            <View>
              <MenuAction icon={isImage(p.file) ? "zoom-in" : "player-play"}
                label={isImage(p.file) ? "查看图片" : "播放" + mediaTitle(p.file)} onPress={() => { close(); p.open(); }} />
              <ImageActions app={p.app} file={p.file} dismiss={close} />
            </View>
          )}
        </Popup>
      </View>
    </View>
  );
}

// MkMediaImage's 16-point repeating backdrop shows through transparent
// images and the unused portion of a letterboxed tile.
function Transparency() {
  return (
    <Canvas accessibilityElementsHidden style={{ ...fill, pointerEvents: "none" }} draw={(ctx, size) => {
      ctx.strokeStyle = colorScheme() === "dark" ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)";
      ctx.lineWidth = 3.77;
      ctx.beginPath();
      for (let x = -Math.ceil(size.height / 16) * 16; x < size.width; x += 16) {
        ctx.moveTo(x - 2.67, 0);
        ctx.lineTo(x - 2.67 + size.height, size.height);
      }
      ctx.stroke();
    }} />
  );
}

export function FileTile(p: { app: Links; file: DriveFile; album?: Album; height: number; width?: number; near?: boolean }) {
  const { prefs, revealMedia } = mediaPreferences();
  let tile: ViewRef;
  const preview = PhotoPreview();
  const prefix = ControlPrefix();
  const album = p.album ?? gallery(() => [p.file]);
  const hidden = () => album.hidden(p.file);
  const image = () => isImage(p.file);
  const active = MediaActive();
  effect(() => {
    const file = p.file;
    if (mediaHidden() || !active() || hidden()) album.close(file);
    return () => album.close(file);
  });
  function activate() {
    const file = p.file;
    if (hidden()) revealMedia(file.isSensitive, () => { if (p.file === file) album.hide(file, false); });
    else if (previewable(file) && !prefs?.().imageNewTab) void album.open(file, tile);
    else p.app.openExternal(p.file.url);
  }
  return (
    <View ref={ref => { tile = ref; }} testID={prefix() + "media-" + p.file.id} role="button"
      accessibilityLabel={hidden() ? (p.file.isSensitive ? "显示敏感内容" : "显示" + mediaTitle(p.file)) : p.file.comment || p.file.name}
      onPress={activate} style={[center, { cursor: hidden() || !image() ? "pointer" : "zoom-in",
        width: p.width ?? "100%", flexShrink: 0, height: p.height, overflow: "hidden", opacity: preview.covers(p.file) ? 0 : 1,
        borderRadius: 8, backgroundColor: hidden() ? "#656565" : colors().bg, gap: 4 }]} focusVisibleStyle={focus()}>
      <If when={hidden()} else={
        <View style={[center, fill]}>
        <If when={image() || (p.file.type.startsWith("video/") && p.file.thumbnailUrl)}>
          <If when={image() && p.near !== false}><Transparency /></If>
          <MediaActive.Provider value={() => active() && p.near !== false}>
            <RemoteImage url={image() && prefs?.().loadRawImages ? p.file.url : p.file.thumbnailUrl || p.file.url} alt={p.file.comment || p.file.name} mode="contain"
              style={{ ...fill, backgroundColor: "transparent" }} />
          </MediaActive.Provider>
        </If>
        <If when={p.file.type.startsWith("audio/")}>
          <If when={active() && p.near !== false}><SoundCover /></If>
          <View style={[row, { position: "absolute", top: 10, left: 12, gap: 5 }]}>
            <Icon name="music" size={14} /><Text style={type(13)}>音频</Text>
          </View>
        </If>
        <If when={!image()}>
          <View style={[center, { width: 50, height: 50, borderRadius: 25, backgroundColor: colors().accent }]}>
            <Icon name="player-play" size={25} color="#ffffff" />
          </View>
        </If>
        <PhotoTools app={p.app} file={p.file} album={album} open={activate} />
        </View>
      }>
        <Icon name="eye-off" size={22} color="#ffffff" />
        <Text style={type(14, "#ffffff", 700)}>{p.file.isSensitive ? "敏感内容" : mediaTitle(p.file)}</Text>
        <Text style={type(12, "#ffffff")}>点击以显示</Text>
      </If>
      <If when={p.file.isSensitive && prefs?.().highlightSensitiveMedia}>
        <View style={[fill, { pointerEvents: "none", borderRadius: 8, borderWidth: 4, borderColor: colors().warning }]} />
      </If>
    </View>
  );
}

function Carousel(p: { app: Links; files: DriveFile[]; width: number }) {
  const prefix = ControlPrefix();
  const album = gallery(() => p.files);
  const width = () => p.width;
  const left = signal(0);
  const track = computed(() => carouselLayout(p.files, width()));
  let scroller: ScrollRef | undefined;
  function step(direction: -1 | 1) {
    const x = left();
    const goal = x + width() * direction * 0.8;
    const options = track().stops.filter(stop => (stop - x) * direction > 1);
    if (!options.length) return;
    const target = options.reduce((a, b) => Math.abs(b - goal) < Math.abs(a - goal) ? b : a);
    scroller?.scrollTo({ x: target, animated: !reduceMotion() });
  }
  const near = (index: number) => {
    const { items } = track();
    const first = items[index - 1] ?? items[index];
    const last = items[index + 1] ?? items[index];
    return !!first && !!last && first.x <= left() + width() && last.x + last.width >= left();
  };
  const edge = () => ({ position: "absolute" as const, top: track().height / 2 - 17, backgroundColor: "rgba(0,0,0,0.6)" });
  return (
    <View style={{ height: track().height, overflow: "hidden" }}>
      {/* The track scrolls inside the card. Its intrinsic width must not stretch compact cards. */}
      <Scroll horizontal scrollbar={false} ref={ref => { scroller = ref; }} style={fill}
        testID={prefix() + "gallery-" + p.files[0].id} snapToOffsets={track().stops}
        contentStyle={{ flexDirection: "row", gap: 8 }} onScroll={event => left.set(event.offset.x)}>
        <Each of={track().items} key={item => item.file.id}>
          {(item, index) => <FileTile app={p.app} file={item().file} width={item().width} height={track().height}
            album={album} near={near(index())} />}
        </Each>
      </Scroll>
      <If when={left() > 1}>
        <Tool icon="chevron-left" label="上一张" testID={prefix() + "gallery-prev-" + p.files[0].id}
          size={34} color="#ffffff" style={{ ...edge(), left: 8 }} onPress={() => step(-1)} />
      </If>
      <If when={left() < track().end - 1}>
        <Tool icon="chevron-right" label="下一张" testID={prefix() + "gallery-next-" + p.files[0].id}
          size={34} color="#ffffff" style={{ ...edge(), right: 8 }} onPress={() => step(1)} />
      </If>
    </View>
  );
}

function Attachment(p: { app: Links; file: DriveFile }) {
  const { hiddenByDefault, revealMedia } = mediaPreferences();
  const prefix = ControlPrefix();
  const active = MediaActive();
  const revealed = signal<DriveFile | null>(null);
  const hidden = () => hiddenByDefault(p.file.isSensitive) && p.file !== revealed();
  effect(() => { if (mediaHidden() || !active()) revealed.set(null); });
  return (
    <View role="button" testID={prefix() + "media-" + p.file.id} accessibilityLabel={hidden() ? "显示敏感内容" : p.file.name}
      onPress={() => {
        const file = p.file;
        if (hidden()) revealMedia(file.isSensitive, () => { if (p.file === file) revealed.set(file); });
        else p.app.openExternal(file.url);
      }}
      style={[row, { cursor: "pointer", paddingVertical: 8, paddingHorizontal: 12, gap: 9, marginBottom: 4, borderRadius: 4,
        backgroundColor: hidden() ? "#111111" : colors().bg }]} focusVisibleStyle={focus()}>
      <Icon name={hidden() ? "alert-triangle" : "download"} size={19} color={hidden() ? "#ffffff" : colors().fg} />
      <Text style={[type(12, hidden() ? "#ffffff" : colors().fg, 700), { flexShrink: 1, numberOfLines: 1 }]}>
        {hidden() ? "敏感内容" : p.file.name}
      </Text>
      <If when={hidden()}><Text style={type(12, "#ffffff")}>点击以显示</Text></If>
    </View>
  );
}

export function Media(p: { app: Links; files: DriveFile[]; compact?: boolean }) {
  const inline = computed(() => p.files.filter(previewable));
  const others = computed(() => p.files.filter(file => !previewable(file)));
  const width = signal(p.compact ? 250 : Math.min(664, Math.max(160, contentWidth() - 184)));
  const singleHeight = () => {
    const mode = Preferences()?.().mediaListWithOneImageAppearance ?? "expand";
    if (mode === "expand") return Math.max(64, Math.min(360, windowSize().height / 2, width() / ratio(inline()[0], 16 / 9)));
    const min = mode === "16_9" ? 16 / 9 : mode === "1_1" ? 1 : 2 / 3;
    return width() / Math.max(min, ratio(inline()[0], min));
  };
  return (
    <View style={{ marginTop: p.compact ? 10 : 8 }} onLayout={event => {
      if (event.bounds.size.width > 0) width.set(event.bounds.size.width);
    }}>
      <Each of={others()} key={file => file.id}>{file => <Attachment app={p.app} file={file()} />}</Each>
      <If when={inline().length > 0}>
        <If when={inline().length === 1} else={<Carousel app={p.app} files={inline()} width={width()} />}>
          <FileTile app={p.app} file={inline()[0]} height={singleHeight()} />
        </If>
      </If>
    </View>
  );
}
