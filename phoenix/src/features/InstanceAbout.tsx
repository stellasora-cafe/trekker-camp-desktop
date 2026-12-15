// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { createAnimatedValue, effect, List, signal, Text, View } from "nsh";
import { reduceMotion } from "../ui/preferences";
import type { AppModel } from "../app/model";
import { Icon, RemoteImage } from "../ui/control";
import { ManagedImage } from "../ui/ManagedImage";
import { MediaActive, mediaHidden, MotionCovered } from "../ui/media";
import { RichText } from "../ui/RichText";
import { accent, asset, center, colors, contentWidth, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { UnicodeEmoji } from "../ui/UnicodeEmoji";
import { Link, Load, problem, Reader } from "./InstanceControls";
import { SourceLink } from "./InstanceInformation";

export function AboutCamp(p: { app: AppModel }) {
  const app = p.app;
  const org = "https://github.com/stellasora-cafe";
  return (
    <Reader id="about-camp" width={600}>
      <View style={[sheet(), center, { paddingVertical: 36, paddingHorizontal: 24 }]}>
        <RemoteImage url={app.origin() + "/client-assets/trekker-camp/branding/apple-touch-icon-v1.png"}
          alt="旅人营地" style={{ width: 96, height: 96, borderRadius: 24 }} />
        <Text style={[type(23, colors().title, 700), { marginTop: 20, marginBottom: 12 }]}>旅人营地</Text>
        <Text style={[type(14), { textAlign: "center", lineHeight: 25 }]}>《星塔旅人》的非官方社区。爱与希望，就在路上。</Text>
        <Text style={[type(13, colors().navText), { lineHeight: 24 }]}>{"版本 " + (app.site().version ?? "")}</Text>
      </View>
      <View role="link" accessibilityLabel="星塔咖啡厅 · StellaSora Café" testID="camp-team"
        onPress={() => app.openExternal(org)} focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().highlight }}
        style={[sheet(), row, fade(), { paddingVertical: 16, paddingHorizontal: 20, gap: 12, cursor: "pointer" }]}>
        <RemoteImage alt="星塔咖啡厅" url="https://avatars.githubusercontent.com/u/356607548?v=4"
          style={{ width: 48, height: 48, borderRadius: 24 }} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={type(12, colors().navText)}>开发与维护</Text>
          <Text style={type(14, colors().title, 700)}>星塔咖啡厅 · StellaSora Café</Text>
        </View>
        <Icon name="external-link" />
      </View>
      <Link app={app} external testID="camp-source" label="源代码" icon="code" to={org + "/trekker-camp"} />
      <Link app={app} testID="camp-server" label="服务器信息" icon="server" to="/about" />
      <Link app={app} testID="camp-misskey" label="关于 Misskey" icon="info-circle" to="/about-camp/misskey" />
      <Link app={app} external label="开源许可" icon="license" to={org + "/trekker-camp/blob/master/LICENSE"} />
      <Link app={app} external label="本应用使用 MiSans 字体" icon="typography" to="https://hyperos.mi.com/font/zh/" />
    </Reader>
  );
}

