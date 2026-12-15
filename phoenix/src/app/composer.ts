// SPDX-License-Identifier: Apache-2.0

import { batch, computed, network, platform, signal } from "nsh";
import {
  CampError, type Account, type CampClient, type CreateNote, type DriveFile,
  type Note, type Page, type User, type Visibility,
} from "../camp";
import { notePayload } from "../camp/model";
import type { DraftInput, ServerDraft } from "../camp/postActions";
import { createDraftStore, pickImages } from "../platform";
import { validateImages } from "../platform/files";
import type { Draft } from "./model";

type Entry = { draft: Draft; verifyAfter: number; verifyAs?: string; inline?: boolean };
type Saved = Entry & { others?: Entry[] };
interface Context {
  instant?: boolean;
  author?(id: string): User | undefined;
  openAuthor?(id: string): Promise<CampClient>;
  client(): CampClient;
  account(): Account | null;
  maxLength(): number;
  keepCw?(): boolean;
  defaultVisibility?(): Visibility;
  rememberVisibility?(value: Visibility): void;
  error(text: string): void;
  enter(): void;
  leave(): void;
  posted(note: Note): void;
  withDialog?<T>(request: Promise<T>): Promise<T>;
}

const audiences: Visibility[] = ["public", "home", "followers", "specified"];
const isDirty = (d: Draft) => !!(d.text || d.cw || d.files.length || d.poll || d.hashtags || d.quoteId);
function blank(reply?: Note, canPublic = true): Draft {
  const visibility = reply?.visibility ?? "public";
  return {
    text: "", reply: reply ?? null, files: [], cw: reply?.cw ?? null,
    visibility: reply?.channelId ? "public" : !canPublic && visibility === "public" ? "home" : visibility,
  };
}

export function postText(d: Draft): string {
  const tags = d.hashtags?.trim().split(/\s+/).filter(Boolean).map(tag => tag.startsWith("#") ? tag : "#" + tag).join(" ");
  if (!tags) return d.text;
  return d.text + (d.text && !/\s$/.test(d.text) ? " " : "") + tags;
}

export function pollError(poll: Draft["poll"]): string {
  if (!poll) return "";
  try {
    notePayload({ visibility: "home", poll });
    return "";
  } catch (error) {
    return error instanceof CampError ? error.message : "投票选项有误。";
  }
}

export function payload(d: Draft, userId: string): CreateNote {
  const original = d.reply;
  const body: CreateNote = {
    text: postText(d), cw: d.cw, visibility: d.visibility, fileIds: d.files.map(file => file.id),
    poll: d.poll,
    replyId: original?.id, renoteId: d.quote?.id ?? d.quoteId,
    channelId: d.channel?.id ?? original?.channelId,
    localOnly: d.channel || original?.channelId ? true : d.localOnly ?? original?.localOnly ?? d.quote?.localOnly,
    reactionAcceptance: d.reactionAcceptance,
  };
  if (d.visibility === "specified" && d.visibleUserIds) {
    body.visibleUserIds = d.visibleUserIds;
  } else if (original && d.visibility === "specified") {
    body.visibleUserIds = [...new Set([original.userId, ...(original.visibleUserIds ?? [])])].filter(id => id !== userId);
  }
  return body;
}

function serverPayload(d: Draft, userId: string, schedule: boolean): DraftInput {
  const body = payload(d, userId);
  return {
    text: d.text, cw: d.cw || null, visibility: d.visibility, hashtag: d.hashtags ?? "",
    localOnly: !!body.localOnly, visibleUserIds: body.visibleUserIds ?? [], fileIds: body.fileIds,
    replyId: body.replyId ?? null, renoteId: body.renoteId ?? null, channelId: body.channelId ?? null,
    reactionAcceptance: d.reactionAcceptance ?? null, poll: d.poll ?? null,
    scheduledAt: d.scheduledAt ?? null, isActuallyScheduled: schedule,
  };
}

