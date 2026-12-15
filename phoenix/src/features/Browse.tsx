// SPDX-License-Identifier: Apache-2.0

import { View } from "nsh";
import type { AppModel } from "../app/model";
import { MediaActive } from "../ui/media";
import { colors, fill } from "../ui/theme";
import { Collections, collectionsTitle } from "./Collections";
import { Discovery, discoveryTitle } from "./Discovery";
import { Rooms, roomsTitle } from "./Rooms";
import { Settings, interfaceTitle, settingsTitle } from "./Settings";
import { Administration, administrationTitle } from "./Administration";
import { Instance, instanceTitle } from "./Instance";
import { Games } from "./Games";
import { ProfileQr } from "./Qr";
import { Registry, registryTitle } from "./Registry";
import { Share, shareTitle } from "./Share";
import { ExtensionInstaller, extensionTitle } from "./ExtensionInstaller";
import { ThemeEditor } from "./ThemeEditor";

export function pageTitle(path: string) {
  if (path === "/qr") return "二维码";
  if (path === "/games") return "Misskey Games";
  if (path === "/theme-editor") return "主题编辑器";
  return extensionTitle(path) || shareTitle(path) || discoveryTitle(path) || collectionsTitle(path) || roomsTitle(path) || settingsTitle(path) || interfaceTitle(path) || instanceTitle(path) || registryTitle(path) || administrationTitle(path);
}

function Contents(p: { app: AppModel; path: string }) {
  if (p.path === "/qr") return <ProfileQr app={p.app} />;
  if (p.path === "/games") return <Games app={p.app} />;
  if (p.path === "/theme-editor") return <ThemeEditor app={p.app} />;
  if (extensionTitle(p.path)) return <ExtensionInstaller app={p.app} path={p.path} />;
  if (shareTitle(p.path)) return <Share app={p.app} path={p.path} />;
  if (registryTitle(p.path)) return <Registry app={p.app} path={p.path} />;
  if (administrationTitle(p.path)) return <Administration app={p.app} path={p.path} />;
  if (instanceTitle(p.path)) return <Instance app={p.app} path={p.path} />;
  if (interfaceTitle(p.path) || settingsTitle(p.path)) return <Settings app={p.app} path={p.path} />;
  if (discoveryTitle(p.path)) return <Discovery app={p.app} path={p.path} />;
  if (collectionsTitle(p.path)) return <Collections app={p.app} path={p.path} />;
  if (roomsTitle(p.path)) return <Rooms app={p.app} path={p.path} />;
  return null;
}

export function Browse(p: { app: AppModel }) {
  const path = p.app.browsePath;
  const visible = () => p.app.page() === "browse" || p.app.page() === "compose";
  return (
    <Each of={path() && p.app.page() !== "web" ? [path()] : []} key={value => value}>
      {value => (
        <View testID="browse" style={[fill, { backgroundColor: colors().bg, display: visible() ? "flex" : "none", flexDirection: "column" }]}>
          <MediaActive.Provider value={visible}>
            <Contents app={p.app} path={value()} />
          </MediaActive.Provider>
        </View>
      )}
    </Each>
  );
}
