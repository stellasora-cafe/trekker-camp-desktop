// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, computed, createAnimatedValue, effect, signal, Text, untracked, View } from "nsh";
import { reduceMotion } from "../ui/preferences";
import { Confirm } from "../ui/Confirm";
import type { AppModel } from "../app/model";
import type { Note } from "../camp/types";
import { ControlPrefix, Icon, Tip } from "../ui/control";
import { MediaActive, mediaHidden } from "../ui/media";
import { RichText } from "../ui/RichText";
import { accent, colors, fill, focus, row, type } from "../ui/theme";
import { absoluteTime, pageTime } from "../ui/time";

type Ballot = { id: string; index: number; text: string; userId: string };

export function pollTime(remaining: number) {
  const days = Math.floor(remaining / 86400);
  const hours = Math.floor(remaining / 3600) % 24;
  const minutes = Math.floor(remaining / 60) % 60;
  const seconds = remaining % 60;
  return (days ? days + "天" + hours + "小时" :
    hours ? hours + "小时" + minutes + "分" :
    minutes ? minutes + "分" + seconds + "秒" : seconds + "秒") + "后截止";
}

/** Grow from the start edge without relaying out the row on each frame. */
function VoteBar(p: { fraction: number }) {
  const active = MediaActive();
  let last = untracked(() => p.fraction);
  const progress = createAnimatedValue(last);
  effect(() => {
    const next = p.fraction;
    if (!active() || mediaHidden() || reduceMotion()) progress.set(next);
    else if (next !== last) void progress.timing(next, { duration: 1000, easing: "ease" });
    last = next;
  });
  cleanup(() => { void progress.stop(); });
  return <View accessibilityElementsHidden style={{ ...fill, ...accent(), pointerEvents: "none",
    transformOrigin: "left center", scale: [progress, 1] }} />;
}