// Public attribution in Web pages/about-misskey.vue. Images stay on the source sites.
const members = [
  ["syuilo","4439005"],
  ["acid-chicken","20679825"],
  ["kakkokari-gtyih","67428053"],
  ["tai-cha","40626578"],
  ["samunohito","46447427"],
  ["anatawa12","22656849"],
];
const sponsors = [
  ["Mask Network","https://mask.io/","masknetwork.png"],
  ["XServer","https://www.xserver.ne.jp/","xserver.png"],
  ["Skeb","https://skeb.jp/","skeb.svg"],
  ["GMO Pepabo","https://pepabo.com/","gmo_pepabo.svg"],
  ["Purple Dot Digital","https://purpledotdigital.com/","purple-dot-digital.jpg"],
  ["合同会社サッズ","https://sads-llc.co.jp/","sads-llc.png"],
];
const illustrated = [
  ["カイヤン","a2820716883e408cb87773e377ce7c8d.jpg"],
  ["だれかさん","f7409b5e5a88477a9b9d740c408de125.jpg"],
  ["narazaka","e3affff31ffb4877b1196c7360abc3e5.jpg"],
  ["ひとぅ","8cc0d0a0a6d84c88bca1aedabf6ed5ab.jpg"],
  ["ぱーこ","79c6602ffade489e8df2fcf2c2bc5d9d.jpg"],
  ["わっほー☆","d31d5d13924443a082f3da7966318a0a.jpg"],
  ["mollinaca","ceb36b8f66e549bdadb3b90d5da62314.jpg"],
  ["坂本龍","a631cf8b490145cf8dbbe4e7508cfbc2.jpg"],
  ["takke","6c3327e626c046f2914fbcd9f7557935.jpg"],
  ["ぺんぎん","6a652e0534ff4cb1836e7ce4968d76a7.jpg"],
  ["かみらえっと","be1326bda7d940a482f3758ffd9ffaf6.jpg"],
  ["へてて","0431eacd7c6843d09de8ea9984307e86.jpg"],
  ["spinlock","6a1cebc819d540a78bf20e9e3115baa8.jpg"],
  ["じゅくま","3e56bdac69dd42f7a06e0f12cf2fc895.jpg"],
  ["清遊あみ","de25195b88e940a388388bea2e7637d8.jpg"],
  ["Nagi8410","31b102ab4fc540ed806b0461575d38be.jpg"],
  ["山岡士郎","84b9056341684266bb1eda3e680d094d.jpg"],
  ["よもやまたろう","4273c9cce50d445f8f7d0f16113d6d7f.jpg"],
  ["花咲ももか","8c9b2b9128cb4fee99f04bb4f86f2efa.jpg"],
  ["カガミ","226ea3a4617749548580ec2d9a263e24.jpg"],
  ["フランギ・シュウ","3016d37e35f3430b90420176c912d304.jpg"],
  ["百日紅","302dce2898dd457ba03c3f7dc037900b.jpg"],
  ["taichan","f981ab0159fb4e2c998e05f7263e1cd9.jpg"],
  ["猫吉よりお","a11518b3b34b4536a4bdd7178ba76a7b.jpg"],
  ["有栖かずみ","9240e8e0ba294a8884143e99ac7ed6a0.jpg"],
  ["イカロ(コアラ)","50b9bdc03735412c80807dbdf32cecb6.jpg"],
  ["ハチノス３号","030347a6f8ce4e82bc5184b5aad09a18.jpg"],
  ["Takeno","6fba81536aea48fe94a30909c502dfa1.jpg"],
  ["くびすじ","aa5789850b2149aeb5b89ebe2e9083db.jpg"],
  ["古道京紗＠ぷらいべったー","18346d0519704963a4beabe6abc170af.jpg"],
  ["越貝鯛丸","86c7374de37849b882d8ebbc833dc968.jpg"],
  ["☔あめ🍬(灬˘╰╯˘灬)","676eea72d4884d3f89aababbb62533fb.jpg"],
  ["貯水よび","2974506d53244bbe94a67707b27099e2.jpg"],
  ["はるかさ","26ce2432739a400aa3aa0de0ef67a107.jpg"],
  ["天鈴のあ","995cdbb00bd6421184461a883adfe1d9.jpg"],
  ["えとゔぁす","2578f441b82a44cfaa55ba83a318b26e.jpg"],
  ["Soli","448070c81ebd41eda4ea2328291b2efe.jpg"],
  ["ささくれりょう","cf55022cee6c41da8e70a43587aaad9a.jpg"],
  ["Macop","ee052bf550014d36a643ce3dce595640.jpg"],
  ["なっかあ","c2f5f3e394e74a64912284a2f4ca710e.jpg"],
  ["如月ユカ","f24a042076a041b6811a2f124eb620ca.jpg"],
  ["Yatoigawa","505e3568885a4a488431a8f22b4553d0.jpg"],
  ["秋瀬カヲル","0f22aeb866484f4fa51db6721e3f9847.jpg"],
  ["新井　治","d160876f20394674a17963a0e609600a.jpg"],
  ["しきいし","77dd5387db41427ba9cbdc8849e76402.jpg"],
  ["井上千二十四","193afa1f039b4c339866039c3dcd74bf.jpg"],
  ["NigN","1ccaef8e73ec4a50b59ff7cd688ceb84.jpg"],
  ["しゃどかの","5bec3c6b402942619e03f7a2ae76d69e.jpg"],
  ["大賀愛一郎","c701a797d1df4125970f25d3052250ac.jpg"],
  ["西野マチ","962ff1d2f3d040ed8973b62bbff84391.jpg"],
];
const patrons = [
  'まっちゃとーにゅ',
  'mametsuko',
  'noellabo',
  'AureoleArk',
  'Gargron',
  'Nokotaro Takeda',
  'Suji Yan',
  'oi_yekssim',
  'regtan',
  'Hekovic',
  'nenohi',
  'Gitmo Life Services',
  'naga_rus',
  'Efertone',
  'Melilot',
  'motcha',
  'nanami kan',
  'sevvie Rose',
  'Hayato Ishikawa',
  'Puniko',
  'skehmatics',
  'Quinton Macejkovic',
  'YUKIMOCHI',
  'dansup',
  'mewl hayabusa',
  'Emilis',
  'Fristi',
  'makokunsan',
  'chidori ninokura',
  'Peter G.',
  '見当かなみ',
  'natalie',
  'Maronu',
  'Steffen K9',
  'takimura',
  'sikyosyounin',
  'Nesakko',
  'YuzuRyo61',
  'blackskye',
  'sheeta.s',
  'osapon',
  'public_yusuke',
  'CG',
  '吴浥',
  't_w',
  'Jerry',
  'nafuchoco',
  'Takumi Sugita',
  'GLaTAN',
  'mkatze',
  'kabo2468y',
  'mydarkstar',
  'Roujo',
  'DignifiedSilence',
  'uroco @99',
  'totokoro',
  'うし',
  'kiritan',
  'weepjp',
  'Liaizon Wakest',
  'Duponin',
  'Blue',
  'Naoki Hirayama',
  'wara',
  'Wataru Manji (manji0)',
  'みなしま',
  'kanoy',
  'xianon',
  'Denshi',
  'Osushimaru',
  'にょんへら',
  'おのだい',
  'Leni',
  'oss',
  'Weeble',
  '蝉暮せせせ',
  'ThatOneCalculator',
  'pixeldesu',
  'あめ玉',
  '氷月氷華里',
  'Ebise Lutica',
  '巣黒るい@リスケモ男の娘VTuber!',
  'ふぇいぽむ',
  '依古田イコ',
  '戸塚こだま',
  'すー。',
  '秋雨/Slime-hatena.jp',
  'けそ',
  'ずも',
  'binvinyl',
  '渡志郎',
  'ぷーざ',
  '越貝鯛丸',
  'Nick / pprmint.',
  'kino3277',
  '美少女JKぐーちゃん',
  'てば',
  'たっくん',
  'SHO SEKIGUCHI',
  '塩キャベツ',
  'はとぽぷさん',
  '100の人 (エスパー・イーシア)',
  'ケモナーのケシン',
  'こまつぶり',
  'まゆつな空高',
  'asata',
  'ruru',
  'みりめい',
  '東雲 琥珀',
  'ほとラズ',
  'スズカケン',
  '蒼井よみこ',
  '忍猫',
];

