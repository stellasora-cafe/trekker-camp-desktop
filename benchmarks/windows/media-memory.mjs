// SPDX-License-Identifier: Apache-2.0
// node media-memory.mjs <Phoenix-budget run> <NSH-default run> > memory.csv
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const stages = [
  '01-ready', '02-loaded', '03-unbound', '04-no-encoded', '05-no-decoded', '06-no-list',
  '07-no-data', '08-idle', '09-data-only', '10-no-data', '11-restored', '12-background', '13-hidden',
];
const fields = [
  'visible', 'rows', 'mounted', 'active', 'loads', 'decodedLimit', 'encodedLimit', 'decoderThreads',
  'decodedBytes', 'encodedCount', 'encodedBytes', 'privateBytes', 'privateWorking',
  'heapAllocated', 'heapCommitted', 'heapReserved', 'heapGap', 'gpuDedicated', 'gpuShared',
  'jsBytes', 'jsObjects', 'nodes', 'nodeIdRoom', 'jsDeltaMs', 'jsAfterGc',
];

function summarize(dir, policy, limitMiB) {
  const read = name => readFileSync(join(dir, name), 'utf8');
  const done = JSON.parse(read('done.json'));
  assert.equal(done.width, 1440);
  assert.equal(done.height, 900);
  assert.ok(done.maxVisibleIndex > 0 && done.maxOffset === 15000 && done.loaded > 0 && done.failed === 0);
  const engine = read('engine.csv').trim().split(/\r?\n/).slice(1).map(line => line.split(',').map(Number));

  return stages.map((name, i) => {
    const samples = JSON.parse(read(name + '.json'));
    assert.equal(samples.length, 3);
    const [, sample, last] = samples;
    for (const point of samples) {
      assert.equal(point.name, name);
      assert.ok(point.gpuValid, 'GPU Process Memory is unavailable');
      assert.ok(!point.failed && !point.errors && !point.prefetchQueued && !point.prefetchRunning);
      assert.equal(point.rows, [6, 7, 9].includes(i) ? 0 : 1000);
      assert.equal(point.active > 0, [0, 1, 10].includes(i));
      assert.equal(point.mounted > 0, i < 5 || i >= 10);
      assert.equal(point.decodedLimit, i >= 11 ? 0 : limitMiB * 1048576);
      assert.equal(point.decodedBytes > 0, i < 4 || i === 10);
      assert.equal(point.encodedBytes > 0, i < 3 || i === 10);
      assert.equal(point.hidden, i >= 11);
      assert.equal(point.visible, i < 12);
    }
    // Keep one complete OS observation and its closest settled VM observation.
    const nearest = engine.filter(([time]) => time >= sample.began + 300 && time <= last.stamp)
      .sort(([a], [b]) => Math.abs(a - sample.stamp) - Math.abs(b - sample.stamp))[0];
    assert.ok(nearest, 'No NSH heap counter in ' + name);
    const [stamp, jsBytes, jsObjects, nodes, nodeIdRoom, jsAfterGc] = nearest;
    const row = {
      ...sample, visible: Number(sample.visible), heapGap: sample.heapCommitted - sample.heapAllocated,
      jsBytes, jsObjects, nodes, nodeIdRoom, jsDeltaMs: stamp - sample.stamp, jsAfterGc,
    };
    const values = fields.map(key => row[key]);
    assert.ok(values.every(Number.isSafeInteger));
    return [policy, name, ...values].join(',');
  });
}

assert.equal(process.argv.length, 4);
const rows = [...summarize(process.argv[2], 'phoenix', 24), ...summarize(process.argv[3], 'nsh', 256)];
console.log([['policy', 'stage', ...fields].join(','), ...rows].join('\n'));
