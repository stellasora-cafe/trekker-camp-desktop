// SPDX-License-Identifier: Apache-2.0

import { appInfo, batch, effect, lifecycle, signal, Storage, setColorScheme, untracked, wakeCount, WebView } from "nsh";
import { runningPackage, shellInfo } from "nsh/updater";
import icon from "../../assets/app-icon-512-v1.png";
import { CampError, createCampClient, type Account, type CampClient, type ConnectionState, type Note } from "../camp";
import { createDesktopPreferences, defaultWidgets, type DesktopWidget, installDesktop, openExternal, requestNotifications } from "../platform";
import { createComposer } from "./composer";
import { createAccounts, newProfile } from "./accounts";
import type { WidgetOptions } from "../platform/widgets";
import { interfaceSettings } from "./interface";
import { PhoenixProfiles } from "phoenix-native";
import { installProfileBackup } from "./preferenceProfiles";
import { createInbox } from "./inbox";
import { createSoundEngine } from "../platform/sound";
import type { AppModel, Auth, DetailTab, PageName } from "./model";
import { createReading } from "./reading";
import { CAMP, createResources, LOCAL } from "./resources";
import { createEmojiMute } from "../ui/emojiMute";
import { clearMedia, setMediaBackground } from "../ui/media";
import { createUpdates } from "./updates";
import { WINDOWS } from "./window";
import { webTitle } from "./web";

const name = "phoenix.site";
const get = (key: string) => Storage.getItem(key).catch(() => null);
const save = (key: string, value: string) => Storage.setItem(key, value).catch(() => {});