export function restoreContent(source: Note | ServerDraft): Draft {
  const poll = source.poll;
  return {
    text: source.text ?? "", cw: source.cw ?? null, visibility: source.visibility,
    localOnly: source.localOnly, visibleUserIds: source.visibleUserIds,
    reactionAcceptance: source.reactionAcceptance, files: source.files ?? [],
    reply: source.reply ?? null, quote: source.renote ?? undefined,
    channel: source.channel ? { id: source.channel.id, name: source.channel.name } :
      source.channelId ? { id: source.channelId, name: "频道" } : undefined,
    poll: poll ? {
      choices: poll.choices.map(choice => typeof choice === "string" ? choice : choice.text),
      multiple: poll.multiple, expiresAt: poll.expiresAt ? Date.parse(poll.expiresAt) : null,
      expiredAfter: "expiredAfter" in poll ? poll.expiredAfter : null,
    } : undefined,
    ...("isActuallyScheduled" in source ? {
      serverDraftId: source.id, scheduledAt: source.scheduledAt, isActuallyScheduled: source.isActuallyScheduled,
      hashtags: source.hashtag ?? "", quoteId: source.renote ? undefined : source.renoteId ?? undefined,
    } : {}),
  };
}

export function sameSubmission(note: Note, d: Draft, userId: string, since: number): boolean {
  return note.userId === userId && Date.parse(note.createdAt) >= since - 5_000 &&
    (note.text ?? "").trim() === postText(d).trim() && (note.cw ?? "").trim() === (d.cw ?? "").trim() &&
    (note.replyId ?? null) === (d.reply?.id ?? null) && (note.renoteId ?? null) === (d.quote?.id ?? d.quoteId ?? null) &&
    (note.channelId ?? null) === (d.channel?.id ?? d.reply?.channelId ?? null) &&
    note.poll?.multiple === d.poll?.multiple &&
    JSON.stringify(note.poll?.choices.map(choice => choice.text)) === JSON.stringify(d.poll?.choices.map(choice => choice.trim())) &&
    note.visibility === d.visibility && JSON.stringify(note.fileIds ?? note.files?.map(f => f.id) ?? []) ===
      JSON.stringify(d.files.map(f => f.id));
}

type ReplySession = { note: Note; drafts: Map<string, Entry>; sync(): Promise<boolean> };

