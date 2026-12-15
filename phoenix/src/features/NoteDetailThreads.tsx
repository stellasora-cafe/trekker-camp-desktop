// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, effect, signal, untracked } from "nsh";
import type { AppModel } from "../app/model";
import type { Note } from "../camp";
import type { PostActionsApi } from "../camp/postActions";

// Match Web utility/comment-thread.ts. The children endpoint also returns
// quotes, which are not replies and must never become branches of this tree.
const MAX_THREAD = 300;
const PREVIEW = 3;
const sort = (a: Note, b: Note) => Date.parse(a.createdAt) - Date.parse(b.createdAt);
export async function fetchThread(id: string, children: PostActionsApi["children"], active = () => true) {
  const found = new Map<string, Note>();
  const queue = [id];
  while (queue.length && found.size < MAX_THREAD && active()) {
    const parent = queue.shift()!;
    let cursor: string | undefined;
    while (found.size < MAX_THREAD && active()) {
      const page = await children(parent, cursor);
      if (!active()) return [];
      for (const note of page) {
        if (note.replyId !== parent || note.id === id || found.has(note.id)) continue;
        found.set(note.id, note);
        if (note.repliesCount > 0) queue.push(note.id);
        if (found.size === MAX_THREAD) break;
      }
      if (page.length < 100 || cursor === page[page.length - 1].id) break;
      cursor = page[page.length - 1].id;
    }
  }
  return [...found.values()].sort(sort);
}

type Thread = { replies: Note[]; count: number; expanded: boolean; busy?: boolean; failed?: boolean };
const blank = (): Thread => ({ replies: [], count: 0, expanded: false });

export function createThreads(app: AppModel) {
  const threads = signal(new Map<string, Thread>());
  const queue = new Set<string>();
  let disposed = false;
  let running = 0;
  let posted: Note | undefined;
  function update(id: string, next: Thread) {
    const records = new Map(threads());
    records.delete(id);
    records.set(id, next);
    // A collapsed preview only needs the first three notes. Keep recent
    // complete threads for instant expansion without a second network read.
    let retained = 0;
    for (const [key, entry] of [...records].reverse()) {
      if (entry.busy || entry.replies.length <= PREVIEW) continue;
      retained += entry.replies.length;
      if (retained > MAX_THREAD * 2 && key !== id) {
        records.set(key, { ...entry, replies: entry.replies.slice(0, PREVIEW), expanded: false });
      }
    }
    threads.set(records);
  }
  function append(rows: Note[], parent: string, item: Note) {
    if (item.replyId !== parent && !rows.some(n => n.id === item.replyId)) return false;
    if (!rows.some(n => n.id === item.id)) rows.push(item);
    return true;
  }
  function pump() {
    while (!disposed && running < 2 && queue.size) {
      const id = queue.values().next().value!;
      queue.delete(id);
      const current = () => !disposed && !!threads().get(id)?.busy;
      running++;
      void fetchThread(id, app.postActions().children, current).then(rows => {
        if (!current()) return;
        const previous = threads().get(id)!;
        const open = posted && append(rows, id, posted);
        if (open) posted = undefined;
        update(id, { replies: rows, count: rows.length, expanded: !!open || previous.expanded });
      }, () => {
        if (!current()) return;
        update(id, { ...threads().get(id)!, busy: false, failed: true });
      }).finally(() => { running--; pump(); });
    }
  }
  function load(id: string, expanded = false) {
    if (disposed || threads().get(id)?.busy) return;
    update(id, { ...(threads().get(id) ?? blank()), busy: true, failed: false, expanded });
    queue.add(id);
    pump();
  }
  function toggle(id: string) {
    const current = threads().get(id);
    if (!current || current.busy) return;
    if (current.failed || (!current.expanded && current.replies.length < current.count)) load(id, true);
    else update(id, { ...current, expanded: !current.expanded });
  }
  effect(() => {
    const keep = new Set(app.replies().map(row => row.id));
    untracked(() => {
      const records = new Map(threads());
      for (const id of records.keys()) if (!keep.has(id)) { records.delete(id); queue.delete(id); }
      if (records.size !== threads().size) threads.set(records);
    });
  });
  cleanup(app.watchNotes(map => {
    const records = new Map(threads());
    for (const [id, state] of records) {
      const replies = state.replies.map(map);
      if (replies.some((n, i) => n !== state.replies[i])) records.set(id, { ...state, replies });
    }
    threads.set(records);
  }));
  cleanup(app.watchPosted(note => {
    if (!note.replyId || note.replyId === app.detail()?.id) return;
    for (const root of app.replies()) {
      const current = threads().get(root.id) ?? blank();
      const rows = current.replies.slice();
      if (!append(rows, root.id, note)) continue;
      if (current.busy || !threads().has(root.id) || current.count > current.replies.length) {
        posted = note;
        if (!current.busy) load(root.id, true);
      } else update(root.id, { replies: rows, count: rows.length, expanded: true });
      return;
    }
    posted = note;
  }));
  cleanup(() => { disposed = true; queue.clear(); });
  return {
    get: (id: string) => threads().get(id),
    mounted(comment: Note) {
      if (comment.repliesCount > 0 && !threads().has(comment.id)) load(comment.id);
    },
    visible: (thread: Thread) => thread.expanded ? thread.replies : thread.replies.slice(0, PREVIEW),
    showToggle: (thread: Thread) => thread.count > PREVIEW || thread.busy || thread.failed,
    toggle,
  };
}