export function NotePoll(p: { app: AppModel; note: Note; size: number; guest?: boolean }) {
  const active = MediaActive();
  const poll = () => p.note.poll!;
  const size = () => p.size * 0.8;
  const prefix = ControlPrefix();
  const id = () => prefix() + "poll-" + p.note.id;
  const readOnly = () => !!p.note.user.host;
  const total = computed(() => poll().choices.reduce((sum, choice) => sum + choice.votes, 0));
  const voted = computed(() => !poll().multiple && poll().choices.some(choice => choice.isVoted));
  const expires = computed(() => poll().expiresAt == null ? null : Date.parse(poll().expiresAt!));
  const checkedAt = signal(0);
  const remaining = computed(() => {
    const until = expires();
    if (until == null) return -1;
    if (!Number.isFinite(until)) return 0;
    return Math.max(0, Math.floor((until - Math.max(pageTime(), checkedAt())) / 1000));
  });
  const closed = () => remaining() === 0;
  const revealed = signal("");
  const selected = signal<Ballot | null>(null);
  const sending = signal<Ballot | null>(null);
  const busy = () => sending()?.id === p.note.id;
  const done = () => readOnly() || closed() || voted();
  const show = () => done() || revealed() === p.note.id;
  const locked = (i: number) => done() || busy() || poll().choices[i]?.isVoted !== false;
  const canConfirm = (ballot: Ballot) => active() && !mediaHidden() && !p.guest &&
    p.note.id === ballot.id && p.app.account()?.id === ballot.userId &&
    poll().choices[ballot.index]?.text === ballot.text && !locked(ballot.index);

  // A virtual row can change while confirmation is open. Never transfer a
  // selection to its replacement or keep a dialog above a different page.
  effect(() => {
    const ballot = selected();
    if (ballot && !canConfirm(ballot)) selected.set(null);
  });

  function choose(index: number) {
    checkedAt.set(Date.now());
    if (locked(index)) return;
    const account = p.app.account();
    if (p.guest || !account) { p.app.login(); return; }
    selected.set({ id: p.note.id, index, text: poll().choices[index].text, userId: account.id });
  }

  async function confirm() {
    const ballot = selected();
    selected.set(null);
    checkedAt.set(Date.now());
    if (!ballot || !canConfirm(ballot)) return;
    sending.set(ballot);
    try {
      await p.app.vote(p.note, ballot.index);
    } finally {
      if (sending() === ballot) sending.set(null);
    }
  }

  const result = (votes: number) => "(" + votes + "票)";
  const question = (ballot: Ballot) => "要投给 “" + ballot.text + "” 吗？";
  const clear = () => selected.set(null);
  return (
    <View testID={id()} style={{ gap: 4, marginVertical: 4 }}>
      <View role={poll().multiple ? "group" : "radiogroup"}
        accessibilityLabel={poll().multiple ? "多选投票" : "单选投票"} style={{ gap: 4 }}>
        <Each of={poll().choices}>
          {(choice, index) => (
            <View testID={id() + "-choice-" + index()} role={poll().multiple ? "checkbox" : "radio"}
              accessibilityLabel={choice().text + (show() ? " " + result(choice().votes) : "")}
              accessibilityState={{ checked: choice().isVoted, disabled: locked(index()), busy: busy() }}
              disabled={locked(index())} onPress={() => choose(index())}
              style={{ borderRadius: 4, overflow: "hidden", padding: 4, backgroundColor: colors().tinted,
                cursor: locked(index()) ? "default" : "pointer" }}
              hoverStyle={{ backgroundColor: colors().buttonHover }} focusVisibleStyle={focus()}>
              <VoteBar fraction={show() && total() > 0 ? choice().votes / total() : 0} />
              <View style={[row, { alignSelf: "flex-start", maxWidth: "100%", gap: 4, paddingVertical: 3,
                paddingHorizontal: 5, backgroundColor: colors().panel, borderRadius: 3 }]}>
                <If when={choice().isVoted}><Icon name="check" color={colors().accent} size={size()} /></If>
                <View style={{ flexShrink: 1, minWidth: 0 }}>
                  <RichText plain text={choice().text} author={p.note.user} emojis={p.note.emojis}
                    size={size()} origin={p.app.origin()} open={p.app.openExternal} />
                </View>
                <If when={show()}>
                  <Text style={[type(size()), { opacity: 0.7 }]}>{result(choice().votes)}</Text>
                </If>
              </View>
            </View>
          )}
        </Each>
      </View>
      <If when={!readOnly()}>
        <View style={[row, { flexWrap: "wrap", marginTop: 4, gap: 4 }]}>
          <Text style={type(size())}>{"总计" + total() + "票 ·"}</Text>
          <If when={!busy() && !done()} else={
            <Text style={type(size())} accessibilityLiveRegion="polite">
              {busy() ? "正在投票…" : voted() ? "已投票" : "已截止"}
            </Text>
          }>
            <View testID={id() + "-results"} role="button" accessibilityLabel={show() ? "投票" : "查看结果"}
              accessibilityState={{ expanded: show() }} style={{ cursor: "pointer" }}
              onPress={() => revealed.set(show() ? "" : p.note.id)} focusVisibleStyle={focus()}>
              <Text style={type(size())} hoverStyle={{ textDecorationLine: "underline" }}>{show() ? "投票" : "查看结果"}</Text>
            </View>
          </If>
          <If when={remaining() > 0}>
            <Text role="timer" style={type(size())} tooltip={<Tip text={absoluteTime(expires()!)} />}>
              {"· " + pollTime(remaining())}
            </Text>
          </If>
        </View>
      </If>
      <If when={selected()}>
        {ballot => (
          <Confirm id={id()} label="确认投票" description={question(ballot())} cancel={clear} confirm={confirm}>
            <RichText plain text={question(ballot())} author={p.note.user} emojis={p.note.emojis}
              origin={p.app.origin()} open={p.app.openExternal} />
          </Confirm>
        )}
      </If>
    </View>
  );
}