function createEditor(ctx: Context, choose: typeof pickImages, storage: typeof createDraftStore<Saved>, inline?: ReplySession) {
  const draft = signal<Draft>(blank());
  const selected = signal<User | null>(null);
  const postAccount = () => selected() ?? ctx.account()!;
  const uploading = signal(false);
  const sending = signal(false);
  const draftSaveState = signal<"idle" | "pending" | "saving" | "saved" | "error" | "full">("idle");
  const verifyAfter = signal(0);
  const verifyPost = () => verifyAfter() > 0;
  function setPostAccount(id: string) {
    if (sending() || uploading() || verifyPost()) return;
    const next = id === ctx.account()?.id ? null : ctx.author?.(id);
    if (next !== undefined) selected.set(next);
  }
  const canSend = computed(() => {
    const d = draft();
    const text = postText(d);
    return (!inline || d.reply?.id === inline.note.id) && !sending() && !uploading() && !!ctx.account() && network().online &&
      (d.scheduledAt == null || ((ctx.account()?.policies?.scheduledNoteLimit ?? 0) > 0 && d.scheduledAt > Date.now())) &&
      (verifyPost() || (text.length <= ctx.maxLength() && (!d.poll || !pollError(d.poll)) &&
        (d.visibility !== "specified" || !!(d.visibleUserIds?.length ?? d.reply?.userId)) &&
        (d.cw == null || (!!d.cw.trim() && d.cw.length <= 100)) && d.files.length <= 16 &&
        (!!text.trim() || !!d.files.length || !!d.poll || !!d.quoteId || (ctx.instant === true && !!d.quote))));
  });
  type Store = ReturnType<typeof storage>;
  type Pending = { scope: string; store: Store; saved: Saved | null; writing?: Promise<boolean> };
  // A server revocation can detach the editor before its last write finishes.
  // Retain only outstanding snapshots, including a deletion that must be retried.
  const pending = new Map<string, Pending>();
  let scope = "";
  let store: Store | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let picker: AbortController | undefined;
  let generation = 0;
  let dirty = false;
  let warned = false;
  let autosave: ReturnType<typeof setTimeout> | undefined;
  let saving: Promise<void> | undefined;
  let revision = 0;

  function flush(item: Pending, previous?: Promise<boolean>): Promise<boolean> {
    if (item.writing) return item.writing;
    const latest = () => pending.get(item.scope) === item;
    const write = async () => {
      if (previous) await previous;
      if (!latest()) return;
      if (item.saved) await item.store.save(item.saved);
      else await item.store.clear();
    };
    item.writing = write().then(() => {
      if (latest()) {
        pending.delete(item.scope);
        if (scope === item.scope) warned = false;
      }
      return true;
    }, () => {
      item.writing = undefined;
      if (latest() && scope === item.scope && !dirty && !warned) {
        ctx.error(!item.saved ? "清理本机草稿失败，请检查本机存储后重试。" :
          platform.os === "windows" ? "草稿保存失败，请检查本机存储后重试。" : "本机仅在本次运行保留草稿。");
        warned = true;
      }
      return false;
    });
    return item.writing;
  }

  // MkPostForm keys drafts by channel and target within the signed-in account.
  const drafts = inline?.drafts ?? new Map<string, Entry>();
  function draftKey(d: Draft, fixed = !!inline) {
    if (fixed && d.reply) return "detail:" + d.reply.id;
    if (d.specifiedUserId) return "specified:" + d.specifiedUserId;
    const channel = d.channel?.id ?? d.reply?.channelId;
    return (channel ? "channel:" + channel : "") +
      (d.quote ? "renote:" + d.quote.id : d.reply ? "reply:" + d.reply.id : "note");
  }
  let target = "note";
  function queue(entry: Entry | null) {
    clearTimeout(timer);
    dirty = false;
    drafts.delete(target);
    if (entry) drafts.set(target, inline ? { ...entry, inline: true } : entry);
    return syncLocal();
  }

  function syncLocal() {
    if (inline) return inline.sync();
    if (!store) return Promise.resolve(true);
    const previous = pending.get(scope)?.writing;
    const others = Array.from(drafts.values());
    const last = others.pop();
    const saved = last ? (others.length ? { ...last, others } : last) : null;
    const item = { scope, store, saved };
    pending.set(scope, item);
    return flush(item, previous);
  }

  function persist(): Promise<boolean> {
    const last = pending.get(scope);
    if (!dirty) return last ? flush(last) : Promise.resolve(true);
    const next = draft();
    return queue(isDirty(next) ? { draft: next, verifyAfter: verifyAfter(),
      verifyAs: verifyPost() ? selected()?.id : undefined } : null);
  }

  function change(d: Draft, immediate = false, notify = true) {
    draft.set(d);
    if (ctx.instant) return;
    dirty = true;
    clearTimeout(timer);
    if (immediate) void persist();
    else timer = setTimeout(persist, 300);
    if (!notify) return;
    clearTimeout(autosave);
    autosave = undefined;
    if (draftSaveState() === "full") return;
    if (verifyPost() || d.isActuallyScheduled || d.text.length < 500) {
      draftSaveState.set("idle");
      return;
    }
    draftSaveState.set("pending");
    autosave = setTimeout(() => void writeDraft(false), 3000);
  }

  function detachDraft() {
    clearTimeout(autosave);
    autosave = undefined;
    saving = undefined;
    revision++;
    draftSaveState.set("idle");
  }

  const dialog = <T>(work: Promise<T>) => ctx.withDialog ? ctx.withDialog(work) : work;
  async function writeDraft(manual: boolean) {
    const rev = revision;
    clearTimeout(autosave);
    autosave = undefined;
    while (saving && rev === revision) await saving;
    const user = ctx.account();
    if (rev !== revision || !user || sending() || verifyPost()) return;
    const current = draft();
    if (manual && !canSend()) { ctx.error("此内容无法创建草稿。"); return; }
    if (!manual && (current.isActuallyScheduled || draftSaveState() === "full" || current.text.length < 500)) return;
    const run = generation;
    const key = target;
    draftSaveState.set(manual ? "idle" : "saving");
    const request = ctx.client().postActions.save(serverPayload(current, user.id, false), current.serverDraftId);
    saving = (manual ? dialog(request) : request).then(saved => {
      if (run !== generation) return;
      if (rev === revision) {
        const latest = draft();
        if (latest.serverDraftId !== saved.id) change({ ...latest, serverDraftId: saved.id }, true, false);
        if (draftSaveState() === "saving") draftSaveState.set("saved");
      } else if (drafts.get(key)?.draft === current) {
        drafts.set(key, { ...drafts.get(key)!, draft: { ...current, serverDraftId: saved.id }, verifyAfter: 0 });
        void syncLocal();
      }
    }).catch(error => {
      if (rev !== revision) return;
      const full = error instanceof CampError && error.code === "TOO_MANY_DRAFTS";
      if (manual) ctx.error(full ? "已超过可创建的草稿数量。" :
        error instanceof CampError ? error.message : "此内容无法创建草稿。");
      else draftSaveState.set(full ? "full" : "error");
    }).finally(() => { if (rev === revision) saving = undefined; });
    await saving;
  }

  function forgetDraft(id: string) {
    if (draft().serverDraftId === id) {
      detachDraft();
      change({ ...draft(), serverDraftId: undefined }, true, false);
    } else {
      for (const [key, entry] of drafts) {
        if (entry.draft.serverDraftId === id) {
          drafts.set(key, { ...entry, draft: { ...entry.draft, serverDraftId: undefined } });
          void syncLocal();
        }
      }
      if (draftSaveState() === "full") draftSaveState.set("idle");
    }
  }

  function cancelUpload() {
    picker?.abort();
    picker = undefined;
    uploading.set(false);
  }

  function reset() {
    if (dirty) void persist();
    detachDraft();
    generation++;
    if (!inline) drafts.clear();
    target = "note";
    cancelUpload();
    warned = dirty = false;
    store = undefined;
    scope = "";
    batch(() => { draft.set(blank()); sending.set(false); selected.set(null); verifyAfter.set(0); });
  }

  function restoreReceipt(entry?: Entry) {
    const author = entry?.verifyAs ? ctx.author?.(entry.verifyAs) : null;
    selected.set(author ?? null);
    verifyAfter.set(entry?.verifyAs && !author ? 0 : entry?.verifyAfter ?? 0);
  }

  async function restore(origin: string, user: Account) {
    reset();
    const current = store = storage(origin, user.id);
    scope = JSON.stringify([new URL(origin).origin, user.id]);
    const run = generation;
    try {
      const held = pending.get(scope);
      const saved = held ? held.saved : await current.load();
      if (run !== generation || !saved) return;
      const entries = [...(saved.others ?? []), { draft: saved.draft, verifyAfter: saved.verifyAfter, verifyAs: saved.verifyAs, inline: saved.inline }];
      for (const entry of entries) {
        const d = entry.draft;
        if (typeof d?.text !== "string" || !Array.isArray(d.files) || d.files.length > 16 ||
            d.files.some(file => !file?.id || typeof file.name !== "string" || typeof file.url !== "string") ||
            !audiences.includes(d.visibility) || (d.cw != null && typeof d.cw !== "string") ||
            (d.hashtags != null && typeof d.hashtags !== "string") ||
            (d.serverDraftId != null && typeof d.serverDraftId !== "string") ||
            (d.scheduledAt != null && !Number.isSafeInteger(d.scheduledAt)) ||
            (d.visibleUserIds != null && (!Array.isArray(d.visibleUserIds) || d.visibleUserIds.some(id => typeof id !== "string"))) ||
            (d.quote && (!d.quote.id || !d.quote.user?.id)) ||
            (d.quoteId != null && (typeof d.quoteId !== "string" || !d.quoteId)) ||
            (d.channel && (!d.channel.id || typeof d.channel.name !== "string" || d.visibility !== "public")) ||
            (d.poll && (!Array.isArray(d.poll.choices) || d.poll.choices.length > 10 ||
              d.poll.choices.some(choice => typeof choice !== "string") || typeof d.poll.multiple !== "boolean"))) {
          throw new Error();
        }
      }
      for (const entry of entries) drafts.set(draftKey(entry.draft, !!entry.inline), entry);
      const active = saved.inline ? drafts.get("note") : saved;
      if (active) {
        target = draftKey(active.draft);
        batch(() => { draft.set(active.draft); restoreReceipt(active); });
      }
    } catch {
      if (run === generation) ctx.error("未能恢复本机草稿。请检查当前系统账号和数据目录。");
    }
  }

  function openDraft(base: Draft, inline = false) {
    if (sending()) return;
    if (dirty) void persist();
    if (uploading()) { if (!inline) ctx.enter(); return; }
    if (target !== draftKey(base)) detachDraft();
    target = draftKey(base);
    const held = drafts.get(target);
    batch(() => {
      draft.set(held?.draft ?? base);
      restoreReceipt(held);
      if (!inline) ctx.enter();
    });
  }

  function fresh(reply?: Note) {
    const canPublic = ctx.account()?.policies?.canPublicNote !== false;
    const next = blank(reply, canPublic);
    if (ctx.instant) next.localOnly = true;
    if (ctx.keepCw?.() === false) next.cw = null;
    const preferred = ctx.defaultVisibility?.() ?? "public";
    if (!reply?.channelId && audiences.indexOf(preferred) > audiences.indexOf(next.visibility)) {
      next.visibility = preferred;
    }
    return next;
  }

  function activateInlinePost() {
    if (inline || ctx.instant) return;
    const user = ctx.account();
    if (user) openDraft(fresh(), true);
  }

  function replyDraft(reply?: Note) {
    const next = fresh(reply);
    if (reply && next.visibility === "specified" && ctx.account()) next.visibleUserIds = payload(next, ctx.account()!.id).visibleUserIds;
    return next;
  }

  function showComposer(reply?: Note) {
    if (ctx.account()) openDraft(replyDraft(reply));
  }

  function showSpecified(user: User) {
    if (!ctx.account()) return;
    openDraft({ ...blank(), specifiedUserId: user.id, visibleUserIds: [user.id],
      visibility: "specified", text: "@" + user.username + " " });
  }

  function restorePost(next: Draft) {
    if (sending() || !ctx.account()) return;
    if (dirty) void persist();
    cancelUpload();
    detachDraft();
    target = draftKey(next);
    selected.set(null);
    verifyAfter.set(0);
    change(next, true, false);
  }

  function showReedit(note: Note) {
    if (ctx.account()?.id !== note.userId || sending()) return;
    restorePost(restoreContent(note));
    ctx.enter();
  }

  function showQuote(note: Note) {
    const user = ctx.account();
    if (!user) return;
    if (note.isHidden || note.deletedAt || (note.visibility !== "public" && note.visibility !== "home")) {
      ctx.error("该帖的可见范围不允许引用。");
      return;
    }
    const next = fresh();
    if (note.visibility === "home" && next.visibility === "public") next.visibility = "home";
    openDraft({ ...next, quote: note });
  }

  function showChannelComposer(channel: { id: string; name: string }) {
    if (ctx.account() && channel.id) openDraft({ ...blank(), channel: { id: channel.id, name: channel.name } });
  }

  // MkPostForm stores an attached link on the active draft. A quote opened
  // from the note menu has a separate draft key and a full target instead.
  async function pasteQuote(id: string, signal?: AbortSignal): Promise<boolean> {
    const rev = revision;
    const user = postAccount();
    const current = () => !signal?.aborted && rev === revision && user?.id === postAccount()?.id &&
      !!ctx.account() && !sending() && !verifyPost() && !draft().quote && !draft().quoteId;
    if (!id || !user || !current()) return false;
    let other: CampClient | undefined;
    try {
      if (user.id !== ctx.account()?.id) {
        if (!ctx.openAuthor) return false;
        other = await ctx.openAuthor(user.id);
        if (!current()) return false;
      }
      const note = await (other ?? ctx.client()).note(id, signal);
      if (!current() || note.id !== id || note.deletedAt || note.isHidden || note.visibility === "specified" ||
          (note.visibility === "followers" && note.userId !== user.id) ||
          (note.renoteId && !note.text && !note.files?.length && !note.poll && !note.cw)) return false;
      edit({ quoteId: note.id });
      return true;
    } catch {
      return false;
    } finally {
      other?.dispose();
    }
  }

  function edit(next: Partial<Draft>) {
    if (sending()) return;
    const updated = { ...draft(), ...next };
    if (verifyPost() && Object.keys(next).some(k => updated[k as keyof Draft] !== draft()[k as keyof Draft])) verifyAfter.set(0);
    change(updated);
  }

  function setVisibility(visibility: Visibility) {
    if (draft().channel || draft().reply?.channelId) return;
    const reply = draft().reply ?? draft().quote;
    if (reply && audiences.indexOf(visibility) < audiences.indexOf(reply.visibility)) {
      ctx.error(draft().quote ? "引用的可见范围不能超过原帖。" : "回复的可见范围不能超过原帖。");
      return;
    }
    if (visibility === "public" && ctx.account()?.policies?.canPublicNote === false) {
      ctx.error("当前账号暂时无法公开发帖。");
      return;
    }
    if (sending()) return;
    edit({ visibility });
    ctx.rememberVisibility?.(visibility);
  }

  function removeFile(id: string) {
    const d = draft();
    const files = d.files.filter(file => file.id !== id);
    if (files.length === d.files.length) return;
    // Inline image indices are one-based. Preserve unknown references while editing.
    const text = d.text.replace(/\$\[img (\d+)\]/g, (token, index: string) => {
      const old = d.files[Number(index) - 1];
      if (!old) return token;
      const next = files.findIndex(f => f.id === old.id);
      return next < 0 ? "" : `$[img ${next + 1}]`;
    });
    edit({ files, text });
  }

  function addDriveFiles(files: DriveFile[]) {
    if (sending() || picker || !ctx.account() || verifyPost()) return;
    const current = draft();
    const ids = new Set(current.files.map(file => file.id));
    const added = files.filter(file => {
      if (!file.id || !file.type.startsWith("image/") || ids.has(file.id)) return false;
      ids.add(file.id);
      return true;
    });
    if (ids.size > 16) { ctx.error("每条帖子最多可以添加 16 张图片。"); return; }
    if (added.length) change({ ...current, files: [...current.files, ...added] }, true);
  }

  async function attach(pasted?: File[]) {
    if (sending() || picker || !ctx.account() || verifyPost()) return;
    if (!network().online) { ctx.error("当前离线，请联网后再上传图片。"); return; }
    const limit = 16 - draft().files.length;
    if (limit <= 0) { ctx.error("每条帖子最多可以添加 16 张图片。"); return; }
    const control = picker = new AbortController();
    uploading.set(true);
    try {
      const files = pasted ? await validateImages(pasted, limit) : await choose(limit);
      for (const image of files) {
        if (control.signal.aborted) return;
        const file = await ctx.client().upload(image, control.signal);
        if (control.signal.aborted) return;
        const d = draft();
        if (!d.files.some(f => f.id === file.id)) change({ ...d, files: [...d.files, file] }, true);
      }
    } catch (e) {
      if (!control.signal.aborted) ctx.error(e instanceof CampError || (e instanceof Error && /^请|^单张|^最多/.test(e.message))
        ? e.message : "图片上传失败，已保留草稿，请重试。");
    } finally {
      if (picker === control) cancelUpload();
    }
  }

  async function send(onSent?: () => Promise<void>) {
    const user = postAccount();
    if (!user || !canSend()) return;
    const run = generation;
    let other: CampClient | undefined;
    sending.set(true);
    clearTimeout(autosave);
    autosave = undefined;
    try {
      if (saving) await saving;
      if (run !== generation) return;
      const d = draft();
      if (user.id !== ctx.account()?.id) {
        if (!ctx.openAuthor) throw new CampError("SESSION_REVOKED");
        other = await ctx.openAuthor(user.id);
        if (run !== generation) return;
      }
      const api = other ?? ctx.client();
      let posted: Note | undefined;
      if (d.scheduledAt != null) {
        await dialog(api.postActions.save(serverPayload(d, user.id, true), other ? undefined : d.serverDraftId));
      } else if (!verifyPost()) {
        const since = Date.now();
        try {
          posted = await api.createNote(payload(d, user.id));
        } catch (cause) {
          if (run !== generation) return;
          if (!(cause instanceof CampError) || cause.code !== "SUBMISSION_UNKNOWN") throw cause;
          verifyAfter.set(since);
          change(d, true);
        }
      }
      if (run !== generation) return;
      if (!posted && d.scheduledAt == null) {
        // A lost receipt only permits a read. Never replay the write on recovery.
        if (!network().online) throw new CampError("NETWORK");
        const recent = await api.userNotes(user.id, { limit: 50 });
        if (run !== generation) return;
        posted = recent.find(note => sameSubmission(note, d, user.id, verifyAfter()));
        if (!posted) {
          verifyAfter.set(0);
          change(d, true);
          ctx.error("发送失败");
          return;
        }
      }
      // The server has accepted this note. A cancelled transition must never
      // put the same draft back in the retry path.
      if (posted && d.serverDraftId) void ctx.client().postActions.removeDraft(d.serverDraftId).catch(() => {});
      detachDraft();
      verifyAfter.set(0);
      void queue(null);
      if (typeof onSent === "function") await Promise.resolve().then(onSent).catch(() => {});
      if (run !== generation) return;
      selected.set(null);
      draft.set(replyDraft(inline?.note));
      ctx.leave();
      if (posted) ctx.posted(posted);
    } catch (e) {
      if (run !== generation) return;
      void persist();
      ctx.error(e instanceof CampError ? e.message : "发送失败");
    } finally {
      other?.dispose();
      if (run === generation) sending.set(false);
    }
  }

  function discard() {
    if (sending()) return;
    detachDraft();
    cancelUpload();
    verifyAfter.set(0);
    selected.set(null);
    change(replyDraft(inline?.note), true);
    ctx.leave();
  }

  async function beforeClose(quitting: boolean) {
    if (sending() || uploading()) {
      ctx.error(sending() ? "请等待发送完成后退出。" : "请先完成或取消图片上传。");
      return false;
    }
    // A second edit can arrive while DPAPI or the keyring is writing the
    // first snapshot. Restart only after the most recent snapshot completes.
    const run = generation;
    for (;;) {
      const current = draft();
      const active = persist();
      const detached = quitting ? [...pending.values()].filter(item => item.scope !== scope) : [];
      const [ok, ...others] = await Promise.all([active, ...detached.map(item => flush(item))]);
      if (run !== generation || sending() || uploading()) return false;
      if (current !== draft()) continue;
      if (!ok) {
        if (isDirty(current)) {
          ctx.enter();
          ctx.error("草稿尚未保存。请重试，或复制内容后丢弃草稿再退出。");
        } else ctx.error("清理本机草稿失败，请检查本机存储后重试。");
        return false;
      }
      if (others.includes(false)) {
        ctx.error("本机仍有未保存的更改，请检查本机存储后重试。");
        return false;
      }
      return true;
    }
  }

  return {
    drafts, syncLocal,
    reset, restore, beforeQuit: () => beforeClose(true), beforeLogout: () => beforeClose(false),
    persist: () => {
      if (autosave != null) void writeDraft(false);
      return persist();
    },
    actions: {
      draft, uploading, sending, canSend, verifyPost, postAccount, setPostAccount, showComposer, showQuote, showChannelComposer, send, discard,
      showReedit, showSpecified, activateInlinePost, restorePost, pasteQuote, removePastedQuote: () => edit({ quoteId: undefined }),
      draftSaveState, saveDraft: () => writeDraft(true), forgetDraft,
      setSchedule: (scheduledAt: number | null) => edit({ scheduledAt }),
      setVisibleUserIds: (ids: string[]) => edit({ visibleUserIds: [...new Set(ids)] }),
      setReactionAcceptance: (reactionAcceptance: string | null) => edit({ reactionAcceptance }),
      setText: (text: string) => edit({ text }), setCw: (cw: string | null) => edit({ cw }), setVisibility,
      setPoll: (poll: Draft["poll"]) => edit({ poll }),
      setHashtags: (hashtags: string) => edit({ hashtags }),
      pickImages: () => attach(), attachFiles: (files: File[]) => attach(files), cancelUpload,
      browseDrive: (page?: Page) => ctx.client().driveFiles(page), addDriveFiles, removeFile,
    },
  };
}

