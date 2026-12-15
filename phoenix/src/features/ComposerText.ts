// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

export type Selection = { start: number; end: number };
export type Table = { rows: string[][]; replace?: Selection };

const tableOpen = "$[table ";

export function spreadsheet(text: string): string[][] | null {
  if (!text.includes("\t")) return null;
  return text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n").map(line => line.split("\t"));
}

export function grid(rows: string[][], extraColumns = 0) {
  const width = rows.reduce((value, row) => Math.max(value, row.length), 1) + extraColumns;
  return rows.map(row => Array.from({ length: width }, (_, col) => row[col] ?? ""));
}

export function pasteCells(rows: string[][], top: number, left: number, cells: string[][]) {
  const next = rows.map(row => [...row]);
  cells.forEach((row, i) => {
    const target = next[top + i] ??= [];
    row.forEach((cell, j) => { target[left + j] = cell; });
  });
  return grid(next);
}

export function tableSource(rows: string[][]) {
  const nonempty = rows.filter(row => row.some(cell => cell.trim()));
  if (!nonempty.length) return "";
  const clean = (value: string) => value.trim().replace(/[\t\n\r]+/g, " ")
    .replace(/\|/g, "｜").replace(/\[/g, "［").replace(/\]/g, "］");
  return tableOpen + grid(nonempty).map(row => row.map(clean).join("|")).join("\n") + "]";
}

/** NSH and the web editor both report selections in UTF-16 code units. */
export function tableAt(text: string, caret: number): Table | null {
  let start = text.indexOf(tableOpen);
  while (start >= 0 && start <= caret) {
    let depth = 0;
    let end = start + tableOpen.length;
    for (; end < text.length; end++) {
      if (text[end] === "[") depth++;
      if (text[end] === "]" && depth-- === 0) break;
    }
    if (end === text.length) return null;
    if (caret <= end + 1) {
      const source = text.slice(start + tableOpen.length, end);
      const rows = source.split("\n").filter(line => line.trim()).map(line => line.split("|").map(cell => cell.trim()));
      return { rows: grid(rows.length ? rows : [[""]]), replace: { start, end: end + 1 } };
    }
    start = text.indexOf(tableOpen, end + 1);
  }
  return null;
}

export const decorations = [
  "tada", "jelly", "twitch", "shake", "spin", "jump", "bounce", "flip", "x2", "x3", "x4",
  "scale", "position", "fg", "bg", "border", "font", "blur", "rainbow", "sparkle", "rotate", "ruby", "unixtime",
];
