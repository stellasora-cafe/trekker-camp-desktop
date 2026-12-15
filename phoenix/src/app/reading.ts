// SPDX-License-Identifier: Apache-2.0

import { batch, signal } from "nsh";
import { CampError, mergeById, type Account, type CampClient, type Note, type Timeline, type TimelineFilter } from "../camp";
import { display } from "../camp/model";
import type { DetailTab, PageName } from "./model";
import { GUEST_PAGE, mergePage, mergeRecent, PAGE, WINDOWS } from "./window";

interface Context {
  client(): CampClient;
  account(): Account | null;
  page(): PageName;
  enter(page: PageName): void;
  fail(error: unknown): void;
  info(text: string): void;
  connect(feed?: boolean): void;
  timelineFilter?(): TimelineFilter;
  initialTimeline?(): Timeline;
  saveTimeline?(feed: Timeline): void;
  playNote?(note: Note): void;
  playReaction?(): void;
  updateRelated(map: (note: Note) => Note): void;
}

export function withReaction(note: Note, reaction: string | null): Note {
  const old = note.myReaction ?? null;
  if (reaction === old) return note;
  const reactions = { ...note.reactions };
  if (old) {
    if (reactions[old] > 1) reactions[old]--;
    else delete reactions[old];
  }
  if (reaction) reactions[reaction] = (reactions[reaction] ?? 0) + 1;
  return { ...note, reactions, myReaction: reaction, reactionCount: Math.max(0, (note.reactionCount || 0) +
    Number(!!reaction) - Number(!!old)) };
}

function updateNote(row: Note, id: string, change: (item: Note) => Note): Note {
  if (row.id === id) return change(row);
  const reply = row.reply && updateNote(row.reply, id, change);
  const renote = row.renote && updateNote(row.renote, id, change);
  return reply !== row.reply || renote !== row.renote ? { ...row, reply, renote } : row;
}

// A read started before a write may still carry the old counters. Keep the
// server's text and access decision, then merge just the interactions made
// while that read was in flight. Both snapshots belong to the current window.
function reconcile(remote: Note, before: Note | undefined, now: Note | null | undefined, reacting: boolean): Note {
  if (remote.isHidden || remote.deletedAt || !before || !now || now.isHidden || now.deletedAt) return remote;
  if (!reacting && before === now) return remote;
  const result = { ...remote };
  if (before.repliesCount !== now.repliesCount) result.repliesCount = Math.max(remote.repliesCount, now.repliesCount);
  if (before.renoteCount !== now.renoteCount) result.renoteCount = Math.max(remote.renoteCount, now.renoteCount);
  if (remote.poll && before.poll !== now.poll && now.poll) result.poll = now.poll;
  return reacting || before.myReaction !== now.myReaction ? withReaction(result, now.myReaction ?? null) : result;
}

// A catch-up page can arrive after a newer live event. Keep both queues ordered
// by the server timestamp, retaining the server's order for equal timestamps.
export function mergePending(pending: Note[], next: Note[], visible: Note[]): Note[] {
  const seen = new Set(visible.map(note => note.id));
  return mergeRecent(pending, next).filter(note => !seen.has(note.id));
}

