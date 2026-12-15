// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, Scroll, signal, View } from "nsh";
import type { AppModel, Draft } from "../app/model";
import { shareText, visibilityOrder, type ShareSeed } from "../camp/share";
import type { Account, Note, Visibility } from "../camp/types";
import { Button, Loading } from "../ui/control";
import { visibleMfm, type MfmNode } from "../ui/mfm";
import { center, row, scrollbar } from "../ui/theme";
import { Composer } from "./Composer";
import { inset } from "./Reading";

type Props = { app: AppModel; path: string };
export function shareTitle(path: string): string | undefined {
  const route = path.split("?", 1)[0];
  if (route === "/share") return "分享";
  if (route === "/lookup") return "查找其他魔王";
  return undefined;
}

function replyMentions(text: string, nodes: MfmNode[], reply: Note, me: Account, host: string) {
  function visit(items: MfmNode[]) {
    for (const item of items) {
      if ("children" in item) visit(item.children);
      if (item.kind !== "mention") continue;
      const username = item.username.toLowerCase();
      const local = !item.host || item.host.toLowerCase() === host;
      if (local && (username === reply.user.username.toLowerCase() || username === me.username.toLowerCase())) continue;
      const name = "@" + item.username + (item.host ? "@" + item.host : "") + " ";
      if (!text.includes(name)) text += name;
    }
  }
  visit(nodes);
  return text;
}

export function shareDraft(seed: ShareSeed, me: Account, fallback: Visibility, keepCw: boolean): Draft {
  const reply = seed.reply;
  let visibility = seed.visibility ?? fallback;
  if (me.policies?.canPublicNote === false && visibility === "public") visibility = "home";
  for (const target of [reply, seed.quote]) {
    if (target && visibilityOrder.indexOf(target.visibility) > visibilityOrder.indexOf(visibility)) visibility = target.visibility;
  }
  const recipients = new Set(seed.visibleUserIds);
  if (visibility === "specified" && reply && reply.visibility !== "public") {
    for (const id of [...(reply.visibleUserIds ?? []), reply.userId]) if (id !== me.id) recipients.add(id);
  }
  // The camp's MkPostForm always posts locally, including share URLs with localOnly=0.
  return { text: seed.text, visibility, localOnly: true, files: seed.files, reply: reply ?? null, quote: seed.quote,
    cw: keepCw && reply?.cw ? reply.cw : null,
    visibleUserIds: visibility === "specified" ? Array.from(recipients) : undefined };
}

function Exit(p: { app: AppModel; share?: boolean }) {
  return <View testID={p.share ? "share-posted" : "lookup-done"} style={[row, center, { flexWrap: "wrap", gap: 8 }]}>
    <Button primary={p.share} testID="share-close" label="关闭" onPress={p.app.back} />
    <Button testID="share-home" label="去往 Misskey" onPress={() => p.app.openPage("/")} />
  </View>;
}

function owner(p: Props) {
  const origin = p.app.origin();
  const me = p.app.account()!;
  let alive = true;
  cleanup(() => { alive = false; });
  return { origin, me, active: () => alive && p.app.account()?.id === me.id && p.app.origin() === origin && p.app.browsePath() === p.path };
}

function Lookup(p: Props) {
  const { active, origin } = owner(p);
  const params = new URL(p.path, origin).searchParams;
  const uri = params.get("uri") ?? params.get("acct");
  const done = signal(uri == null);
  if (uri != null) {
    void p.app.withDialog(p.app.share().lookup(uri, origin)).then(path => {
      if (active() && p.app.page() === "browse") p.app.replacePage(path);
    }, error => {
      if (!active()) return;
      done.set(true);
      p.app.inform(error.message);
    });
  }
  return <If when={done()} else={<Loading />}><Exit app={p.app} /></If>;
}

function Form(p: Props) {
  const { active, origin, me } = owner(p);
  const writing = signal(false);
  const posted = signal(false);
  const replyText = signal("");
  const nodes = visibleMfm({ get text() { return replyText(); } });
  const finish = () => { if (active()) posted.set(true); };
  const instant = p.app.instantComposer(finish);
  cleanup(instant.reset);
  const app: AppModel = {
    ...p.app, ...instant.actions,
    send(onSent) {
      const schedule = instant.actions.draft().scheduledAt != null;
      void instant.actions.send(async () => {
        await onSent?.();
        if (schedule) finish();
      });
    },
  };

  async function load() {
    let seed: ShareSeed;
    try {
      seed = await app.share().prepare(p.path, origin, active);
    } catch (error) {
      if (!active()) return;
      app.inform(error instanceof Error ? error.message : "出错了");
      const params = new URL(p.path, origin).searchParams;
      seed = { text: shareText(params), visibility: visibilityOrder.find(v => v === params.get("visibility")),
        visibleUserIds: [], files: [] };
    }
    if (!active()) return;
    const ui = app.ui();
    if (seed.reply?.text) {
      replyText.set(seed.reply.text);
      seed.text = replyMentions(seed.text, nodes(), seed.reply, me, new URL(origin).host);
    }
    app.restorePost(shareDraft(seed, me, ui.rememberNoteVisibility ? ui.lastVisibility : ui.defaultNoteVisibility, ui.keepCw));
    writing.set(true);
  }
  void load();
  return <If when={!posted()} else={<Exit app={p.app} share />}>
    <If when={writing()}><Composer app={app} fixed /></If>
  </If>;
}

export function Share(p: Props) {
  const lookup = shareTitle(p.path) === "查找其他魔王";
  return <Scroll testID={lookup ? "lookup-page" : "share-page"} style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()}
    contentStyle={{ paddingVertical: 20, paddingHorizontal: inset() }}>
    <If when={lookup} else={<Form app={p.app} path={p.path} />}><Lookup app={p.app} path={p.path} /></If>
  </Scroll>;
}