// A detail page can stay mounted underneath a modal and alongside a post
// widget. Only the account's ordered persistence queue is shared across them.
export function createComposer(ctx: Context, choose = pickImages, storage = createDraftStore<Saved>) {
  const main = createEditor(ctx, choose, storage);
  const replies = new Map<string, { editor: ReturnType<typeof createEditor>; owners: number }>();
  function inlineReply(note: Note) {
    const id = note.id;
    let entry = replies.get(id);
    if (!entry) {
      const editor = createEditor({ ...ctx, enter() {}, leave() {} }, choose, storage, {
        note, drafts: main.drafts, sync: main.syncLocal,
      });
      editor.actions.showComposer(note);
      entry = { editor, owners: 0 };
      replies.set(id, entry);
    }
    const current = entry;
    const { editor } = current;
    current.owners++;
    let released = false;
    function collect() {
      if (!current.owners && !editor.actions.sending() && replies.get(id) === current) {
        replies.delete(id);
        editor.reset();
      }
    }
    return {
      ...editor.actions,
      async send(onSent?: () => Promise<void>) {
        if (released || replies.get(id) !== current) return;
        try { await editor.actions.send(onSent); } finally { collect(); }
      },
      restorePost(next: Draft) {
        if (next.reply?.id === note.id) editor.actions.restorePost(next);
        else if (!main.actions.sending() && !main.actions.uploading()) {
          main.actions.restorePost(next);
          ctx.enter();
        }
      },
      release() {
        if (released) return;
        released = true;
        current.owners--;
        collect();
      },
    };
  }
  function reset() {
    for (const { editor } of replies.values()) editor.reset();
    replies.clear();
    main.reset();
  }
  async function beforeClose(key: "beforeQuit" | "beforeLogout") {
    for (const { editor } of replies.values()) if (!await editor[key]()) return false;
    return main[key]();
  }
  return {
    reset, restore: main.restore, beforeQuit: () => beforeClose("beforeQuit"), beforeLogout: () => beforeClose("beforeLogout"),
    persist() {
      const saves = Array.from(replies.values(), ({ editor }) => editor.persist());
      if (!saves.length) return main.persist();
      return Promise.all([...saves, main.persist()]).then(results => results.every(Boolean));
    },
    actions: { ...main.actions, inlineReply },
  };
}
