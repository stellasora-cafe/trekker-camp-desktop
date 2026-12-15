// SPDX-License-Identifier: Apache-2.0

import { Clipboard, mount, signal, Text, View, type ViewRef } from "nsh";
import { Window } from "nsh/desktop";
import { MediaActive, mediaHidden, MotionCovered, setMediaBackground } from "./media";
import wideEmoji from "./branding/wordmark-light-v1.png";
import { mfmStats } from "./mfm";
import { RichText } from "./RichText";
import { Clock } from "./time";
import { Assets, colors, Font, row, type } from "./theme";

const source = [
  "旅人营地 · $[ruby **東京** とうきょう] 与 $[ruby 星塔 せいとう]  🌙",
  "层叠 $[spin.speed=4s,alternate $[bounce.speed=1s $[fg.color=09a6ad **营地**]]] $[sparkle 旅人] $[rainbow 彩虹]",
  "$[tada 塔] $[jelly 旅] $[jump 春] $[shake 海] $[twitch 星] $[spin.x 萤] $[spin.y,left 秋]",
  "$[x2 风] <i>草</i> $[font.monospace 0123] **$[font.monospace BOLD]** $[flip.h 旅] $[rotate.deg=45 星] $[scale.x=1.4 旅] $[position.x=1.5 月]",
  "$[blur 模糊] $[bg.color=f9d 暮色] $[border.color=08a,width=2,radius=6 边框] $[unixtime 1700000000]",
  "@traveler #旅人 [营地链接](https://camp.stellasora.cafe/) $[clickable.ev=travel 点击]",
  "> 引用 **加粗** 和 <plain>:camp:</plain>",
  "<center>居中</center>",
  "$[table 地点|携带\n**星塔**|雨伞\n营地|$[fg.color=0ac 钓竿]]",
  "```rust\nlet camp = true;\n```",
  "星塔 Search",
  "$[img 1]",
].join("\n");
const timestamp = "$[unixtime 1700000000]";
const nestedTime = [
  "$[border.width=2,color=08a 集合 " + timestamp + "]",
  "$[spin.speed=2s $[fg.color=09a " + timestamp + "]]",
  "$[blur " + timestamp + "]",
  "$[ruby " + timestamp + " しゅうごう]",
].join(" · ");
const state = signal("");
const family = signal("");
const shown = signal(true);
const sample = signal(source);
const active = signal(true);
const covered = signal(false);
const clock = signal(1700000000000);
const bigger = signal(false);
const selected = signal("");
let copySelection = false;
let view: ViewRef;
const origin = "http://localhost:3000";

function action(label: string, press: () => void) {
  return <View role="button" style={{ padding: 6, backgroundColor: colors().button, borderRadius: 6 }} onPress={press}>
    <Text style={type()}>{label}</Text>
  </View>;
}

function probe() {
  return (
    <View style={{ backgroundColor: colors().panel, flex: 1, padding: 18, gap: 12 }}>
      <View style={[row, { gap: 12 }]}>
        {action("字体", () => family.set("MiSans"))}
        {action("更换", () => sample.set("从$[ruby 旅人 たびびと]到:camp:"))}
        {action("对齐", () => sample.set("$[ruby 星塔 ほし] $[ruby **旅人** たび] $[ruby 山川 AB]"))}
        {action("时间", () => sample.set(nestedTime))}
        {action("表格", () => sample.set("$[table 日期|地点\n今天|$[ruby 東京 とうきょう]]"))}
        {action("边框", () => sample.set(
          "$[border.width=2 $[font 营地] $[ruby 旅人 たびびと] $[img 0] $[ruby :camp: 营] $[future 🌙]]"
        ))}
        {action("注音表", () => sample.set(
          "$[table $[ruby **日付** ひづけ]|地点\n$[ruby @traveler たびびと]|[查看地图详情](https://example.com/) $[ruby 東京 とうきょう]]"
        ))}
        {action("缩放", () => bigger.update(v => !v))}
        {action("切页", () => active.update(v => !v))}
        {action("遮挡", () => covered.update(v => !v))}
        {action("过一分钟", () => clock.update(v => v + 60000))}
        {action("收起窗口", () => setMediaBackground(!mediaHidden()))}
        {action("卸载", () => shown.set(false))}
        {action("统计", () => {
          const stats = mfmStats();
          state.set([stats.parses, stats.liveTrees, stats.hits, stats.fallbacks].join("/"));
        })}
        {action("选择", () => view.selectAll())}
        {action("复制选区", () => { copySelection = true; view.clearSelection(); view.selectAll(); })}
        {action("动画", () => state.set("动画数 " + mfmStats().activeAnimations))}
      </View>
      <Text style={type()}>{state()}</Text>
      <Assets.Provider value={src => src.includes("/emoji/camp.webp") ? wideEmoji.url : src}>
        <Clock.Provider value={clock}>
          <MediaActive.Provider value={active}>
            <MotionCovered.Provider value={covered}>
              <If when={shown()}>
                <View testID="mfm-main" selectable ref={v => { view = v; }} onSelectionChange={e => {
                  selected.set(e.text);
                  if (copySelection && e.text) {
                    copySelection = false;
                    void Clipboard.writeText(e.text);
                  }
                }}>
                  <RichText text={sample()} origin={origin} open={state.set} size={bigger() ? 18 : 15} onClickEvent={state.set} />
                </View>
                <RichText text={sample()} origin={origin} open={state.set} lines={1} size={12} />
              </If>
            </MotionCovered.Provider>
          </MediaActive.Provider>
        </Clock.Provider>
      </Assets.Provider>
      <Text style={type()}>{selected()}</Text>
    </View>
  );
}

mount(() => <Window id="main" title="Phoenix MFM">{() => <Font.Provider value={family}>{probe()}</Font.Provider>}</Window>);