const palette = ["👍", "❤️", "😆", "🤔", "😮", "🎉", "💢", "😥", "😇", "🍮"];
const frames = 72;
const ranges = Array.from({ length: frames + 1 }, (_, i) => i);

// Integrate 32 discs at 60 Hz once per click. Sample at 24 Hz and let one
// native clock drive all positions, avoiding 32 callbacks per display frame.
export function fallPaths(width: number, height: number) {
  const radius = 13;
  const bodies = Array.from({ length: 32 }, (_, i) => ({
    id: i, x: radius + Math.random() * Math.max(width - 2 * radius, 1), y: -(128 + Math.random() * 256),
    vx: 0, vy: 0, angle: 0, emoji: palette[Math.floor(Math.random() * palette.length)],
    xs: [] as number[], ys: [] as number[], rotations: [] as number[],
  }));
  const record = () => {
    for (const item of bodies) {
      item.xs.push(item.x - radius);
      item.ys.push(item.y - radius);
      item.rotations.push(item.angle);
    }
  };
  record();
  for (let t = 1; t <= 180; t++) {
    for (const b of bodies) {
      b.vy += 0.37;
      b.x += b.vx;
      b.y += b.vy;
      b.angle += b.vx * 3.5;
      if (b.y > height - radius) {
        b.y = height - radius;
        b.vy = -Math.abs(b.vy) * 0.49;
        b.vx *= 0.91;
      }
      if (b.x < radius || b.x > width - radius) {
        b.x = Math.max(radius, Math.min(b.x, width - radius));
        b.vx *= -0.5;
      }
    }
    for (let j = 0; j < bodies.length; j++) {
      const b = bodies[j];
      for (let k = j + 1; k < bodies.length; k++) {
        const a = bodies[k];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= 4 * radius * radius || !d2) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        const correction = radius - d / 2;
        a.x -= correction * nx;
        a.y -= correction * ny;
        b.x += correction * nx;
        b.y += correction * ny;
        const impulse = Math.max(0, ((a.vx - b.vx) * nx + (a.vy - b.vy) * ny) * 0.75);
        a.vx -= impulse * nx;
        a.vy -= impulse * ny;
        b.vx += impulse * nx;
        b.vy += impulse * ny;
      }
    }
    if (Math.floor(t * frames / 180) !== Math.floor((t - 1) * frames / 180)) record();
  }
  return bodies;
}

