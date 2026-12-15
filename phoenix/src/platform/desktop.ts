// SPDX-License-Identifier: Apache-2.0

import { Notifications, Storage, type ImageAsset, type ShowNotificationOptions } from "nsh";
import { defaultWidgets, widgetOptions, widgetOrder, type DesktopWidget, type WidgetOptions } from "./widgets";
import { interfaceSettings, type InterfaceSettings } from "../app/interface";
import { Application, Tray, Window, isAvailable } from "nsh/desktop";

export interface DesktopOptions {
  closeToTray: () => boolean;
  beforeQuit: () => Promise<boolean>;
  onNotification: (id: string) => void;
  onHiddenChange?: (hidden: boolean) => void;
  icon?: ImageAsset | string;
}

export { defaultWidgets, type DesktopWidget };

export interface DesktopPreferences {
  closeToTray: boolean;
  notificationsEnabled: boolean;
  mutingEmojis: string[];
  widgets: DesktopWidget[];
  ui?: InterfaceSettings;
  widgetOptions?: WidgetOptions;
}

export function createDesktopPreferences(origin: string, userId: string | null) {
  const key = JSON.stringify(["phoenix", new URL(origin).origin, "desktop", userId]);
  return {
    async load(): Promise<DesktopPreferences> {
      try {
        const value = JSON.parse(await Storage.getItem(key) ?? "null");
        return {
          closeToTray: value?.closeToTray === true, notificationsEnabled: value?.notificationsEnabled === true,
          widgets: widgetOrder(value?.widgets), widgetOptions: widgetOptions(value?.widgetOptions), ui: interfaceSettings(value?.ui),
          mutingEmojis: Array.isArray(value?.mutingEmojis)
            ? value.mutingEmojis.filter((code: unknown) => typeof code === "string" && code.length) : [],
        };
      } catch {
        return { closeToTray: false, notificationsEnabled: false, mutingEmojis: [], widgets: [...defaultWidgets] };
      }
    },
    save(value: DesktopPreferences) {
      return Storage.setItem(key, JSON.stringify(value));
    },
  };
}

/** The main window sets closeOnPress={false} and delegates its close button here. */
export function installDesktop(options: DesktopOptions) {
  let quitting = false;
  let hidden = false;
  let disposed = false;
  function changeHidden(value: boolean) {
    if (value === hidden) return;
    hidden = value;
    options.onHiddenChange?.(value);
  }

  const show = () => {
    if (disposed || !isAvailable) return;
    const main = Window.get("main");
    if (!main) return;
    main.show();
    main.focus();
    changeHidden(false);
  };

  async function quit() {
    if (disposed || quitting) return;
    quitting = true;
    try {
      if (await options.beforeQuit()) {
        if (!disposed) Application.quit();
        return;
      }
    } catch {
      // A draft save can fail on shutdown. Keep the editor and its error visible.
    }
    if (disposed) return;
    quitting = false;
    Application.cancelQuitRequest();
    show();
  }

  const close = () => {
    if (disposed || quitting) return;
    const main = isAvailable && options.closeToTray() ? Window.get("main") : null;
    if (!main) return void quit();
    main.hide();
    changeHidden(true);
  };

  const subscriptions: (() => void)[] = [];
  if (isAvailable) {
    Tray.set({
      icon: options.icon,
      tooltip: "旅人营地 Phoenix",
      onClick: show,
      menu: [
        { label: "打开旅人营地", onSelect: show },
        { type: "separator" },
        { label: "退出", onSelect: quit },
      ],
    });
    subscriptions.push(Application.on("reopen", show), Application.on("quitRequest", quit));
    Application.setQuitRequestOptions({ system: true });
  }
  subscriptions.push(Notifications.on("press", ({ id }) => {
    if (isAvailable) show();
    options.onNotification(id);
  }));

  return {
    close,
    show,
    quit,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const unsubscribe of subscriptions.splice(0)) unsubscribe();
      if (isAvailable) Tray.set(null);
    },
  };
}

export async function requestNotifications() {
  return (await Notifications.requestPermission()) === "granted";
}

// An in-flight notification must finish before a logout clears the system tray.
let pending = Promise.resolve();
function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = pending.then(operation);
  pending = result.then(() => {}, () => {});
  return result;
}

export function showNotification(options: ShowNotificationOptions) {
  return enqueue(() => Notifications.show(options));
}

export function setBadge(count: number) {
  return enqueue(() => Notifications.setBadge(count));
}

export function clearNotifications() {
  return enqueue(async () => {
    await Promise.all([Notifications.closeAll(), Notifications.setBadge(0)]);
  });
}
