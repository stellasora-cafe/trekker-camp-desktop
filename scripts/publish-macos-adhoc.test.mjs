// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { publishAdhoc } from './publish-macos-adhoc.mjs';

const dmg = Buffer.from('test image');
const hash = data => createHash('sha256').update(data).digest('hex');
const input = {
	version: '1.2.3', ref: 'refs/tags/macos-adhoc-v1.2.3', repo: 'test/camp', token: 'test', dmg,
	sums: Buffer.from(`${hash(dmg)}  trekker-camp-1.2.3.dmg\n`),
};

test('rejects other release channels and mismatched checksums before contacting GitHub', async () => {
	for (const ref of ['refs/heads/master', 'refs/tags/macos-v1.2.3', 'refs/tags/desktop-v1.2.3', 'refs/tags/macos-adhoc-v1.2.4']) {
		await assert.rejects(publishAdhoc({ ...input, ref }, assert.fail), /explicit macOS/);
	}
	await assert.rejects(publishAdhoc({ ...input, dmg: Buffer.from('changed') }, assert.fail), /checksum/);
});

test('publishes a non-latest stable release only after GitHub verifies both files', async () => {
	for (const corrupt of [null, 'trekker-camp-1.2.3.dmg', 'SHA256SUMS']) {
		const uploaded = [];
		let published = false;
		const publishing = publishAdhoc(input, async (url, { method, body }) => {
			if (url.endsWith('/releases')) {
				const draft = JSON.parse(body);
				assert.equal(draft.draft, true);
				assert.match(draft.name, /未公证/);
				assert.ok(draft.body.includes(hash(dmg)) && draft.body.includes('隐私与安全性'));
				return Response.json({ ...draft, id: 12, upload_url: 'https://uploads.github.com/assets{?name,label}' });
			}
			if (method === 'POST') {
				const name = new URL(url).searchParams.get('name');
				uploaded.push(name);
				return Response.json({ name, state: 'uploaded', digest: name === corrupt ? 'bad' : `sha256:${hash(body)}` });
			}
			assert.equal(method, 'PATCH');
			assert.equal(url, 'https://api.github.com/repos/test/camp/releases/12');
			assert.deepEqual(uploaded, ['trekker-camp-1.2.3.dmg', 'SHA256SUMS']);
			assert.deepEqual(JSON.parse(body), { draft: false, prerelease: false, make_latest: 'false' });
			published = true;
			return Response.json({});
		});
		if (corrupt) await assert.rejects(publishing, /asset verification/);
		else await publishing;
		assert.equal(published, !corrupt);
	}
});