function EmojiFall(p: { app: AppModel; width: number }) {
  const active = MediaActive();
  const covered = MotionCovered();
  const clock = createAnimatedValue(0);
  const channel = (outputRange: number[]) => clock.interpolate({ inputRange: ranges, outputRange, easing: "linear" });
  const shapes = fallPaths(p.width, 168).map(item => ({
    id: item.id, emoji: item.emoji, x: channel(item.xs), y: channel(item.ys), rotate: channel(item.rotations),
  }));
  let started = false;
  effect(() => {
    if (reduceMotion() || mediaHidden() || !active() || covered()) return;
    if (!started) void clock.timing(frames, { duration: 3000, easing: "linear" });
    else clock.set(frames);
    started = true;
    return () => { void clock.stop(); };
  });
  return (
    <View testID="misskey-emoji-fall" accessibilityElementsHidden style={{ position: "absolute", width: p.width, height: 168, top: 0, left: 0, pointerEvents: "none" }}>
      <Each of={shapes} key={item => item.id}>
        {item => (
          <View style={[center, { position: "absolute", width: 26, height: 26, top: 0, left: 0,
            translate: [item().x, item().y], rotate: item().rotate }]}>
            <UnicodeEmoji code={item().emoji} origin={p.app.origin()} size={21} />
          </View>
        )}
      </Each>
    </View>
  );
}

function MisskeyHero(p: { app: AppModel }) {
  const app = p.app;
  const user = app.account();
  const playing = signal(false);
  const treasure = signal(false);
  const width = signal(500);
  let disposed = false;
  effect(() => {
    if (user) void app.discovery().achievements(user.id).then(items => {
      if (!disposed) treasure.set(!items.some(item => item.name === "foundTreasure"));
    }).catch(() => {});
    return () => { disposed = true; };
  });
  async function claim() {
    if (!treasure() || disposed) return;
    treasure.set(false);
    try { await app.instance().foundTreasure(); }
    catch (e) {
      if (!disposed) { treasure.set(true); app.inform(problem(e)); }
    }
  }
  return (
    <View style={[sheet(), center, { height: 168, overflow: "hidden", padding: 16 }]} onLayout={e => width.set(e.bounds.size.width)}>
      <If when={playing()}><EmojiFall app={app} width={width()} /></If>
      <View role="button" testID="misskey-icon" accessibilityLabel="Misskey" onPress={() => playing.set(true)}
        focusVisibleStyle={focus()} style={{ width: 80, height: 80, borderRadius: 16, cursor: "pointer", overflow: "hidden" }}>
        <ManagedImage src={asset(app.origin() + "/client-assets/about-icon.png")} style={{ width: 80, height: 80, objectFit: "contain" }} />
      </View>
      <Text style={[type(17, colors().title, 700), { marginTop: 10 }]}>Misskey</Text>
      <Text style={type(13, colors().navText)}>{"v" + (app.site().version || "")}</Text>
      <If when={treasure()}>
        <View role="button" testID="misskey-treasure" accessibilityLabel="宝藏" onPress={claim} focusVisibleStyle={focus()}
          style={{ position: "absolute", top: 60, left: 0, width: 25, height: 25, cursor: "pointer" }}>
          <ManagedImage src={asset(app.origin() + "/fluent-emoji/1f3c6.png")} style={{ width: 25, height: 25 }} />
        </View>
      </If>
    </View>
  );
}

const upstream = "https://github.com/misskey-dev/misskey";
const padded = () => Math.max(16, (contentWidth() - 600) / 2);

