// SPDX-License-Identifier: Apache-2.0

import { signal, View, WebView } from "nsh";
import type { AppModel } from "../app/model";
import { zenUrl } from "../app/web";
import { Empty } from "../ui/control";
import { colors, fill } from "../ui/theme";

export function WebPage(p: { app: AppModel; path: string }) {
  const origin = p.app.origin();
  const src = zenUrl(origin, p.path);
  const failed = signal(false);
  return (
    <View style={[fill, { backgroundColor: colors().bg }]}>
      <If when={!failed()} else={
        <Empty icon="alert-circle" label="加载失败" action="重试" onPress={() => failed.set(false)} />
      }>
        <WebView testID="web-page" style={{ flex: 1 }} allowOrigin={origin} incognito src={src}
          onError={event => {
            if (p.app.page() !== "web" || p.app.browsePath() !== p.path) return;
            if (event.code === "ERR_FEATURE_UNAVAILABLE_ON_PLATFORM") {
              p.app.back();
              p.app.openExternal(origin + p.path);
            } else if (event.code !== "ERR_ACCESS_DENIED") failed.set(true);
          }} />
      </If>
    </View>
  );
}
