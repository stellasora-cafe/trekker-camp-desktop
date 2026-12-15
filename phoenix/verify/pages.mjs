// SPDX-License-Identifier: Apache-2.0
import { createServer } from "node:http";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

const assets = process.env.PHOENIX_TEST_WEB_ASSETS;
const emoji = process.env.PHOENIX_TEST_EMOJI ?? join(process.cwd(), "../site/packages/backend/node_modules/@misskey-dev/emoji-assets/built/twemoji");
const allowed = new Set([
  "trekker-camp/branding/app-icon-192-v1.png",
  "trekker-camp/branding/wordmark-dark-v1.png",
  "trekker-camp/branding/wordmark-light-v1.png",
  "trekker-camp/characters/maou/bubble-game-logo-v1.png",
  "trekker-camp/characters/maou/reversi-logo-v1.png",
]);
const fixture = createServer((request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  const glyph = /^\/twemoji\/([0-9a-f]+(?:-[0-9a-f]+)*\.svg)$/.exec(url.pathname);
  if (glyph && existsSync(join(emoji, glyph[1]))) {
    response.writeHead(200, { "Content-Type": "image/svg+xml" }).end(readFileSync(join(emoji, glyph[1])));
    return;
  }
  if (assets && url.pathname.startsWith("/client-assets/")) {
    const path = url.pathname.slice("/client-assets/".length);
    if (allowed.has(path) && existsSync(join(assets, path))) {
      response.writeHead(200, { "Content-Type": "image/png" }).end(readFileSync(join(assets, path)));
      return;
    }
  }
  if (url.pathname === "/embed/user-timeline/camper") {
    assert.equal(request.headers.authorization, undefined);
    assert.equal(request.headers.cookie, undefined);
    assert.equal(request.headers["x-camp-session-id"], undefined);
    assert.equal(url.search, "?maxHeight=700");
    writeFileSync("embed.request", url.pathname + url.search);
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.end("<!doctype html><meta charset=utf-8><title>星野</title><main>星野 · @traveller</main>");
    return;
  }
  if (url.pathname !== "/reversi" || !url.searchParams.has("zen")) {
    response.writeHead(404).end();
    return;
  }
  assert.equal(request.headers.authorization, undefined);
  assert.equal(request.headers["x-camp-session-id"], undefined);
  assert.deepEqual([...url.searchParams.keys()], ["zen"]);
  writeFileSync("page.request", url.pathname);
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.end("<!doctype html><title>Reversi</title><main>Reversi</main>");
});
fixture.listen(0, "127.0.0.1", () => {
  const { port } = fixture.address();
  const path = "src/app/resources.ts";
  const origin = "http://127.0.0.1:" + port;
  writeFileSync(path, readFileSync(path, "utf8").replace("http://localhost:3000", origin));
  const manifest = JSON.parse(readFileSync("nsh.json", "utf8"));
  manifest.id = "cafe.stellasora.camp.phoenix.pagecheck";
  manifest.capabilities.network.http = [{ host: "127.0.0.1", port, schemes: ["http", "ws"] }];
  writeFileSync("nsh.json", JSON.stringify(manifest));
  const web = "src/features/WebPage.tsx";
  const source = readFileSync(web, "utf8");
  assert(source.includes('<WebView testID="web-page"'));
  writeFileSync(web, source.replace("const failed = signal(false);", "const failed = signal(false); const loaded = signal(false);")
    .replace('<WebView testID="web-page"', '<WebView testID="web-page" onLoad={() => loaded.set(true)}')
    .replace("    </View>", '      <If when={loaded()}><View style={{height: 1}} testID="web-loaded" /></If>\n    </View>'));
  writeFileSync("page.ready", "ready");
});