function Credits(p: { app: AppModel }) {
  const app = p.app;
  function post() {
    app.showComposer();
    const draft = app.draft().text;
    app.setText((draft ? draft + "\n" : "") + "I $[jelly ❤] #Misskey");
  }
  return (
    <View style={{ gap: 14, paddingBottom: 12 }}>
      <MisskeyHero app={app} />
      <View style={[center, { gap: 5 }]}>
        <Text style={[type(14), { textAlign: "center" }]}>Misskey 是由 syuilo 于 2014 年开发的开源软件。</Text>
        <View role="link" accessibilityLabel="了解更多" onPress={() => app.openExternal("https://misskey-hub.net/docs/about-misskey/")}
          style={{ cursor: "pointer" }} focusVisibleStyle={focus()}>
          <Text style={type(14, colors().link)}>了解更多</Text>
        </View>
      </View>
      <If when={app.account()}>
        <View testID="love-misskey" role="button" accessibilityLabel="I ❤ #Misskey" onPress={post}
          focusVisibleStyle={focus()} activeStyle={{ scale: 0.97 }} hoverStyle={{ opacity: 0.86 }}
          style={[row, center, accent(), fade(), { alignSelf: "center", cursor: "pointer", height: 42, borderRadius: 24, paddingHorizontal: 24 }]}>
          <Text style={type(14, colors().onAccent, 700)}>I </Text>
          <RichText text="$[jelly ❤]" origin={app.origin()} size={14} open={app.openPage} />
          <Text style={type(14, colors().onAccent, 700)}> #Misskey</Text>
        </View>
      </If>
      <Link app={app} external icon="code" label="源代码 (原版) · GitHub" to={upstream} />
      <Link app={app} external icon="world" label="翻译 Misskey · Crowdin" to="https://crowdin.com/project/misskey" />
      <Link app={app} external icon="heart" label="赞助 Misskey · Patreon" to="https://www.patreon.com/syuilo" />
      <Load read={app.instance().details}>
        {info => (
          <If when={info.repositoryUrl !== upstream}>
            <View style={{ gap: 8 }}>
              <Text style={type(13)}>{app.site().name + "正在使用修改后的 Misskey。"}</Text>
              <SourceLink app={app} info={info} />
              <If when={info.providesTarball && !!info.repositoryUrl}>
                <Link app={app} external icon="download" label="源代码 · Tarball"
                  to={app.origin() + "/tarball/misskey-" + encodeURIComponent(app.site().version || "") + ".tar.gz"} />
              </If>
            </View>
          </If>
        )}
      </Load>
      <Text style={type(16, colors().title, 700)}>项目成员</Text>
      <View style={[row, { flexWrap: "wrap", gap: 12 }]}>
        <Each of={members} key={member => member[0]}>
          {member => (
            <View role="link" accessibilityLabel={"@" + member()[0]} onPress={() => app.openExternal("https://github.com/" + member()[0])}
              style={[row, fade(), { gap: 8, width: 180, cursor: "pointer", borderRadius: 12 }]}
              hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
              <RemoteImage alt={member()[0]} url={"https://avatars.githubusercontent.com/u/" + member()[1] + "?v=4"}
                style={{ width: 36, height: 36, borderRadius: 18 }} />
              <Text style={type(14, colors().link)}>{"@" + member()[0]}</Text>
            </View>
          )}
        </Each>
      </View>
      <Text style={type(16, colors().title, 700)}>Special thanks</Text>
      <View style={[row, { flexWrap: "wrap", gap: 24 }]}>
        <Each of={sponsors} key={sponsor => sponsor[0]}>
          {sponsor => (
            <View role="link" accessibilityLabel={sponsor()[0]} onPress={() => app.openExternal(sponsor()[1])}
              style={{ width: 144, height: 46, cursor: "pointer" }} focusVisibleStyle={focus()}>
              <RemoteImage alt={sponsor()[0]} url={"https://assets.misskey-hub.net/sponsors/" + sponsor()[2]}
                mode="contain" style={{ width: 144, height: 46 }} />
            </View>
          )}
        </Each>
      </View>
      <RichText text="$[jelly ❤] 支持者" bold origin={app.origin()} size={16} open={app.openPage} />
    </View>
  );
}

export function AboutMisskey(p: { app: AppModel }) {
  const names = illustrated.concat(patrons.map(name => [name, ""]));
  const active = MediaActive();
  const visible = signal<Set<string> | null>(null);
  return (
    <List testID="about-misskey" each={names} keyExtractor={entry => entry[0] + entry[1]} estimatedItemSize={44}
      numColumns={Math.max(1, Math.floor((contentWidth() - 2 * padded() + 12) / 192))}
      style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()} contentStyle={{ paddingHorizontal: padded(), paddingVertical: 24 }}
      onViewableItemsChange={e => visible.set(new Set(e.viewableItems.map(value => value.item[0])))}
      header={() => <Credits app={p.app} />}
      footer={() => <Text style={[type(14), { marginTop: 18 }]}>还有很多其它的人也在支持我们，非常感谢🥰</Text>}>
      {item => (
        <MediaActive.Provider value={() => active() && (visible()?.has(item()[0]) ?? true)}>
          <View style={[row, { gap: 8, paddingVertical: 6, paddingRight: 6 }]}>
            <If when={item()[1]}>
              <RemoteImage alt={item()[0]} url={"https://assets.misskey-hub.net/patrons/" + item()[1]}
                style={{ width: 30, height: 30, borderRadius: 15 }} />
            </If>
            <Text style={[type(13), { flex: 1, numberOfLines: 1 }]}>{item()[0]}</Text>
          </View>
        </MediaActive.Provider>
      )}
    </List>
  );
}
