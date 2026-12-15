// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { batch, cleanup, Clipboard, context, createAnimatedValue, createMotion, effect, keymap, signal, Text, untracked, View,
  windowSize, type JSX, type Point, type Size, type ViewRef } from "nsh";
import { mediaPreferences, reduceMotion } from "../ui/preferences";
import { Dialog } from "nsh/base";
import type { AppModel } from "../app/model";
import type { DriveFile } from "../camp/types";
import { Button, Icon, MenuAction, RemoteImage, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { mediaHidden } from "../ui/media";
import { center, colors, fill, row, type } from "../ui/theme";
import { MediaPlayer, mediaTitle } from "./MediaPlayer";

type Album = { source: DriveFile; images: DriveFile[]; hidden: Set<DriveFile>; anchor: Awaited<ReturnType<ViewRef["measure"]>> };
type Links = Pick<AppModel, "openExternal">;
export const PhotoPreview = context<{ active(): boolean; covers(file: DriveFile): boolean; open(state: Album): void; close(file: DriveFile): void }>({
  active: () => false, covers: () => false, open() {}, close() {},
});

// All offsets use logical pixels around the image centre. A dimension that
// fits remains centred even when the pointer is near the edge of a panorama.
export function zoomAt(size: Size, ratio: number, from: Point & { scale: number }, target: number, point: Point) {
  const scale = Math.max(1, Math.min(8, target));
  const axis = (span: number, extent: number, old: number, pointer: number) => {
    const offset = pointer - span / 2;
    const bound = Math.max(0, (extent * scale - span) / 2);
    return bound > 0 ? Math.min(bound, Math.max(-bound, offset - (offset - old) * scale / from.scale)) : 0;
  };
  return {
    x: axis(size.width, Math.min(size.width, size.height * ratio), from.x, point.x),
    y: axis(size.height, Math.min(size.height, size.width / ratio), from.y, point.y),
    scale,
  };
}

// MkLightbox.item reserves the top bar and a 30px gutter on desktop.
const viewport = () => ({
  width: Math.max(1, windowSize().width - 60), height: Math.max(1, windowSize().height - 70),
});
function aspect(file: DriveFile) {
  const { width, height } = file.properties ?? {};
  return width && height && width > 0 && height > 0 ? width / height : viewport().width / viewport().height;
}

function Photo(p: { file: DriveFile; active: boolean; move(direction: -1 | 1): void; close(): void }) {
  const scale = createAnimatedValue(1);
  const x = createAnimatedValue(0);
  const y = createAnimatedValue(0);
  const zoomed = signal(false);
  let state = { scale: 1, x: 0, y: 0 };
  const origin = () => ({ x: viewport().width / 2, y: viewport().height / 2 });
  const local = (point: Point) => ({ x: point.x - 30, y: point.y - 40 });
  function click(point: Point) {
    const { width, height } = viewport();
    const ratio = aspect(p.file);
    if (!zoomed() && (Math.abs(point.x - width / 2) > Math.min(width, height * ratio) / 2 ||
      Math.abs(point.y - height / 2) > Math.min(height, width / ratio) / 2)) {
      p.close();
      return;
    }
    zoom(zoomed() ? 1 : 2, point, true);
  }
  function zoom(value: number, point: Point, animate: boolean) {
    state = zoomAt(viewport(), aspect(p.file), state, value, point);
    zoomed.set(state.scale > 1);
    if (animate && !reduceMotion()) {
      const options = { duration: 200, easing: "ease" as const };
      void scale.timing(state.scale, options);
      void x.timing(state.x, options);
      void y.timing(state.y, options);
    } else {
      scale.set(state.scale);
      x.set(state.x);
      y.set(state.y);
    }
  }
  effect(() => {
    windowSize();
    zoom(p.active ? state.scale : 1, origin(), false);
  });
  return (
    <View style={[fill, { overflow: "hidden", cursor: zoomed() ? "zoom-out" : "zoom-in" }]}
      role="button" testID={"photo-" + p.file.id} accessibilityLabel={zoomed() ? "还原图片" : "放大图片"}
      accessibilityHint={p.file.comment || p.file.name}
      onPress={e => click(e.clickCount ? local(e.position) : origin())}
      onPinch={e => zoom(state.scale * (1 + e.delta), local(e.position), false)}
      onWheel={e => {
        if (e.delta.y) zoom(state.scale * (e.delta.y > 0 ? 1 / 1.1 : 1.1), local(e.position), false);
      }}
      pan={{ x, y }} onPanEnd={e => {
        if (!e.cancelled && !zoomed()) {
          const dx = e.translation.x;
          const dy = e.translation.y;
          if (Math.abs(dx) > Math.abs(dy)) {
            if (Math.abs(dx) > 150 || Math.sign(dx) * e.velocity.x > 500) p.move(dx > 0 ? -1 : 1);
          } else if (Math.abs(dy) > windowSize().height * 0.4 / 3 || Math.sign(dy) * e.velocity.y > 500) {
            p.close();
          }
        } else if (!e.cancelled) {
          state.x += e.translation.x;
          state.y += e.translation.y;
        }
        zoom(state.scale, origin(), true);
      }}>
      <View style={{ position: "absolute", left: 30, top: 40, right: 30, bottom: 30, pointerEvents: "none",
        transform: [{ translateX: x }, { translateY: y }, { scale }] }}>
        <RemoteImage url={p.file.url} alt={p.file.comment || p.file.name} mode="contain"
          style={{ flex: 1, backgroundColor: "transparent" }} />
      </View>
    </View>
  );
}

export function ImageActions(p: { app: Links; file: DriveFile; dismiss(): void }) {
  const use = (fn: (file: DriveFile) => void) => () => {
    const file = p.file;
    p.dismiss();
    fn(file);
  };
  return (
    <View>
      <MenuAction icon="external-link" label="在浏览器中打开" onPress={use(file => p.app.openExternal(file.url))} />
      <MenuAction icon="copy" label={"复制" + mediaTitle(p.file) + "链接"} onPress={use(file => void Clipboard.writeText(file.url))} />
      <If when={p.file.comment}>
        <MenuAction icon="clipboard-copy" label={"复制" + mediaTitle(p.file) + "描述"} onPress={use(file => void Clipboard.writeText(file.comment!))} />
      </If>
    </View>
  );
}

function transition(album: Album, close: boolean) {
  const frame = (from: number, to: number) => close ? [to, from] : [from, to];
  const { anchor, source } = album;
  if (!anchor || !anchor.bounds.size.width || !anchor.bounds.size.height) return { opacity: frame(0, 1) };
  const { width, height } = anchor.bounds.size;
  const ratio = aspect(source);
  const scale = Math.min(width / ratio, height) / Math.min(viewport().width / ratio, viewport().height);
  return {
    translateX: frame(anchor.pagePosition.x + width / 2 - windowSize().width / 2, 0),
    translateY: frame(anchor.pagePosition.y + height / 2 - windowSize().height / 2 - 5 * scale, 0),
    scale: frame(scale, 1),
  };
}

function Viewer(p: { album: Album; app: Links; cover(file: DriveFile | null): void; close(): void }) {
  const { revealMedia } = mediaPreferences();
  const { images, source } = p.album;
  const index = signal(images.indexOf(source));
  const current = () => images[index()];
  const masked = signal(p.album.hidden);
  const hidden = () => masked().has(current());
  const title = () => hidden() ? (current().isSensitive ? "敏感内容" : mediaTitle(current())) : current().name;
  const closingPlayer = signal(false);
  const slides = signal([index()]);
  const shift = createAnimatedValue(0);
  const fade = createMotion({ enter: reduceMotion() ? undefined : { duration: 200, keyframes: { opacity: [0, 1] } } });
  const enter = reduceMotion() ? undefined : { duration: 200, keyframes: transition(p.album, false) };
  const photo = createMotion({ enter });
  effect(() => p.cover(current()));
  let turn = 0;
  let closing = false;
  let disposed = false;
  async function close() {
    if (closing) return;
    closing = true;
    closingPlayer.set(true);
    if (!reduceMotion()) {
      const keyframes = current() === source ? transition(p.album, true) : { opacity: [1, 0] };
      await Promise.all([
        fade.play({ duration: 200, keyframes: { opacity: [1, 0] } }),
        photo.play({ duration: 200, keyframes }),
      ]);
    }
    if (!disposed) p.close();
  }
  function move(direction: -1 | 1) {
    if (closing) return;
    const old = index();
    const next = old + direction;
    if (!images[next]) return;
    const id = ++turn;
    const animate = !reduceMotion();
    batch(() => {
      shift.set(animate ? direction * windowSize().width : 0);
      index.set(next);
      slides.set(animate ? [old, next] : [next]);
    });
    if (animate) void shift.timing(0, { duration: 300, easing: [0.45, 0, 0.55, 1] }).then(() => {
      if (id === turn) slides.set([next]);
    });
  }
  cleanup(() => { disposed = true; p.cover(null); turn++; void shift.stop(); });
  cleanup(keymap.bind("left", () => move(-1)));
  cleanup(keymap.bind("right", () => move(1)));
  const arrow = () => ({ position: "absolute" as const, top: windowSize().height / 2 - 22.5, backgroundColor: "rgba(0,0,0,0.3)" });
  return (
    <Dialog testID="photo-dialog" accessibilityLabel={mediaTitle(current()) + "预览"} animation="none" closeOnEscape={false}
      onCancel={close} style={{ flex: 1, overflow: "hidden" }}>
      <View style={[fill, fade.style, { backgroundColor: colors().modal }]} onPress={close} />
      <View style={[fill, photo.style]}>
        <Each of={slides()} key={n => String(n)}>
          {n => (
            <View accessibilityElementsHidden={n() !== index()} style={[fill, center, {
              translate: [shift.add((n() - index()) * windowSize().width), 0],
              pointerEvents: n() === index() ? "auto" : "none",
            }]}>
              <If when={masked().has(images[n()])} else={
                <If when={images[n()].type.startsWith("image/")} else={
                  <If when={n() === index() && !closingPlayer() && !mediaHidden()}>
                    <MediaPlayer app={p.app} file={images[n()]} close={close} />
                  </If>
                }>
                  <Photo file={images[n()]} active={n() === index()} move={move} close={close} />
                </If>
              }>
                <Icon name="eye-off" size={32} color="#ffffff" />
                <Button primary round testID="photo-reveal" label={images[n()].isSensitive ? "显示敏感内容" : "显示" + mediaTitle(images[n()])}
                  style={{ marginTop: 14 }} onPress={() => {
                    const file = images[n()];
                    revealMedia(file.isSensitive, () => {
                      if (file !== current()) return;
                      const next = new Set(masked());
                      next.delete(file);
                      masked.set(next);
                    });
                  }} />
              </If>
            </View>
          )}
        </Each>
      </View>
      <View style={[row, fade.style, { position: "absolute", top: 0, alignSelf: "center", maxWidth: windowSize().width - 20,
        borderBottomLeftRadius: 10, borderBottomRightRadius: 10, backgroundColor: colors().panel + "80" }]}>
        <If when={!hidden()}>
          <Popup trigger={toggle => <Tool icon="dots" label={mediaTitle(current()) + "菜单"} testID="photo-menu" size={32} glyph={15} onPress={toggle} />}>
            {dismiss => <View>
              <MenuAction icon="eye-off" label="隐藏" testID="photo-hide" onPress={() => {
                dismiss();
                masked.update(previous => new Set(previous).add(current()));
              }} />
              <ImageActions app={p.app} file={current()} dismiss={dismiss} />
            </View>}
          </Popup>
        </If>
        <Text accessibilityLiveRegion="polite" accessibilityLabel={(index() + 1) + " / " + images.length + " " + title()}
          style={[type(11.9), { flexShrink: 1, numberOfLines: 1, paddingLeft: hidden() ? 12 : 0 }]}>{title()}</Text>
        <Tool icon="x" testID="photo-close" size={32} glyph={14} label={"关闭" + mediaTitle(current())} onPress={close} />
      </View>
      <If when={index() > 0}>
        <Tool icon="arrow-left" label={mediaTitle(images[index() - 1]) === "图片" ? "上一张图片" : "上一项"} testID="photo-previous" color="#ffffff" size={45} glyph={18}
          style={{ ...arrow(), left: 12 }} onPress={() => move(-1)} />
      </If>
      <If when={index() + 1 < images.length}>
        <Tool icon="arrow-right" label={mediaTitle(images[index() + 1]) === "图片" ? "下一张图片" : "下一项"} testID="photo-next" color="#ffffff" size={45} glyph={18}
          style={{ ...arrow(), right: 12 }} onPress={() => move(1)} />
      </If>
    </Dialog>
  );
}

export function MediaViewer(p: { app: Links; children?: JSX.Element }) {
  const selected = signal<Album | null>(null);
  const covered = signal<DriveFile | null>(null);
  const preview = {
    active: () => !!selected(),
    covers: (file: DriveFile) => covered() === file,
    open: selected.set,
    close(file: DriveFile) {
      if (untracked(selected)?.source === file) selected.set(null);
    },
  };
  effect(() => {
    if (mediaHidden()) selected.set(null);
  });
  return (
    <PhotoPreview.Provider value={preview}>
      {p.children}
      <If when={selected()}>{album => <Viewer app={p.app} album={album()} cover={covered.set} close={() => selected.set(null)} />}</If>
    </PhotoPreview.Provider>
  );
}
