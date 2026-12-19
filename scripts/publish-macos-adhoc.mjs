// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: Apache-2.0

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const sha256 = data => createHash('sha256').update(data).digest('hex');

// Only an explicit ad-hoc release tag authorizes publication. Never fall back
// to this mode on a failed Developer ID build.
export async function publishAdhoc({ version, ref, repo, token, dmg, sums }, request = fetch) {
	const tag = `macos-adhoc-v${version}`;
	if (!/^\d+\.\d+\.\d+$/.test(version) || ref !== `refs/tags/${tag}` || !repo || !token) {
		throw new Error('Expected an explicit macOS ad-hoc release tag and repository token');
	}
	const name = `trekker-camp-${version}.dmg`;
	const digest = sha256(dmg);
	if (!dmg.length || sums.toString() !== `${digest}  ${name}\n`) throw new Error('Invalid DMG checksum');

	const releases = `https://api.github.com/repos/${repo}/releases`;
	async function send(url, method, data, type = 'application/json') {
		const response = await request(url, {
			method, redirect: 'error',
			headers: { Authorization: `Bearer ${token}`, 'Content-Type': type },
			body: type === 'application/json' ? JSON.stringify(data) : data,
		});
		if (!response.ok) throw new Error(`GitHub release ${method} failed: ${response.status} ${await response.text()}`);
		return response.json();
	}

	const draft = await send(releases, 'POST', {
		tag_name: tag, draft: true, prerelease: false,
		name: `旅人营地 macOS ${version}（未公证）`,
		body: `适用于 Apple 芯片和 Intel 的通用正式版。持久登录需要 macOS 14 或更新版本。

**此版本使用临时签名，没有 Developer ID 签名，也未经 Apple 公证。** macOS 可能会阻止首次打开。

1. 从本页下载 \`${name}\` 和 \`SHA256SUMS\`。在下载目录运行 \`shasum -a 256 -c SHA256SUMS\`，确认显示 OK；不一致请勿安装。
2. 打开 DMG，把 TrekkerCamp 拖入「应用程序」，从那里启动。
3. 如系统提示无法验证开发者，仅在确认来源可信后按 [Apple 官方说明](https://support.apple.com/zh-cn/guide/mac-help/mh40616/mac) 在「系统设置 → 隐私与安全性」中选择「仍要打开」。无需关闭系统安全保护。

DMG SHA-256：\`${digest}\`

[对应源码和构建脚本](https://github.com/${repo}/tree/${tag})。桌面宿主采用 Apache-2.0，在线加载的 Misskey 前端保留 AGPL-3.0-only。MiSans 字体和第三方许可见应用包内 Contents/Resources/resources/licenses。`,
	});
	if (!draft.draft || draft.tag_name !== tag) throw new Error('Unexpected GitHub draft');
	const upload = new URL(draft.upload_url.split('{')[0]);
	if (upload.origin !== 'https://uploads.github.com') throw new Error('Unexpected GitHub upload URL');
	for (const [filename, data] of [[name, dmg], ['SHA256SUMS', sums]]) {
		upload.searchParams.set('name', filename);
		const asset = await send(upload.href, 'POST', data, 'application/octet-stream');
		if (asset.name !== filename || asset.state !== 'uploaded' || asset.digest !== `sha256:${sha256(data)}`) {
			throw new Error(`GitHub asset verification failed for ${filename}; release left as draft`);
		}
	}
	return send(`${releases}/${draft.id}`, 'PATCH', { draft: false, prerelease: false, make_latest: 'false' });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const { version } = JSON.parse(readFileSync('mygo.json'));
	const release = await publishAdhoc({
		version, ref: process.env.GITHUB_REF, repo: process.env.GITHUB_REPOSITORY, token: process.env.GITHUB_TOKEN,
		dmg: readFileSync(`build/darwin-universal/trekker-camp-${version}.dmg`),
		sums: readFileSync('build/darwin-universal/SHA256SUMS'),
	});
	console.log(release.html_url);
}
