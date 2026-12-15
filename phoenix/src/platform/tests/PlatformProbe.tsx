// SPDX-License-Identifier: Apache-2.0

import { mount, platform, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import process from "process";
import {
  createCredentials, createDesktopPreferences, createDraftStore, installDesktop, openExternal, pickImages,
} from "../index";

const origin = "https://example.invalid";
const user = "local-probe";
const draft = { text: "本地测试 🌟", fileIds: ["a", "b"] };
const credentials = createCredentials(origin, "test");
const drafts = createDraftStore<typeof draft>(origin, user, "test");
const state = signal("就绪");
const lifecycle = signal("");
let tray = true;

const desktop = installDesktop({
  closeToTray: () => tray,
  beforeQuit: async () => {
    state.set("已取消退出");
    return false;
  },
  onNotification: id => state.set(id),
  onHiddenChange: hidden => lifecycle.update(current => current + (hidden ? "已收起" : "已唤回")),
});

async function roundTrip() {
  if (platform.os === "windows") {
    await credentials.save("本机测试值");
    if (await createCredentials(origin + "/", "test").load() !== "本机测试值") return "会话读取失败";
    await Promise.all([drafts.save({ text: "旧内容", fileIds: [] }), drafts.save(draft)]);
  } else {
    // Exercise system keyrings only in the disposable D-Bus fixture.
    if (process.dataDir) return "请使用隔离的密钥库测试";
    const writes = await Promise.allSettled([
      credentials.save("本机测试值"), drafts.save({ text: "旧内容", fileIds: [] }), drafts.save(draft),
    ]);
    if (writes.some(write => write.status !== "rejected")) return "未报告临时模式";
    if (await credentials.load() !== null) return "写入了临时会话";
  }
  const restored = await createDraftStore<typeof draft>(origin, user, "test").load();
  if (restored?.text !== draft.text || restored.fileIds.join() !== "a,b") return "草稿读取失败";
  const other = await Promise.all([
    createCredentials(origin, "other").load(),
    createDraftStore(origin, user, "other").load(),
    createDraftStore(origin, "other", "test").load(),
    createDraftStore("http://example.invalid", user, "test").load(),
  ]);
  if (other.some(value => value !== null)) return "隔离失败";
  return process.dataDir ? "本机加密可用" : "临时模式";
}

async function remove() {
  if (platform.os !== "windows" && process.dataDir) return "请使用隔离的密钥库测试";
  const save = drafts.save(draft);
  await Promise.all([process.dataDir ? save : save.catch(() => {}), drafts.clear(), credentials.clear()]);
  return await drafts.load() === null && await credentials.load() === null ? "已清理" : "清理失败";
}

async function preferences() {
  await createDesktopPreferences(origin, user).save({ closeToTray: true, notificationsEnabled: true, mutingEmojis: [":camp:", "🌙"], widgets: ["trends"] });
  const current = await createDesktopPreferences(origin + "/", user).load();
  if (current.widgets.join() !== "trends" || !current.closeToTray || !current.notificationsEnabled || current.mutingEmojis.join() !== ":camp:,🌙") return "偏好读取失败";
  const others = await Promise.all([
    createDesktopPreferences(origin, "other").load(),
    createDesktopPreferences(origin, null).load(),
    createDesktopPreferences("http://example.invalid", user).load(),
  ]);
  return others.some(value => value.closeToTray || value.notificationsEnabled || value.mutingEmojis.length || value.widgets.length !== 3) ? "偏好隔离失败" : "偏好已隔离";
}

async function pick() {
  const files = await pickImages(2, 1024 * 1024);
  return files.length === 0 ? "已取消选择" : files.map(file => file.type).join(",");
}

async function browse() {
  for (const address of ["file:///document.txt", "custom:invalid", "https://name@example.invalid/"]) {
    let refused = false;
    try {
      await openExternal(address);
    } catch {
      refused = true;
    }
    if (!refused) return "打开了未授权的地址";
  }
  await openExternal(origin + "/test");
  return "已打开";
}

function action(name: string, run: () => Promise<string>) {
  const press = async () => {
    try {
      state.set(await run());
    } catch (error) {
      state.set(error instanceof Error ? error.message : "操作失败");
    }
  };
  return <View role="button" onPress={press}><Text>{name}</Text></View>;
}

function Probe() {
  return <View>
    <Text>{process.dataDir ? "有本机目录" : "无本机目录"}</Text>
    <Text>{state()}</Text>
    <Text>{lifecycle()}</Text>
    {action("读写", roundTrip)}
    {action("清理", remove)}
    {action("选图", pick)}
    {action("浏览器", browse)}
    {action("偏好", preferences)}
    <View role="button" onPress={() => { tray = false; }}><Text>禁用托盘</Text></View>
  </View>;
}

mount(() => <Window id="main" closeOnPress={false} onClosePress={desktop.close}>{Probe}</Window>);
