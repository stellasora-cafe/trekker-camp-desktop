// SPDX-License-Identifier: Apache-2.0
// Evaluate an isolated GTK run, or replay its public, narrowly scoped evidence.
import assert from "node:assert/strict";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const read = path => JSON.parse(readFileSync(path, "utf8"));
const path = process.argv[2];
const directory = statSync(path).isDirectory();
const ruby = "東京（とうきょう）";
const replacement = "\uFFFC";
const plainName = "春游 星塔（ほし） 旅人归来";
const mixedName = "夜 旅（たび） 🌙 :camp: @guide 地图 终";
const redact = value => value.replace("@guide", "@…");

function extract(folder) {
  const report = read(join(folder, "report.json"));
  const nodes = read(join(folder, "roles.json"));
  const byPath = new Map(nodes.map(node => [node.path, node]));
  const children = node => node.children.map(key => byPath.get(key));
  const pairs = nodes => nodes.map(node => [node.role, node.name]);
  const tables = nodes.filter(node => node.role === "table");
  assert.equal(tables.length, 1);
  const rows = children(tables[0]);
  assert.equal(rows.length, 2);
  const cells = children(rows[1]);
  assert.equal(cells.length, 2);
  const target = cells[1];
  const body = nodes.find(node => node.role === "label" && node.name === plainName);
  const time = nodes.find(node => node.role === "label" && node.name.startsWith("集合 2023/11/15 "));
  const mixed = nodes.find(node => node.role === "label" && node.name === mixedName);
  assert.ok(body && time && mixed);
  const cards = [plainName, ruby, time.name, mixedName].map(name => {
    const match = nodes.filter(node => node.role === "button" && node.name.includes(name));
    assert.equal(match.length, 1);
    assert.equal(match[0].name.split(name).length, 2);
    return match[0];
  });
  const descendants = node => [node, ...children(node).flatMap(descendants)];
  const cardNodes = cards.flatMap(descendants);
  const mixedNodes = descendants(mixed);
  const controls = mixedNodes.filter(node => node.role === "button" || node.role === "link");
  const copies = [...report.cases, report.mixed];
  assert.equal(report.atspi.nodes, byPath.size);
  assert.equal(report.passed, true);
  return {
    size: report.size, nodes: nodes.length,
    copies: copies.map(({ name, before, text, highlightPixels }) => ({ name, before, text: redact(text), highlightPixels })),
    paragraphs: {
      size: report.mixedSize, matchedCards: cards.length,
      placeholders: cardNodes.filter(node => node.name.includes(replacement)).length,
      mixed: redact(mixed.name),
      readings: ["ほし", "たび"].map((text, i) =>
        descendants([body, mixed][i]).reduce((sum, node) => sum + node.name.split(text).length - 1, 0)),
      actions: controls.map(node => [node.role, redact(node.name)]),
    },
    roles: {
      ruby: body.name, time: time.name, table: tables[0].role, rows: rows.map(node => node.role),
      headers: pairs(children(rows[0])), cells: pairs(cells),
      annotationRow: rows[1].name, annotationChildren: pairs(children(target)),
    },
  };
}

const data = directory ? extract(path) : read(path);
const { roles, copies, paragraphs } = data;
assert.equal(data.size, "1440x900");
assert.ok(Number.isInteger(data.nodes) && data.nodes > 0);
const names = ["ruby", "table", "time"];
const values = ["春游 星塔 旅人归来", "日期\t地点\n今天\t東京"];
if (paragraphs) {
  assert.equal(roles.ruby, plainName);
  assert.match(roles.time, /^集合 2023\/11\/15 06:13:20 \(\d+年前\)$/);
  assert.deepEqual(paragraphs, {
    size: "1440x1200", matchedCards: 4, placeholders: 0, mixed: redact(mixedName), readings: [1, 1],
    actions: [["button", "🌙"], ["button", ":camp:"], ["link", "@…"]],
  });
  names.push("mixed");
  values.push(roles.time, "夜 旅 🌙 :camp: @… 地图 终");
} else {
  // Original three-note snapshots predate paragraph-level labelling.
  assert.equal(roles.ruby, "星塔（ほし）");
  assert.match(roles.time, /^2023\/11\/15 06:13:20 \(\d+年前\)$/);
  values.push("集合 " + roles.time);
}
assert.deepEqual(copies.map(item => item.name), names);
assert.equal(roles.table, "table");
assert.deepEqual(roles.rows, ["row", "row"]);
assert.deepEqual(roles.headers, [["column header", "日期"], ["column header", "地点"]]);
assert.deepEqual(copies.map(item => item.text), values);
for (const [i, item] of copies.entries()) {
  assert.equal(item.before, i ? copies[i - 1].text : "");
  assert.ok(Number.isInteger(item.highlightPixels) && item.highlightPixels >= 80);
}
// Preserve only the known fixture fields, including the pre-fix regression.
// All other accessible names, paths, window and process details stay local.
const observed = roles.cells[1][1];
assert.ok(observed === ruby || observed === replacement);
assert.deepEqual(roles.cells, [["cell", "今天"], ["cell", observed]]);
assert.equal(roles.annotationRow, "今天 " + observed);
assert.deepEqual(roles.annotationChildren, observed === ruby ? [] : [["label", replacement]]);
if (directory) {
  writeFileSync(join(path, "selection.json"), JSON.stringify(data, null, 2).replaceAll(replacement, "\\uFFFC") + "\n");
}
assert.equal(observed, ruby, "The ruby cell needs a readable accessible name");
assert.deepEqual(roles.annotationChildren, [], "The ruby cell must be a single accessible item");
if (paragraphs) console.log("PASS mixed", copies[3].text, "AT-SPI placeholders", paragraphs.placeholders);
console.log("PASS GTK accessibility and X11 Ctrl+C");
