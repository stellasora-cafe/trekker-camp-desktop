// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { AudioPlayer, Canvas, cleanup, signal, Text, Video, View, windowSize, type VideoRef } from "nsh";
import { Slider } from "nsh/base";
import type { AppModel } from "../app/model";
import type { DriveFile } from "../camp/types";
import { Button, Icon, Loading, MenuAction, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { asset, center, colors, fill, row, type } from "../ui/theme";

// MkMediaList / utility/lightbox.ts only put browser-safe media in the viewer.
// Other attachments keep the compact download row above the carousel.
const supported = new Set([
  "image/png", "image/gif", "image/jpeg", "image/webp", "image/avif", "image/apng", "image/bmp", "image/tiff", "image/x-icon",
  "video/ogg", "video/quicktime", "video/mp4", "video/x-m4v", "video/3gpp", "video/3gpp2", "video/mpeg", "video/webm",
  "audio/opus", "audio/ogg", "audio/mp4", "audio/x-m4a", "audio/mpeg", "audio/webm", "audio/aac", "audio/flac", "audio/wav",
  "audio/x-flac", "audio/vnd.wave",
]);
export const previewable = (file: DriveFile) => file.type === "image/svg+xml" || supported.has(file.type.split(";")[0].trim());
export const mediaTitle = (file: DriveFile) => file.type.startsWith("audio/") ? "音频" : file.type.startsWith("video/") ? "视频" : "图片";

// A static preview, like the decorative waveform in MkMediaAudio.vue.
// Opening the viewer is the first action that requests audio.
const peaks = [70, 21, 8, 37, 30, 30, 1, 21, 38, 14, 1, 1, 1, 8, 21, 8, 1, 14, 1, 1, 1, 8, 14, 38, 21, 1, 30, 38, 30, 8, 1, 1, 1,
  1, 38, 64, 50, 70, 21, 8, 31, 8, 1, 14, 38, 45, 38, 14, 1, 8, 21, 8, 31, 8, 1, 1, 21, 38, 14, 1, 8, 31, 21, 8,
  1, 1, 1, 8, 18, 31, 25, 44, 12, 28, 1, 4, 39, 49, 63, 74, 63, 32, 49, 1, 9, 49, 27, 21, 44, 14, 20, 21, 26, 14, 9, 4, 1, 1, 1];
export function SoundCover(p: { progress?: number }) {
  return (
    <Canvas accessibilityElementsHidden style={{ ...fill, pointerEvents: "none" }} draw={(ctx, size) => {
      const unit = size.width / peaks.length;
      const mid = size.height * 0.5;
      const scale = Math.min(size.width / 291, size.height / 74);
      for (let i = 0; i < peaks.length; i++) {
        const height = Math.max(1, scale * peaks[i]);
        ctx.fillStyle = i < (p.progress ?? 0) * peaks.length ? colors().accent : colors().fg + "26";
        ctx.fillRect(unit * i, mid - height / 2, unit * 0.7, height);
      }
    }} />
  );
}

const stamp = (seconds: number) => {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return (s >= 3600 ? Math.floor(s / 3600) + ":" : "") +
    String(Math.floor(s / 60) % 60).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
};

const rates = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const slider = {
  trackStyle: { height: 22, justifyContent: "center" as const },
  indicatorStyle: { height: 4, borderRadius: 2, backgroundColor: "#ffffff50" },
  rangeStyle: { borderRadius: 2, backgroundColor: "#ffffff" },
  thumbStyle: { width: 12, height: 12, borderRadius: 6, backgroundColor: "#ffffff" },
};

export function MediaPlayer(p: { file: DriveFile; app: Pick<AppModel, "openExternal">; close(): void }) {
  const url = asset(p.file.url);
  const isAudio = p.file.type.startsWith("audio/");
  const volume = signal(0.25);
  const speed = signal(1);
  const loop = signal(false);
  const paused = signal(false);
  const busy = signal(true);
  const failed = signal(!/^https?:\/\//i.test(url));
  const time = signal(0);
  const duration = signal(0);
  const drag = signal<number | null>(null);
  const position = () => drag() ?? time();
  let video: VideoRef | undefined;
  let audio: AudioPlayer | undefined;
  let disposed = false;
  let ended = false;
  function error() {
    if (disposed) return;
    failed.set(true);
    audio?.dispose();
    audio = undefined;
  }
  function progress(event: { currentTime?: number; duration: number }) {
    if (disposed) return;
    if (Number.isFinite(event.duration)) duration.set(Math.max(0, event.duration));
    if (event.currentTime != null && Number.isFinite(event.currentTime)) time.set(event.currentTime);
    busy.set(false);
  }
  function finish() {
    ended = true;
    paused.set(true);
    time.set(duration());
  }
  function seek(value: number) {
    if (!Number.isFinite(value) || value < 0) return;
    ended = false;
    time.set(value);
    if (audio) audio.seek(value);
    else video?.seek(value);
  }
  function toggle() {
    if (ended) seek(0);
    paused.update(value => !value);
    if (!audio) return;
    if (paused()) audio.pause();
    else void audio.play().catch(() => { if (!paused()) error(); });
  }
  function changeVolume(value: number) {
    volume.set(value);
    if (audio) audio.volume = value;
  }
  cleanup(() => { disposed = true; audio?.dispose(); audio = undefined; });
  if (isAudio && !failed()) {
    try {
      audio = new AudioPlayer(url, { volume: volume() });
      audio.on("load", progress);
      audio.on("progress", progress);
      audio.on("buffer", e => busy.set(e.buffering));
      audio.on("end", finish);
      audio.on("error", error);
      void audio.play().catch(() => { if (!paused()) error(); });
    } catch { error(); }
  }
  const playerWidth = () => Math.max(200, Math.min(860, windowSize().width - 112));
  return (
    <View style={[center, fill]} testID={"media-player-" + p.file.id}>
      <View style={fill} onPress={p.close} />
      <If when={!failed()} else={
        <Button round icon="external-link" label="在浏览器中打开" testID="media-external" onPress={() => p.app.openExternal(p.file.url)} />
      }>
        <If when={isAudio} else={
          <View testID="media-screen" style={{ position: "absolute", top: 40, left: 50, right: 50, bottom: 82 }} onPress={toggle}>
            <Video ref={ref => { video = ref; }} src={url} style={{ ...fill, objectFit: "contain", pointerEvents: "none" }}
              paused={paused()} controls={false} volume={volume()} repeat={loop()} rate={speed()}
              onLoad={progress} onProgress={progress} onError={error} onBuffer={event => busy.set(event.isBuffering)} onEnd={finish} />
          </View>
        }>
          <View style={[center, { width: playerWidth(), height: Math.min(260, windowSize().height * 0.38),
            backgroundColor: colors().panel, borderRadius: 14, overflow: "hidden", cursor: "pointer" }]} onPress={toggle}>
            <SoundCover progress={duration() ? position() / duration() : 0} />
          </View>
        </If>
        <If when={busy() && !paused()} else={
          <If when={paused()}>
            <Tool icon="player-play" label="播放" testID="media-resume" color="#ffffff" glyph={32} size={60}
              style={{ position: "absolute", backgroundColor: "#00000075" }} onPress={toggle} />
          </If>
        }><View style={{ position: "absolute", pointerEvents: "none" }}><Loading /></View></If>
        <View style={{ position: "absolute", bottom: 12, borderRadius: 10, width: playerWidth(),
          paddingHorizontal: 12, paddingBottom: 6, backgroundColor: "#000000a8" }}>
          <Slider {...slider} accessibilityLabel="播放进度" testID="media-seek" min={0} max={duration() || 1}
            disabled={!duration()} step={0.1} value={position()}
            onChange={e => { if (typeof e.value === "number") drag.set(e.value); }}
            onChangeEnd={e => { drag.set(null); if (typeof e.value === "number") seek(e.value); }} />
          <View style={[row, { gap: 6 }]}>
            <Tool icon={paused() ? "player-play" : "player-pause"} testID="media-play" size={32} color="#ffffff"
              label={paused() ? "播放" : "暂停"} onPress={toggle} />
            <Text style={[type(12, "#ffffff"), { numberOfLines: 1, flexShrink: 1 }]}>{stamp(position()) + " / " + stamp(duration())}</Text>
            <View style={{ flex: 1 }} />
            <Tool size={32} icon={volume() ? "volume" : "volume-off"} color="#ffffff" label={volume() ? "静音" : "取消静音"}
              testID="media-mute" onPress={() => changeVolume(volume() ? 0 : 0.25)} />
            <If when={playerWidth() > 360}>
              <View style={{ width: 92 }}>
                <Slider {...slider} accessibilityLabel="音量" min={0} max={1} step={0.01} value={volume()}
                  onChange={e => { if (typeof e.value === "number") changeVolume(e.value); }} />
              </View>
            </If>
            <Popup placement="top" width={160} trigger={open =>
              <Tool icon="settings" label="播放设置" testID="media-settings" size={32} color="#ffffff" onPress={open} />}>
              {close => (
                <View>
                  <MenuAction icon="repeat" label="循环播放" active={loop()} testID="media-loop" onPress={() => {
                    loop.update(value => !value);
                    if (audio) audio.loop = loop();
                    close();
                  }} />
                  <Text style={[type(12, colors().navText), { paddingHorizontal: 12, paddingVertical: 4 }]}>播放速度</Text>
                  <Each of={rates} key={String}>{rate =>
                    <MenuAction label={rate() + "×"} active={speed() === rate()} testID={"media-speed-" + rate()} onPress={() => {
                      speed.set(rate());
                      if (audio) audio.rate = rate();
                      close();
                    }} />
                  }</Each>
                </View>
              )}
            </Popup>
          </View>
        </View>
      </If>
    </View>
  );
}