export function createApplication(pageTitle: (path: string) => string | undefined) {
  const build = appInfo();
  const shellVersion = shellInfo().version || build.version || "0.1.0";
  const front = runningPackage();
  const origin = signal(build.development ? LOCAL : CAMP);
  const page = signal<PageName>("timeline");
  const pageRevision = signal(0);
  const account = signal<Account | null>(null);
  const addingAccount = signal(false);
  let directory = createAccounts(origin());
  let directorySite = "";
  let addition: CampClient | undefined;
  let changingAccount = false;
  const auth = signal<Auth>("restoring");
  const connection = signal<ConnectionState>("offline");
  const unavailable = signal(false);
  const persistent = signal(false);
  const trayHidden = signal(false);
  const closeToTray = signal(false);
  const notificationsEnabled = signal(false);
  const emojiMute = createEmojiMute(savePreferences);
  const ui = signal(interfaceSettings());
  effect(() => setColorScheme(ui().scheme));
  const widgets = signal<DesktopWidget[]>([...defaultWidgets]);
  const widgetOptions = signal<WidgetOptions>({});
  const driveListeners = new Set<Parameters<AppModel["watchDriveFileCreated"]>[0]>();
  const error = signal("");
  const message = signal("");
  const editorIssue = signal("");
  const waiting = signal<"pending" | "success" | null>(null);
  let dialogId = 0;
  let dialogTimer: ReturnType<typeof setTimeout> | undefined;
  const resources = createResources();
  const history: { page: PageName; id: string; path: string; tab: DetailTab }[] = [];
  const postListeners = new Set<(note: Note) => void>();
  const browsePath = signal("");
  const roomsRevision = signal(0);
  const listeners = new Set<Parameters<AppModel["watchNotes"]>[0]>();
  let version = 0;
  let client: CampClient;
  let release: (() => void) | undefined;
  let toast: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  let ready = false;
  let cancellingLogin = false;
  let notification = "";
  let hidden = false;
  let refreshOnReturn = false;
  const sound = createSoundEngine({
    settings: () => ui().sounds, asset: resources.asset, hidden: () => hidden,
    file: id => client.rooms.file(id, account()!.id),
  });
  let preferences: ReturnType<typeof createDesktopPreferences> | undefined;

  function savePreferences() {
    const target = preferences;
    void target?.save({
      closeToTray: closeToTray(), notificationsEnabled: notificationsEnabled(),
      mutingEmojis: emojiMute.values(), widgets: widgets(), widgetOptions: widgetOptions(), ui: ui(),
    }).catch(() => {
      if (target === preferences) error.set("保存桌面设置失败，请检查应用数据目录。");
    });
  }

  function closeWaiting() {
    ++dialogId;
    clearTimeout(dialogTimer);
    waiting.set(null);
  }
  async function withDialog<T>(request: Promise<T>): Promise<T> {
    clearTimeout(dialogTimer);
    const id = ++dialogId;
    waiting.set("pending");
    try {
      const value = await request;
      if (id === dialogId) {
        waiting.set("success");
        dialogTimer = setTimeout(closeWaiting, 1000);
      }
      return value;
    } catch (cause) {
      if (id === dialogId) closeWaiting();
      throw cause;
    }
  }
  function info(text: string) {
    clearTimeout(toast);
    message.set(text);
    toast = setTimeout(() => message.set(""), 4_300);
  }
  function dismiss() {
    clearTimeout(toast);
    editorIssue.set("");
    error.set("");
    message.set("");
  }
  function fail(cause: unknown) {
    if (cause instanceof CampError && cause.code === "CANCELLED") return;
    if (account() && unavailable() && cause instanceof CampError &&
        (cause.code === "NETWORK" || cause.code === "TIMEOUT")) return;
    error.set(cause instanceof CampError ? cause.message : "营地暂时没有响应，请稍后重试。");
  }
  function enter(next: PageName, path = "", replace = false) {
    if (!account()) return;
    if (next === "timeline") history.length = 0;
    else if (!replace && (next !== page() || next === "detail" || ((next === "browse" || next === "web") && path !== browsePath()))) {
      history.push({ page: page(), id: reading.detailId(), path: browsePath(), tab: reading.actions.detailTab() });
      if (history.length > WINDOWS.history) history.shift();
    }
    batch(() => {
      // Keep only the originating list mounted behind a note or editor.
      if (next !== "detail" && next !== "compose") {
        browsePath.set(path);
        reading.closeDetail();
      }
      if (next !== "compose") editorIssue.set("");
      page.set(next);
    });
  }
  function back() {
    if (page() === "compose") {
      editorIssue.set("");
      void composer.persist();
    }
    const previous = history.pop();
    batch(() => {
      browsePath.set(previous?.path ?? "");
      page.set(previous?.page ?? "timeline");
    });
    if (previous?.page === "detail") {
      if (previous.id !== reading.detailId()) void reading.openDetail(previous.id, previous.tab);
    } else if (previous?.page !== "compose") reading.closeDetail();
  }

  const inbox = createInbox({
    client: () => client, account, fail, enabled: notificationsEnabled, withDialog,
    grouped: () => ui().useGroupedNotifications,
    playNotification: () => sound.play("notification"),
    open: () => enter("notifications"), detail: id => reading.actions.showDetail(id),
  });
  const reading = createReading({
    client: () => client, page, account, enter, fail, info, connect,
    timelineFilter: () => ui().timelineFilter, initialTimeline: () => ui().timelineSource,
    playReaction: () => sound.play("reaction"),
    playNote(note) {
      if (!account() || page() !== "timeline" || (ui().ui === "deck" && !ui().columns.some(col => col.type === "main"))) return;
      sound.play(note.user.id === account()?.id ? "noteMy" : "note");
    },
    saveTimeline(feed) {
      ui.update(value => ({ ...value, timelineSource: feed }));
      savePreferences();
    },
    updateRelated(map) {
      inbox.updateRelated(map);
      for (const apply of listeners) apply(map);
    },
  });
  async function openAuthor(id: string) {
    const slot = directory.profile(id);
    if (!slot) throw new CampError("SESSION_REVOKED");
    const run = version;
    const candidate = session(origin(), slot);
    try {
      await candidate.handshake();
      const user = await candidate.restore();
      if (disposed || run !== version) throw new CampError("CANCELLED");
      if (!user || user.id !== id || slot !== directory.profile(id)) throw new CampError("SESSION_REVOKED");
      return { candidate, user, slot };
    } catch (cause) {
      candidate.dispose();
      throw cause;
    }
  }

  const composerContext: Parameters<typeof createComposer>[0] = {
    client: () => client, account, withDialog,
    author: id => directory.accounts().find(user => user.id === id),
    openAuthor: async id => (await openAuthor(id)).candidate,
    keepCw: () => ui().keepCw,
    defaultVisibility: () => ui().rememberNoteVisibility ? ui().lastVisibility : ui().defaultNoteVisibility,
    rememberVisibility(value) {
      if (ui().rememberNoteVisibility && ui().lastVisibility !== value) {
        ui.update(current => ({ ...current, lastVisibility: value }));
        savePreferences();
      }
    },
    posted(note) {
      // A different author can see private notes the active timeline cannot.
      if (note.userId !== account()?.id) return;
      reading.posted(note);
      const run = version;
      queueMicrotask(() => {
        if (!disposed && run === version) for (const receive of postListeners) receive(note);
      });
    },
    error(text) { if (page() === "compose") editorIssue.set(text); else error.set(text); },
    maxLength: () => resources.site().maxNoteTextLength,
    enter: () => enter("compose"), leave: () => { if (page() === "compose") back(); },
  };
  const composer = createComposer(composerContext);
  function instantComposer(onPosted: (note: Note) => void) {
    return createComposer({
      ...composerContext, instant: true,
      enter() {}, leave() {}, rememberVisibility: undefined,
      posted(note) { composerContext.posted(note); onPosted(note); },
    });
  }
  async function beforeQuit() {
    if (addition) await cancelAddAccount();
    if (auth() === "waiting" || cancellingLogin) {
      info(cancellingLogin ? "正在清理已取消的登录，请稍后重试。" : "请先完成或取消浏览器授权，再退出或重启。");
      return false;
    }
    return composer.beforeQuit();
  }
  const desktop = installDesktop({
    closeToTray, beforeQuit, icon, onHiddenChange: trayHidden.set,
    onNotification: id => {
      if (account()) inbox.press(id);
      else if (auth() === "restoring") notification = id;
    },
  });
  const updates = createUpdates(beforeQuit);

  effect(() => {
    if (auth() !== "guest") return;
    const allowed = resources.site().showTimelineForVisitor;
    untracked(() => reading.setGuestFeed(allowed));
  });

  function connect(feed = true) {
    release?.();
    const run = version;
    const active = () => run === version && auth() !== "incompatible";
    release = client.subscribe(feed ? reading.actions.timeline() : null, {
      onState: state => { if (active()) connection.set(state); },
      onResources: update => {
        if (!active()) return;
        if (hidden) refreshOnReturn = true;
        else void resources.update(update);
      },
      onNote: note => { if (active()) reading.live(note); },
      onAccount: me => {
        if (!active() || me.id !== account()?.id) return;
        account.set(me);
        inbox.accountChanged(me);
      },
      onReadAll: () => { if (active()) inbox.read(); },
      onDriveFileCreated: file => {
        if (active()) for (const receive of driveListeners) receive(file);
      },
      onRoomsChanged(newMessage) {
        if (!active()) return;
        if (newMessage) sound.play("chatMessage");
        if (!hidden) roomsRevision.update(n => n + 1);
      },
      onNotification: item => { if (active()) inbox.live(item); },
      onReconnect: () => {
        if (!active()) return;
        if (hidden) refreshOnReturn = true;
        else resume();
      },
    }, ui().timelineFilter);
  }

  function resume() {
    if (disposed || !ready || !(auth() === "guest" || auth() === "signedIn")) return;
    void resources.refresh().catch(() => {});
    void reading.catchUp();
    void inbox.catchUp();
    if (account()) roomsRevision.update(n => n + 1);
  }

  let lastWake = wakeCount();
  effect(() => {
    const offscreen = lifecycle() === "background" || trayHidden();
    const woke = wakeCount() !== lastWake;
    lastWake = wakeCount();
    untracked(() => {
      if (disposed) return;
      hidden = offscreen;
      if (hidden && ui().sounds.useSoundOnlyWhenActive) sound.reset();
      setMediaBackground(offscreen);
      if (offscreen) {
        refreshOnReturn = true;
        void composer.persist();
      } else if (refreshOnReturn || woke) {
        refreshOnReturn = false;
        resume();
      }
    });
  });

  function clear(next: Auth) {
    version++;
    if (addition) void cancelAddAccount();
    sound.reset();
    release?.();
    release = undefined;
    history.length = 0;
    closeWaiting();
    listeners.clear();
    postListeners.clear();
    driveListeners.clear();
    preferences = undefined;
    // Detach active native image sources while their views are still mounted.
    setMediaBackground(true);
    batch(() => {
      closeToTray.set(false);
      notificationsEnabled.set(false);
      emojiMute.restore([]);
      widgets.set([...defaultWidgets]);
      widgetOptions.set({});
      ui.set(interfaceSettings());
      composer.reset();
      reading.reset();
      inbox.reset();
      browsePath.set("");
      roomsRevision.set(0);
      page.set("timeline");
      account.set(null);
      auth.set(next);
      persistent.set(false);
      connection.set("offline");
      unavailable.set(false);
      dismiss();
    });
    clearMedia();
    setMediaBackground(hidden);
  }

  async function show(user: Account | null) {
    const run = version;
    const prefs = createDesktopPreferences(client.origin, user?.id ?? null);
    const [settings] = await Promise.all([prefs.load(), user ? composer.restore(client.origin, user) : undefined]);
    if (run !== version) return;
    preferences = prefs;
    batch(() => {
      emojiMute.restore(settings.mutingEmojis);
      widgets.set(settings.widgets);
      widgetOptions.set(settings.widgetOptions ?? {});
      ui.set(settings.ui ?? interfaceSettings());
      closeToTray.set(settings.closeToTray);
      notificationsEnabled.set(!!user && settings.notificationsEnabled);
      account.set(user);
      auth.set(user ? "signedIn" : "guest");
      persistent.set(client.persistent && !directory.transient(directory.selected()));
      if (user) inbox.accountChanged(user);
    });
    const metadata = resources.start(client).catch(() => {});
    // Guest timelines are optional. Wait for the site's public policy before
    // the first HTTP page or websocket subscription, even on a cold start.
    if (!user) await metadata;
    if (run !== version) return;
    void reading.start(!!user || resources.site().showTimelineForVisitor).catch(fail);
    if (user) {
      await inbox.load();
      if (run === version && notification) inbox.press(notification);
    }
    if (run === version) notification = "";
  }

  function session(site: string, profile: string) {
    const next = createCampClient({
      origin: site, version: shellVersion, vault: directory.vault(profile), openBrowser: openExternal,
      onAvailability(available) {
        if (next === client && !disposed) unavailable.set(!available);
      },
      onUpdateRequired() {
        if (next !== client || disposed) return;
        clear("incompatible");
        ready = false;
        fail(new CampError("CLIENT_UPDATE_REQUIRED"));
      },
      onPersistenceError(problem) {
        if (client !== next || disposed) return;
        if (problem.code !== "VAULT_SAVE_FAILED") fail(problem);
      },
      onRevoked() {
        if (next !== client || disposed) return;
        clear("guest");
        fail(new CampError("SESSION_REVOKED"));
        void show(null);
      },
    });
    return next;
  }

  async function remember(profile: string, user: Account, select: boolean) {
    const run = version;
    try { await directory.remember(profile, user, select); }
    catch { if (run === version && !disposed) fail(new CampError("VAULT_SAVE_FAILED")); }
  }

  async function start(site: string) {
    if (disposed) return;
    if (client) client.dispose();
    clear("restoring");
    ready = false;
    const run = version;
    origin.set(site);
    if (directorySite !== site) {
      directory.dispose();
      directory = createAccounts(site);
      directorySite = site;
      try { await directory.load(); }
      catch { if (run === version) fail(new CampError("VAULT_READ_FAILED")); }
      if (run !== version) return;
    }
    const next = session(site, directory.selected());
    client = next;
    try {
      await next.handshake();
      if (run !== version) return;
      ready = true;
      const user = await next.restore();
      if (run === version && user) await remember(directory.selected(), user, true);
      if (run === version) await show(user);
    } catch (cause) {
      if (run !== version) return;
      auth.set("guest");
      fail(cause);
    }
  }

  async function login() {
    if (auth() !== "guest") return;
    clear("waiting");
    const run = version;
    try {
      if (!ready) await client.handshake();
      if (run !== version) return;
      ready = true;
      const user = await client.login();
      if (run !== version) return;
      auth.set("restoring");
      await remember(directory.selected(), user, true);
      if (run === version) await show(user);
    } catch (cause) {
      if (run !== version) return;
      fail(cause);
      if (ready) void show(null);
      else auth.set("guest");
    }
  }
  async function cancelLogin() {
    if (auth() !== "waiting") return;
    cancellingLogin = true;
    const cleanup = client.cancelLogin();
    clear("restoring");
    const run = version;
    try { await cleanup; } finally { cancellingLogin = false; }
    if (run !== version) return;
    if (ready) await show(null);
    else auth.set("guest");
  }
  async function addAccount() {
    if (!account() || addition || changingAccount || disposed) return;
    const run = version;
    const book = directory;
    const slot = newProfile();
    const candidate = session(origin(), slot);
    addition = candidate;
    addingAccount.set(true);
    try {
      await candidate.handshake();
      if (addition !== candidate) return;
      const user = await candidate.login();
      if (addition !== candidate || run !== version) {
        await book.vault(slot).clear().catch(() => {});
        return;
      }
      addition = undefined;
      addingAccount.set(false);
      if (book.profile(user.id)) {
        await book.vault(slot).clear().catch(() => {});
      } else {
        await remember(slot, user, false);
      }
      if (run === version) await withDialog(Promise.resolve());
    } catch (cause) {
      if (run === version && addition === candidate) fail(cause);
    } finally {
      if (addition === candidate) {
        addition = undefined;
        addingAccount.set(false);
      }
      candidate.dispose();
    }
  }

  async function cancelAddAccount() {
    const candidate = addition;
    if (!candidate) return;
    addition = undefined;
    addingAccount.set(false);
    try { await candidate.cancelLogin(); } finally { candidate.dispose(); }
  }

  async function switchAccount(id: string) {
    const slot = directory.profile(id);
    if (!slot || !account() || addition || changingAccount || disposed) return;
    if (id === account()?.id) { enter("timeline"); return; }
    const run = version;
    changingAccount = true;
    let candidate: CampClient | undefined;
    try {
      const verified = await openAuthor(id);
      candidate = verified.candidate;
      const user = verified.user;
      if (!await composer.beforeLogout() || run !== version) return;
      const previous = client;
      clear("restoring");
      previous.dispose();
      client = candidate;
      const switched = version;
      await remember(slot, user, true);
      if (switched === version) await show(user);
    } catch (cause) {
      if (run === version || candidate === client) fail(cause);
    } finally {
      if (candidate !== client) candidate?.dispose();
      changingAccount = false;
    }
  }

  async function removeAccount(id: string) {
    const slot = directory.profile(id);
    if (!slot || !account() || addition || changingAccount || disposed) return;
    const run = version;
    changingAccount = true;
    try {
      await directory.vault(slot).clear();
      if (run === version && id === account()?.id) persistent.set(false);
    } catch {
      if (run === version) fail(new CampError("VAULT_CLEAR_FAILED"));
    } finally {
      changingAccount = false;
    }
  }

  async function logout() {
    if (!account() || !(await composer.beforeLogout()) || !account()) return;
    clear("restoring");
    const run = version;
    const { revoked } = await client.logout();
    if (run !== version) return;
    if (!revoked) error.set("已在本机退出。请联网后在登录设备中确认撤销这次授权。");
    await show(null);
  }

  let reconnecting = false;
  async function reconnect() {
    if (reconnecting || disposed || !client) return;
    if (!ready) { retry(); return; }
    reconnecting = true;
    const run = version;
    try {
      await client.site();
      if (run === version) resume();
    } catch {
      // The status bar follows the API connection until a request succeeds.
    } finally {
      reconnecting = false;
    }
  }

  function retry() {
    dismiss();
    if (auth() === "waiting" || auth() === "restoring") return;
    if (!account()) { void start(origin()); return; }
    if (page() === "detail") void reading.openDetail(reading.detailId());
    else if (page() === "notifications") void inbox.load();
    else if (page() === "timeline") void reading.actions.refresh();
    else if (page() === "compose") void composer.persist();
  }
  function switchSite() {
    if (account() || auth() === "restoring") return;
    const target = origin() === CAMP ? LOCAL : CAMP;
    void save(name, target);
    void start(target);
  }
  async function setNotifications(value: boolean) {
    const run = version;
    if (value && !(await requestNotifications().catch(() => false))) {
      error.set("系统未允许通知，请检查系统通知设置。");
      return;
    }
    if (run !== version) return;
    notificationsEnabled.set(value);
    savePreferences();
  }
  function link(url: string) {
    try {
      const href = new URL(url, origin()).href;
      void openExternal(href).catch(() => fail(new CampError("BROWSER_FAILED")));
    } catch { error.set("链接地址无效。"); }
  }

  async function openWeb(target: string) {
    const url = URL.parse(target, origin());
    if (!url || url.username || url.password) return error.set("链接地址无效。");
    const path = url.pathname + url.search + url.hash;
    if (!account() || url.origin !== origin() || !webTitle(path)) return link(url.href);
    const run = version;
    const current = page();
    const from = browsePath();
    const embedded = await WebView.available().catch(() => false);
    if (disposed || run !== version || page() !== current || browsePath() !== from) return;
    if (embedded) enter("web", path);
    else link(url.href);
  }

  function openPage(target: string, replace = false) {
    const url = URL.parse(target, origin());
    if (!url || url.username || url.password) return error.set("链接地址无效。");
    if (!account() || url.origin !== origin()) return link(url.href);
    const note = /^\/notes\/([a-zA-Z0-9_-]+)(?:\/(replies|renotes|reactions))?\/?$/.exec(url.pathname);
    if (note && replace) {
      batch(() => {
        browsePath.set("");
        enter("detail", "", true);
        void reading.openDetail(note[1], (note[2] as DetailTab | undefined) ?? "replies");
      });
      return;
    }
    if (note) return reading.actions.showDetail(note[1], note[2] as DetailTab | undefined);
    const route = url.pathname.replace(/\/$/, "");
    const path = route + url.search + (["/explore", "/about", "/about-camp", "/about-misskey"].includes(route) ? url.hash : "");
    if (path === "/notifications" || path === "/my/notifications") return inbox.actions.showNotifications();
    if (path === "/settings") return enter("settings");
    if (path === "" || path === "/timeline") return enter("timeline");
    if (pageTitle(path)) return enter("browse", path, replace);
    if (webTitle(path)) return void openWeb(url.href);
    link(url.href);
  }

  const model: AppModel = {
    openPage, replacePage: path => openPage(path, true), instantComposer, openWeb, browsePath, roomsRevision,
    unavailable, reconnect, inform: info, withDialog, waiting, closeWaiting,
    extensionInstaller: () => client.extensionInstaller,
    administration: () => client.administration,
    instance: () => client.instance,
    accountSettings: () => client.accountSettings, postActions: () => client.postActions,
    async refreshAccount() {
      const user = account()?.id;
      if (!user) return;
      const run = version;
      const current = await client.me();
      if (run !== version || current.id !== user || user !== account()?.id) return;
      account.set(current);
      inbox.accountChanged(current);
    },
    removeNote(id) {
      const viewing = page() === "detail" && reading.detailId() === id;
      reading.removeNote(id);
      if (viewing) back();
    },
    discovery: () => client.discovery, collections: () => client.collections, rooms: () => client.rooms,
    loadTimeline: (feed, page) => client.timeline(feed, page),
    watchFeed: (kind, id, receive) => client.watchFeed(kind, id, receive),
    watchQueueStats: receive => client.watchQueueStats(receive),
    watchServerStats: (receive, history) => client.watchServerStats(receive, history),
    watchPosted(receive) {
      postListeners.add(receive);
      return () => { postListeners.delete(receive); };
    },
    watchNotes(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    ui, setUi(patch) {
      const regroup = patch.useGroupedNotifications != null && patch.useGroupedNotifications !== ui().useGroupedNotifications;
      ui.update(value => ({ ...value, ...patch }));
      if (regroup) void inbox.regroup();
      if (patch.timelineFilter) reading.filterChanged();
      if (patch.sounds) sound.reset();
      savePreferences();
    },
    reload(clearCache = false) {
      if (clearCache) clearMedia();
      void resources.refresh().catch(fail);
      if (page() === "browse" || page() === "web" || page() === "settings" ||
          (page() === "timeline" && ui().ui === "deck")) pageRevision.update(value => value + 1);
      else retry();
    },
    sound, paletteRegistry: () => client.paletteRegistry,
    preferenceProfiles: () => client.preferenceProfiles,
    registry: () => client.registry,
    share: () => client.share,
    exportPreferences: (fileName, contents) => PhoenixProfiles.save(fileName, contents),
    widgetData: () => client.widgets, widgetOptions,
    setWidgetOptions(value) { widgetOptions.set(value); savePreferences(); },
    watchDriveFileCreated(receive) {
      driveListeners.add(receive);
      return () => { driveListeners.delete(receive); };
    },
    widgets, setWidgets(items) { widgets.set(items); savePreferences(); },
    emojiMute, auth, account, persistent, login, cancelLogin, logout, switchSite, origin, connection,
    accounts: () => directory.accounts(), addingAccount, addAccount, cancelAddAccount, switchAccount, removeAccount,
    async reopenAddAccount() {
      const candidate = addition;
      if (candidate && !await candidate.reopenLogin() && addition === candidate) fail(new CampError("BROWSER_FAILED"));
    },
    reopenLogin: async () => {
      if (auth() === "waiting" && !await client.reopenLogin()) fail(new CampError("BROWSER_FAILED"));
    },
    page, pageRevision, back, showSettings: () => enter("settings"), openExternal: link, loadTrends: () => client.trends(),
    loadVisitors: () => client.visitors(),
    watchPreview: (href, receive) => client.watchPreview(href, receive),
    site: resources.site, refreshSite: resources.refreshSite, asset: resources.asset, fontFamily: resources.fontFamily,
    error: () => page() === "compose" ? editorIssue() : error(), message, dismiss, retry,
    ...reading.actions, ...composer.actions, ...inbox.actions,
    send(onSent) { editorIssue.set(""); void composer.actions.send(onSent); },
    searchLocalUsers: query => client.searchLocalUsers(query), listEmojis: () => client.listEmojis(),
    closeToTray, setCloseToTray(value) {
      closeToTray.set(value);
      savePreferences();
    },
    notificationsEnabled, setNotifications,
    version: () => (front?.version || build.version || shellVersion) + " (" + (front?.build ?? build.build ?? 1) + ")",
    update: updates.update, checkUpdate: () => void updates.check(origin()), applyUpdate: updates.applyUpdate,
    quit: desktop.quit,
  };

  const stopBackup = installProfileBackup(model);
  void get(name).then(site => {
    if (disposed) return;
    void start(site === LOCAL || site === CAMP ? site : origin());
  });
  const check = () => { if (!disposed && !hidden && ready) void updates.check(origin(), true); };
  const initialCheck = setTimeout(check, 15_000);
  const period = setInterval(check, 30 * 60_000);
  const poll = setInterval(() => {
    if (!disposed && !hidden && ready && (auth() === "guest" || account())) void resources.refresh().catch(() => {});
  }, 5 * 60_000);

  function dispose() {
    disposed = true;
    stopBackup();
    version++;
    clearTimeout(toast);
    closeWaiting();
    clearTimeout(initialCheck);
    clearInterval(poll);
    clearInterval(period);
    sound.reset();
    composer.reset();
    release?.();
    if (addition) void cancelAddAccount();
    directory.dispose();
    client?.dispose();
    desktop.dispose();
    setMediaBackground(true);
    clearMedia();
  }
  return { model, close: desktop.close, dispose };
}