export function createReading(ctx: Context) {
  const timeline = signal<Timeline>("local");
  const notes = signal<Note[]>([]);
  const featured = signal<Note[]>([]);
  const pending = signal<Note[]>([]);
  const loading = signal(false);
  const loadingMore = signal(false);
  const hasMore = signal(false);
  const hasNewer = signal(false);
  const newerReplies = signal(false);
  const detail = signal<Note | null>(null);
  const detailTab = signal<DetailTab>("replies");
  const targetId = () => detail() ? display(detail()!).id : currentId;
  const replies = signal<Note[]>([]);
  const detailLoading = signal(false);
  const moreReplies = signal(false);
  const reacting = new Set<string>();
  const renoting = new Set<string>();
  const voting = new Set<string>();
  // Advance only on confirmed server pages. A local post or a push may
  // already be newer than the last item missed during a disconnect.
  let headCursor = "";
  const pendingOverflow = signal(false);
  let currentId = "";
  let feedRun = 0;
  let threadRun = 0;
  let session = 0;
  let feedEnabled: boolean | undefined;
  const windowLimit = () => ctx.account() ? WINDOWS.timeline : WINDOWS.guest;
  const pageSize = () => ctx.account() ? PAGE : GUEST_PAGE;

  function clearFeed() {
    feedRun++;
    headCursor = "";
    pendingOverflow.set(false);
    batch(() => {
      notes.set([]);
      loading.set(false);
      loadingMore.set(false);
      hasMore.set(false);
      hasNewer.set(false);
      pending.set([]);
    });
  }

  function reset() {
    session++;
    feedEnabled = undefined;
    reacting.clear();
    renoting.clear();
    voting.clear();
    batch(() => {
      clearFeed();
      featured.set([]);
      timeline.set("local");
      closeDetail();
    });
  }

  function closeDetail() {
    threadRun++;
    currentId = "";
    batch(() => {
      detail.set(null);
      detailTab.set("replies");
      replies.set([]);
      detailLoading.set(false);
      moreReplies.set(false);
      newerReplies.set(false);
    });
  }

  // Votes, replies and reactions can finish in any order. Apply a partial
  // change to each retained copy, including a quote inside a notification.
  function update(id: string, change: (item: Note) => Note) {
    const map = (note: Note) => updateNote(note, id, change);
    batch(() => {
      notes.update(items => items.map(map));
      replies.update(items => items.map(map));
      pending.update(items => items.map(map));
      detail.update(item => item && map(item));
      ctx.updateRelated(map);
    });
  }

  function removeNote(id: string) {
    const deletedAt = new Date().toISOString();
    const drop = (items: Note[]) => items.filter(row => row.id !== id && !(row.renoteId === id &&
      !row.text && !row.files?.length && !row.poll && !row.cw));
    batch(() => {
      notes.update(drop);
      replies.update(drop);
      pending.update(drop);
      featured.update(drop);
      update(id, note => ({ ...note, deletedAt, isHidden: true, text: null,
        cw: null, files: [], poll: null, renote: null, reply: null }));
    });
  }

  function enqueue(incoming: Note[]) {
    const merged = mergePending(pending(), incoming, notes());
    if (merged.length > WINDOWS.pending) pendingOverflow.set(true);
    pending.set(merged.slice(0, WINDOWS.pending));
  }

  function prepend(items: Note[]) {
    const ordered = mergeRecent(notes(), items);
    notes.set(ordered.slice(0, windowLimit()));
    if (ordered.length > windowLimit()) hasMore.set(true);
  }

  function revealNew() {
    if (hasNewer() || pendingOverflow()) {
      void refresh();
      return;
    }
    if (!pending().length) return;
    batch(() => {
      prepend(pending());
      pending.set([]);
    });
  }

  async function refresh() {
    if (!feedEnabled || loading()) return;
    const feed = timeline();
    const run = ++feedRun;
    const limit = pageSize();
    const before = notes();
    const held = new Set(reacting);
    loadingMore.set(false);
    loading.set(true);
    try {
      const rows = await ctx.client().timeline(feed, { limit }, ctx.timelineFilter?.());
      if (run !== feedRun) return;
      headCursor = rows[0]?.id ?? "";
      pendingOverflow.set(false);
      batch(() => {
        const newest = rows[0]?.createdAt;
        const current = notes();
        const initial = new Map(before.map(row => [row.id, row]));
        const fresh = current.filter(row => !initial.has(row.id) && (!newest || row.createdAt >= newest));
        const page = rows.map(row => reconcile(row, initial.get(row.id),
          current.find(n => n.id === row.id), held.has(row.id) || reacting.has(row.id)));
        const merged = mergeRecent(fresh, page);
        notes.set(merged.slice(0, windowLimit()));
        pending.set(mergePending(pending().filter(item => !newest || item.createdAt >= newest), [], merged));
        hasNewer.set(false);
        hasMore.set(rows.length === limit || merged.length > windowLimit());
      });
    } catch (error) {
      if (run !== feedRun) return;
      if (feed === "local" && ctx.account() && error instanceof CampError &&
        ["LTL_DISABLED", "ACCESS_DENIED"].includes(error.code)) {
        showTimeline("home");
      } else ctx.fail(error);
    } finally {
      if (run === feedRun) loading.set(false);
    }
  }

  async function extend(older: boolean) {
    if (!feedEnabled || loadingMore() || loading() || !(older ? hasMore() : hasNewer())) return;
    const cursor = notes().at(older ? -1 : 0)?.id;
    if (!cursor) return;
    const run = feedRun;
    loadingMore.set(true);
    try {
      const limit = pageSize();
      const rows = await ctx.client().timeline(timeline(), older
        ? { untilId: cursor, limit } : { sinceId: cursor, limit }, ctx.timelineFilter?.());
      if (run !== feedRun || notes().at(older ? -1 : 0)?.id !== cursor) return;
      const next = mergePage(notes(), rows, older ? "older" : "newer", windowLimit());
      batch(() => {
        (older ? hasMore : hasNewer).set(rows.length === limit && next.added > 0);
        if (next.trimmed) (older ? hasNewer : hasMore).set(true);
        if (!older) {
          pending.set(mergePending(pending(), [], next.rows));
          if (!hasNewer()) {
            headCursor = next.rows[0]?.id ?? headCursor;
            pendingOverflow.set(false);
          }
        }
        notes.set(next.rows);
      });
    } catch (error) {
      if (run === feedRun) ctx.fail(error);
    } finally {
      if (run === feedRun) loadingMore.set(false);
    }
  }

  async function catchUp() {
    if (!feedEnabled) return;
    const run = feedRun;
    const cursor = headCursor;
    if (!cursor) {
      if (!loading()) void refresh();
      return;
    }
    try {
      const found = await ctx.client().catchUp(timeline(), cursor, ctx.timelineFilter?.());
      if (run !== feedRun || !found.length) return;
      if (headCursor === cursor) headCursor = found[0].id;
      enqueue(found);
    } catch (error) {
      if (run === feedRun) ctx.fail(error);
    }
  }

  function live(note: Note) {
    if (!feedEnabled || notes().some(row => row.id === note.id) || pending().some(row => row.id === note.id)) return;
    ctx.playNote?.(note);
    enqueue([note]);
  }

  function showTimeline(feed: Timeline) {
    if (feed === "home" && !ctx.account()) return;
    if (feed === "local" && ctx.account()?.policies?.ltlAvailable === false) return;
    ctx.enter("timeline");
    if (timeline() === feed) {
      if (pending().length || hasNewer()) revealNew();
      else if (!notes().length) void refresh();
      return;
    }
    batch(() => { clearFeed(); timeline.set(feed); });
    ctx.saveTimeline?.(feed);
    ctx.connect();
    void refresh();
  }

  function filterChanged() {
    if (!feedEnabled) return;
    clearFeed();
    ctx.connect(true);
    void refresh();
  }

  function setGuestFeed(enabled: boolean) {
    if (ctx.account() || feedEnabled === undefined || feedEnabled === enabled) return;
    feedEnabled = enabled;
    clearFeed();
    ctx.connect(enabled);
    if (enabled) void refresh();
  }

  async function start(enabled = true) {
    feedEnabled = enabled;
    const run = session;
    if (!ctx.account()) {
      void ctx.client().featured().then(items => {
        if (run === session) featured.set(items);
      }).catch(() => {});
    } else if (ctx.account()?.policies?.ltlAvailable === false || ctx.initialTimeline?.() === "home") timeline.set("home");
    ctx.connect(enabled);
    if (enabled) await refresh();
  }

  async function openDetail(id: string, tab: DetailTab = currentId === id ? detailTab() : "replies") {
    const run = ++threadRun;
    currentId = id;
    const before = notes().find(note => note.id === id) ?? replies().find(note => note.id === id);
    const held = reacting.has(id);
    batch(() => {
      newerReplies.set(false);
      detail.set(before ?? null);
      detailTab.set(tab);
      replies.set([]);
      detailLoading.set(true);
      moreReplies.set(false);
    });
    try {
      const client = ctx.client();
      const request = client.note(id);
      const children = (row: Note) => {
        const target = display(row);
        return run !== threadRun || row.isHidden || row.deletedAt || target.isHidden || target.deletedAt
          ? [] : client.replies(target.id, { limit: PAGE });
      };
      const [note, items] = await Promise.all([request, before ? children(before) : request.then(children)]);
      if (run !== threadRun) return;
      batch(() => {
        const loaded = reconcile(note, before, detail(), held || reacting.has(id));
        update(note.id, () => loaded);
        detail.set(loaded);
        const visible = !note.isHidden && !note.deletedAt && !display(note).isHidden && !display(note).deletedAt;
        const merged = visible ? mergeRecent(mergeById([], items), replies()) : [];
        replies.set(merged.slice(0, WINDOWS.replies));
        moreReplies.set(visible && (items.length === PAGE || merged.length > WINDOWS.replies));
      });
    } catch (error) {
      if (run === threadRun) {
        if (error instanceof CampError && ["NO_SUCH_NOTE", "ACCESS_DENIED"].includes(error.code)) {
          detail.set(null);
          replies.set([]);
        }
        ctx.fail(error);
      }
    } finally {
      if (run === threadRun) detailLoading.set(false);
    }
  }

  function showDetail(id: string, tab: DetailTab = "replies") {
    if (!id) return;
    if (ctx.page() === "detail" && currentId === id) {
      detailTab.set(tab);
      return;
    }
    batch(() => {
      ctx.enter("detail");
      void openDetail(id, tab);
    });
  }

  async function loadReplies(older: boolean) {
    if (detailLoading() || !(older ? moreReplies() : newerReplies())) return;
    const cursor = replies().at(older ? -1 : 0)?.id;
    if (!cursor) return;
    const run = threadRun;
    detailLoading.set(true);
    try {
      const items = await ctx.client().replies(targetId(), older
        ? { untilId: cursor, limit: PAGE } : { sinceId: cursor, limit: PAGE });
      if (run !== threadRun) return;
      const next = mergePage(replies(), items, older ? "older" : "newer", WINDOWS.replies);
      batch(() => {
        (older ? moreReplies : newerReplies).set(items.length === PAGE && next.added > 0);
        if (next.trimmed) (older ? newerReplies : moreReplies).set(true);
        replies.set(next.rows);
      });
    } catch (error) {
      if (run === threadRun) ctx.fail(error);
    } finally {
      if (run === threadRun) detailLoading.set(false);
    }
  }

  async function react(note: Note, reaction: string | null) {
    if (!ctx.account() || reacting.has(note.id) || (note.myReaction ?? null) === reaction) return;
    const run = session;
    reacting.add(note.id);
    if (reaction) ctx.playReaction?.();
    update(note.id, row => withReaction(row, reaction));
    try {
      await ctx.client().react(note.id, reaction);
    } catch (error) {
      if (run === session) {
        update(note.id, row => (row.myReaction ?? null) === reaction ? withReaction(row, note.myReaction ?? null) : row);
        ctx.fail(error);
      }
      return;
    } finally {
      if (run === session) reacting.delete(note.id);
    }
  }

  function posted(note: Note) {
    const replyId = note.replyId;
    if (replyId && replyId === targetId()) {
      if (newerReplies()) void openDetail(currentId);
      else {
        const next = mergePage(replies(), [note], "newer", WINDOWS.replies);
        if (next.trimmed) moreReplies.set(true);
        replies.set(next.rows);
      }
    }
    if (replyId) {
      update(replyId, row => ({ ...row, repliesCount: Math.max(row.repliesCount + 1, note.reply?.repliesCount ?? 0) }));
    }
    if (note.renoteId && (note.text || note.files?.length || note.poll || note.cw)) {
      update(note.renoteId, row => ({ ...row, renoteCount: Math.max(row.renoteCount + 1, note.renote?.renoteCount ?? 0) }));
    }
    const filter = ctx.timelineFilter?.();
    const pureRenote = !!note.renoteId && !note.text && !note.cw && !note.poll && !note.fileIds?.length && !note.files?.length;
    if (filter?.onlyFiles && !(timeline() === "local" && filter.withReplies) && !note.fileIds?.length && !note.files?.length) return;
    if (filter?.withRenotes === false && pureRenote) return;
    if (timeline() === "home" || (note.visibility === "public" && !note.channelId)) {
      pending.update(rows => rows.filter(row => row.id !== note.id));
      if (hasNewer()) enqueue([note]);
      else prepend([note]);
    }
  }

  function syncPoll(saved: Note) {
    if (saved.isHidden || saved.deletedAt) update(saved.id, () => saved);
    else if (saved.poll) update(saved.id, row => row.isHidden || row.deletedAt ? row : { ...row, poll: saved.poll });
  }

  async function vote(note: Note, choice: number) {
    if (!ctx.account() || voting.has(note.id)) return;
    const poll = note.poll;
    if (!poll || !poll.choices[choice] || poll.choices[choice].isVoted ||
        (!poll.multiple && poll.choices.some(row => row.isVoted))) return;
    if (poll.expiresAt && Date.parse(poll.expiresAt) <= Date.now()) {
      ctx.fail(new CampError("ALREADY_EXPIRED"));
      return;
    }
    const run = session;
    voting.add(note.id);
    try {
      await ctx.client().vote(note.id, choice);
      if (run !== session) return;
      // Display an acknowledged vote even if the subsequent refresh is offline.
      update(note.id, row => {
        if (!row.poll || row.poll.choices[choice]?.isVoted) return row;
        const choices = row.poll.choices.map((item, index) => index === choice
          ? { ...item, votes: item.votes + 1, isVoted: true } : item);
        return { ...row, poll: { ...row.poll, choices } };
      });
      const saved = await ctx.client().note(note.id).catch(() => null);
      if (run === session && saved) syncPoll(saved);
    } catch (error) {
      if (run !== session) return;
      ctx.fail(error);
      if (error instanceof CampError && ["ALREADY_VOTED", "ALREADY_EXPIRED", "TIMEOUT", "NETWORK"].includes(error.code)) {
        const latest = await ctx.client().note(note.id).catch(() => null);
        if (run === session && latest) syncPoll(latest);
      }
    } finally {
      if (run === session) voting.delete(note.id);
    }
  }

  async function renote(note: Note) {
    const user = ctx.account();
    if (!user || renoting.has(note.id)) return;
    if (note.visibility === "specified" || (note.visibility === "followers" && note.userId !== user.id)) {
      ctx.fail(new CampError("CANNOT_RENOTE_DUE_TO_VISIBILITY"));
      return;
    }
    const run = session;
    renoting.add(note.id);
    try {
      const created = await ctx.client().createNote({ renoteId: note.id,
        visibility: user.policies?.canPublicNote === false && note.visibility === "public" ? "home" : note.visibility, localOnly: note.localOnly });
      if (run !== session) return;
      batch(() => {
        const count = Math.max(note.renoteCount + 1, created.renote?.renoteCount ?? 0);
        let current: Note | undefined;
        update(note.id, row => {
          const next = { ...row, renoteCount: Math.max(row.renoteCount, count) };
          current ??= next;
          return next;
        });
        const original = created.renote;
        if (original && original.id === note.id && !original.isHidden && !original.deletedAt) {
          posted({ ...created, renote: current ?? { ...original, renoteCount: count } });
        } else posted(created);
      });
      ctx.info("已转发。");
    } catch (error) {
      if (run === session) ctx.fail(error);
    } finally {
      if (run === session) renoting.delete(note.id);
    }
  }

  return {
    reset, start, filterChanged, setGuestFeed, posted, removeNote, live, catchUp, openDetail, closeDetail, detailId: () => currentId,
    actions: {
      notes, featured, timeline, loading, loadingMore, hasMore, hasNewer, refresh, showTimeline,
      loadMore: () => extend(true), loadNewer: () => extend(false), returnToLatest: revealNew,
      pendingCount: () => pending().length, pendingOverflow, revealNew, showDetail, detail, detailTab, replies, detailLoading,
      moreReplies, newerReplies, loadReplies: () => loadReplies(true),
      loadNewerReplies: () => loadReplies(false), react, renote, vote,
    },
  };
}
