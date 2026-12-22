// Decides which lines and boxes of a page are places to write in, and what they
// should be called. It looks at a page the way a person does: a box with nothing
// in it, a line with a word in front of it, a square beside a sentence.
import { readingOrder } from "../model";
import { isRightToLeft, readsFromRight } from "../text";
import { along, type Box, inside, joinLines, type Line, type Marks, shared, type Word } from "./marks";
import { german, isNeeded, nameFrom, neither, no, signs, yes } from "./words";

export type Found = Box & {
  kind: "Text" | "Paragraph" | "Checkbox" | "Radio" | "Signature";
  /** Empty when there is no text to take a name from. */
  name: string;
  /** What one button of a choice stands for, and the number its question has on this page. */
  option?: string;
  group?: number;
  required: boolean;
  /** One letter in each of so many boxes. */
  cells?: number;
  from: "box" | "line" | "tick";
};

const right = (box: Box) => box.x + box.w;
const bottom = (box: Box) => box.y + box.h;
const middle = (box: Box) => box.y + box.h / 2;
const join = (words: readonly Word[]) =>
  words
    .map((one) => one.text.trim())
    .filter(Boolean)
    .join(" ");

/** Puts the pieces of each line of text together, up to the first wide gap. In a `mirror`, other scripts run backwards. */
export function phrases(words: readonly Word[], mirror = false): Word[] {
  const lines: Word[] = [];
  const loose = words.filter((one) => one.w > 0.5 && one.h > 1).sort((a, b) => a.x - b.x);
  const parts = new Map<Word, Word[]>();
  const tallest = loose.reduce((most, one) => Math.max(most, one.h), 0);
  /** The lines that can still grow. The others ended too far to the left. */
  let open: Word[] = [];
  for (const [at, word] of loose.entries()) {
    if (at % 50 === 0) open = open.filter((one) => word.x - right(one) < 2 * tallest);
    const line = open.findLast((one) => Math.abs(bottom(one) - bottom(word)) < 0.35 * Math.min(one.h, word.h) && word.x - right(one) < 0.95 * Math.max(one.h, word.h) && word.x >= one.x - 1);
    if (line) {
      parts.get(line)?.push(word);
      const w = Math.max(right(line), right(word)) - line.x;
      const y = Math.min(line.y, word.y);
      Object.assign(line, { y, h: Math.max(bottom(line), bottom(word)) - y, w });
    } else {
      const fresh = { ...word };
      lines.push(fresh);
      open.push(fresh);
      parts.set(fresh, [word]);
    }
  }
  return lines
    .map((line) => {
      const pieces = parts.get(line) ?? [];
      return { ...line, text: join(pieces.some((one) => isRightToLeft(one.text)) === mirror ? pieces : pieces.reverse()) };
    })
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

const near = 3;
const isSame = (a: Box, b: Box) => shared(a, b) > 0.6 && Math.min(a.w * a.h, b.w * b.h) > 0.6 * Math.max(a.w * a.h, b.w * b.h);
/** With more of a kind than this, a page is graph paper or a drawing, and not a form. */
const most = 3000;
const few = <One>(list: One[]): One[] => (list.length > most ? [] : list);
/** The smallest rectangles that lines enclose: the cells of a table, and boxes. */
export function cellsOf(across: readonly Line[], down: readonly Line[]): Box[] {
  if (across.length > most / 2 || down.length > most / 2) return [];
  let patience = 40_000_000;
  const rows = [...across].sort((a, b) => a.at - b.at);
  const columns = [...down].sort((a, b) => a.at - b.at);
  const crosses = (row: Line, column: Line) => row.from <= column.at + near && row.to >= column.at - near && column.from <= row.at + near && column.to >= row.at - near;
  const cells: Box[] = [];
  for (const [index, top] of rows.entries()) {
    const uprights = columns.filter((column) => crosses(top, column) && column.to > top.at + near);
    for (const [at, left] of uprights.entries()) {
      // The nearest line to the right and the nearest line below that close the rectangle.
      for (let next = at + 1; next < uprights.length; next += 1) {
        const other = uprights[next];
        if (other.at - left.at < 5) continue;
        let under = index + 1;
        while (under < rows.length && !(rows[under].at - top.at >= 5 && crosses(rows[under], left) && crosses(rows[under], other))) under += 1;
        patience -= under - index;
        if (patience < 0) return [];
        if (under === rows.length) continue;
        cells.push({ x: left.at, y: top.at, w: other.at - left.at, h: rows[under].at - top.at });
        break;
      }
    }
    if (cells.length > 2 * most) return [];
  }
  // Double lines give the same cell twice. The cells come from top to bottom, so both are close together in the list.
  const single = cells.filter((cell, index) => {
    for (let at = index - 1; at >= 0 && cell.y - cells[at].y < 0.3 * cell.h + near; at -= 1) {
      if (shared(cells[at], cell) > 0.92 && Math.abs(cells[at].w * cells[at].h - cell.w * cell.h) < 0.1 * cell.w * cell.h) return false;
    }
    return true;
  });
  return single.length > most ? [] : single;
}

/** Keeps every answer, because the cells of a table are asked about each other again and again. */
function remembered<Out extends object>(work: (box: Box) => Out): (box: Box) => Out {
  const known = new Map<Box, Out>();
  return (box) => {
    const out = known.get(box) ?? work(box);
    known.set(box, out);
    return out;
  };
}

const tickSize = (box: Box) => Math.max(box.w, box.h) <= 22 && Math.min(box.w, box.h) >= 5.5 && Math.abs(box.w - box.h) <= 0.3 * Math.max(box.w, box.h);
/** Rows of narrow boxes of one size that take a letter each. */
function combs(cells: readonly Box[]): { run: Box; cells: Box[] }[] {
  const small = cells.filter((one) => one.w >= 7 && one.w <= 34 && one.h >= 9 && one.h <= 42 && one.w <= 1.6 * one.h).sort((a, b) => a.y - b.y || a.x - b.x);
  const used = new Set<Box>();
  const found: { run: Box; cells: Box[] }[] = [];
  for (const first of small) {
    if (used.has(first)) continue;
    const row = [first];
    for (const next of small) {
      const last = row[row.length - 1];
      if (!used.has(next) && next !== last && Math.abs(next.y - last.y) < near && Math.abs(next.h - last.h) < near && Math.abs(next.x - right(last)) < 3.5 && Math.abs(next.w - first.w) < Math.max(2.5, 0.18 * first.w)) row.push(next);
    }
    if (row.length < 3) continue;
    for (const one of row) used.add(one);
    found.push({ run: { x: first.x, y: first.y, w: right(row[row.length - 1]) - first.x, h: first.h }, cells: row });
  }
  return found;
}

type Search = { marks: Marks; words: readonly Word[]; /** Places that are taken already. */ taken?: readonly Box[] };
/** The places to write in, in the order in which they are read. */
export function suggest({ marks: all, words, taken = [] }: Search): Found[] {
  const marks: Marks = { ...all, across: few(all.across), down: few(all.down), ticks: few(all.ticks), rounds: few(all.rounds), patches: few(all.patches) };
  if (!readsFromRight(words.map((one) => one.text))) return spot({ marks, words, taken }, false);
  // In Arabic, words stand on the other side of their boxes. In a mirror they stand where the rules expect them.
  const { width } = marks;
  const flip = <T extends Box>(one: T): T => ({ ...one, x: width - one.x - one.w });
  const turned: Marks = {
    ...marks,
    across: marks.across.map((line) => ({ ...line, from: width - line.to, to: width - line.from })),
    down: marks.down.map((line) => ({ ...line, at: width - line.at })),
    ticks: marks.ticks.map(flip),
    rounds: marks.rounds.map(flip),
    patches: marks.patches.map(flip),
  };
  return spot({ marks: turned, words: words.map(flip), taken: taken.map(flip) }, true).map(flip);
}

function spot({ marks, words, taken }: Required<Search>, mirror: boolean): Found[] {
  const { width, height } = marks;
  const text = phrases(words, mirror);
  const isGerman = german.test(text.map((one) => one.text).join(" "));
  const isSignature = (name: string) => signs.test(name) && !(isGerman && /^firma\b/i.test(name));
  const found: Found[] = [];
  // Text that has given its name to a field does not name a second one.
  const spoken = new Set<string>();
  const add: Add = (kind, box, label, more) => {
    const name = nameFrom(label);
    if (more.from !== "tick") spoken.add(label);
    const signature = (kind === "Text" || kind === "Paragraph") && isSignature(name);
    found.push({ x: box.x, y: box.y, w: box.w, h: box.h, kind: signature ? "Signature" : kind, name, required: isNeeded(label), ...more });
  };

  // Every small box, whether it stands alone or was made of four lines.
  const all = cellsOf(marks.across, marks.down);
  // Narrow cells below the heads of a table look the same, and hold more than a letter.
  const within = remembered((cell) => text.filter((one) => one.x + one.w / 2 > cell.x && one.x + one.w / 2 < right(cell) && middle(one) > cell.y && middle(one) < bottom(cell)));
  const over = neighbours(all, "up");
  const isTable = (row: readonly Box[]) => !tickSize(row[0]) && 2 * row.filter((cell) => [cell, ...over(cell)].some((one) => within(one).length)).length > row.length;
  const rows = combs([...all, ...marks.ticks.filter((tick) => !all.some((one) => isSame(one, tick)))]).filter((one) => !isTable(one.cells));
  const inComb = new Set(rows.flatMap((one) => one.cells));
  const squares = [...marks.ticks, ...all].filter((one) => !inComb.has(one) && !rows.some(({ run }) => run.h < 1.4 * one.h && shared(run, one) > 0.6) && tickSize(one)).filter((one, index, list) => !list.slice(0, index).some((other) => shared(one, other) > 0.5));
  const rounds = marks.rounds.filter((one, index, list) => !list.slice(0, index).some((other) => shared(one, other) > 0.5));
  const isEmpty = (box: Box) => !text.some((one) => shared(one, box) > 0.35 && one.w > 2);
  const ticks = [...squares.map((box) => ({ box, round: false })), ...rounds.map((box) => ({ box, round: true }))].filter(({ box }) => isEmpty(box)).sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);

  // Boxes to write in.
  const cells = [...all.filter((one) => !inComb.has(one) && !tickSize(one)), ...marks.patches.filter((patch) => !all.some((one) => shared(one, patch) > 0.6))];
  const isFrame = (cell: Box) => cells.some((one) => one !== cell && one.w * one.h < 0.8 * cell.w * cell.h && inside(one, cell, 1)) || rows.some(({ run }) => inside(run, cell, 1) && run.h < 0.8 * cell.h);
  const holdsTicks = (cell: Box) => ticks.some(({ box }) => inside(box, cell, 1));
  const table: Table = { within, next: { left: neighbours(cells, "left"), right: neighbours(cells, "right"), up: neighbours(cells, "up"), down: neighbours(cells, "down") } };
  const holders = remembered((word) => cells.filter((one) => inside(word, one, 2)));
  const blocks = [...cells, ...rows.map((one) => one.run)];

  /** The text that belongs to a box from outside: in front of it, or just above. */
  const labelFor = (box: Box, above = 20): Word | undefined => {
    let best: Word | undefined;
    let least = Number.POSITIVE_INFINITY;
    for (const word of text) {
      // Words in another box speak for that box.
      if (holders(word).some((one) => one !== box && !inside(box, one, 1))) continue;
      const ahead = box.x - right(word);
      const over = box.y - bottom(word);
      const level = along(word.y, bottom(word), box.y - 2, bottom(box) + 2) > 0.6;
      const between = () => blocks.some((one) => one !== box && one.x > right(word) - 3 && right(one) < box.x + 3 && along(one.y, bottom(one), word.y, bottom(word)) > 0.5);
      let score = Number.POSITIVE_INFINITY;
      if (level && ahead > -4 && ahead < 170 && !between()) score = Math.max(0, ahead) * 0.7;
      else if (over > -4 && over < above && word.x < right(box) - 4 && right(word) > box.x + 2 && word.x > box.x - 60) score = Math.max(0, over) * 2.2 + Math.abs(word.x - box.x) * 0.25;
      if (score < least) {
        least = score;
        best = word;
      }
    }
    return best;
  };

  for (const { run, cells: row } of rows) {
    if (!row.every((one) => isEmpty({ x: one.x + 1, y: one.y + 1, w: one.w - 2, h: one.h - 2 }))) continue;
    add("Text", run, labelFor(run)?.text ?? "", { from: "box", cells: row.length });
  }

  for (const cell of cells) {
    if (cell.w < 20 || cell.h < 9 || cell.h > height * 0.45 || cell.w * cell.h > width * height * 0.4 || isFrame(cell) || holdsTicks(cell)) continue;
    const lines = within(cell);
    if (!lines.length) {
      const { start, head } = tableNames(cell, table);
      if (start && isChoice(cell, head, table)) {
        const side = Math.min(12, cell.w - 4, cell.h - 4);
        add("Radio", { x: cell.x + (cell.w - side) / 2, y: cell.y + (cell.h - side) / 2, w: side, h: side }, start, { from: "tick", option: nameFrom(head), group: Math.round(cell.y) });
        continue;
      }
      // The corner between the heads of the rows and of the columns stays empty.
      if (!start && !head && table.next.right(cell).some((one) => within(one).length) && table.next.down(cell).some((one) => within(one).length)) continue;
      const both = head && start && !/^\d+\.?$/.test(start) ? `${nameFrom(start)}, ${nameFrom(head)}` : head || start;
      add(cell.h >= 38 ? "Paragraph" : "Text", cell, both || labelFor(cell)?.text || "", { from: "box" });
      continue;
    }
    // A caption along the upper edge leaves the rest of the box to write in.
    const caption = join(lines);
    const low = Math.max(...lines.map(bottom));
    const tall = lines[0].h;
    // Large print in a box is a heading. Without its text, print is measured with its tails.
    if (tall > (lines[0].text ? 10.5 : 15)) continue;
    if (caption.length <= 90 && low <= cell.y + Math.min(cell.h * 0.62, 2.6 * tall + 6) && bottom(cell) - low >= Math.max(10.5, 0.35 * cell.h)) {
      const top = Math.min(low + 1, bottom(cell) - 10);
      const h = bottom(cell) - top;
      add(h >= 38 ? "Paragraph" : "Text", { ...cell, y: top, h }, caption, { from: "box" });
      continue;
    }
    // A caption at the start of the box leaves the end, unless it heads a row or a column
    // of empty boxes, or is one entry of a table that is filled in already.
    if (isHead(cell, table) || (isEntry(cell, table) && !/[:：?*]$/.test(caption))) continue;
    const end = Math.max(...lines.map(right));
    if (lines.length === 1 && caption.length <= 60 && cell.h <= 44 && right(cell) - end >= Math.max(40, cell.w * 0.4)) add("Text", { ...cell, x: end + 3, w: right(cell) - end - 3 }, caption, { from: "box" });
  }

  // Lines to write on, unless they are the border of a box or a rule under a heading.
  const edges = [...all, ...cells];
  const isEdge = (line: Line) => edges.some((one) => (Math.abs(one.y - line.at) < near || Math.abs(bottom(one) - line.at) < near) && along(line.from, line.to, one.x, right(one)) > 0.5);
  const open = joinLines(marks.across, 2.5)
    .filter((line) => line.to - line.from >= 34 && line.thick <= 3 && !isEdge(line))
    .sort((a, b) => a.at - b.at || a.from - b.from);
  const spaceAbove = (line: Line) => {
    const over = text.filter((one) => bottom(one) <= line.at + 3 && along(one.x, right(one), line.from, line.to) > 0.05 && Math.min(right(one), line.to) - Math.max(one.x, line.from) > 3);
    const lines = marks.across.filter((one) => one.at < line.at - 1 && along(one.from, one.to, line.from, line.to) > 0.2);
    return line.at - Math.max(0, ...over.map(bottom), ...lines.map((one) => one.at));
  };
  const written = new Set<Line>();
  for (const line of open) {
    if (written.has(line)) continue;
    const space = spaceAbove(line);
    const wide = line.to - line.from;
    // Several lines of one length, evenly spaced, are one long answer.
    const stack = [line];
    for (const next of open) {
      const last = stack[stack.length - 1];
      const step = next.at - last.at;
      if (written.has(next) || step < 11 || step > 42 || Math.abs(next.from - line.from) > 4 || Math.abs(next.to - line.to) > 4) continue;
      if (stack.length > 1 && Math.abs(step - (stack[1].at - line.at)) > 4) continue;
      if (text.some((one) => bottom(one) > last.at + 2 && one.y < next.at + 2 && right(one) > line.from - 8 && one.x < line.to)) continue;
      const before = text.some((one) => right(one) <= line.from + 4 && line.from - right(one) < 90 && Math.abs(bottom(one) - next.at) < 7);
      if (before) break;
      stack.push(next);
    }
    const level = (at: number) => text.filter((one) => right(one) <= line.from + 5 && line.from - right(one) < 60 && bottom(one) > at - 9 && one.y < at + 1).sort((a, b) => right(b) - right(a))[0];
    const ahead = level(line.at);
    // "____ (name)" explains itself after the blank.
    const next = text.find((one) => one.x >= line.to - 2 && one.x - line.to < 14 && bottom(one) > line.at - 9 && one.y < line.at + 1);
    const behind = next && (/^\(/.test(next.text) ? { ...next, text: next.text.match(/^\(([^)]*)/)?.[1] ?? "" } : ahead ? undefined : { ...next, text: next.text.split(" ").slice(0, 6).join(" ") });
    const below = text.find((one) => one.y >= line.at - 1 && one.y - line.at < 9 && one.w <= wide * 1.15 && one.h <= 13 && one.x + one.w / 2 > line.from - 4 && one.x + one.w / 2 < line.to + 4);
    const over = labelFor({ x: line.from, y: line.at - Math.min(space, 20), w: wide, h: Math.min(space, 20) }, 16);
    if (stack.length > 1 && !(below && !ahead)) {
      const step = stack[1].at - line.at;
      const y = line.at - Math.min(space, step) + 1;
      if (space < 9 && !ahead) continue;
      for (const one of stack) written.add(one);
      add("Paragraph", { x: line.from, y, w: wide, h: stack[stack.length - 1].at - y }, (ahead ?? over)?.text ?? "", { from: "line" });
      continue;
    }
    // A rule across the page with a small text below it closes a page, it is not for writing.
    const label = (next && /^\(/.test(next.text) ? behind : undefined) ?? ahead ?? behind ?? (below && (wide < width * 0.62 || isSignature(below.text)) ? below : undefined) ?? (wide < width * 0.8 || /[:?*]\s*$/.test(over?.text ?? "") ? over : undefined);
    if (space < 9 || (!label && (wide > width * 0.55 || text.length > 0))) continue;
    written.add(line);
    const h = Math.min(space, isSignature(label?.text ?? "") ? 34 : 18);
    add("Text", { x: line.from, y: line.at - h, w: wide, h }, label?.text ?? "", { from: "line" });
  }

  addTicks(ticks, text, cells, spoken, add);
  const settled = found.filter((one) => !taken.some((box) => shared(one, box) > 0.35)).filter((one, index, list) => !list.slice(0, index).some((other) => shared(one, other) > 0.45));
  // Boxes in one row of a scan are never quite level. They are still read as a row.
  return readingOrder(settled);
}

type Way = "left" | "right" | "up" | "down";
type Table = { /** What is written in a cell. */ within: (cell: Box) => Word[]; /** The cells that follow a cell in each direction. */ next: Record<Way, (cell: Box) => Box[]> };
/** Finds the cells that follow a cell in one direction, as long as each touches the next. */
function neighbours(cells: readonly Box[], way: Way): (cell: Box) => Box[] {
  const isLevel = way === "left" || way === "right";
  const isAhead = way === "right" || way === "down";
  const start = (one: Box) => (isLevel ? one.x : one.y);
  const end = (one: Box) => (isLevel ? right(one) : bottom(one));
  // Cells of one row begin at the same height, and cells of one column at the same distance from the left.
  const shelf = (one: Box) => Math.floor((isLevel ? one.y : one.x) / near);
  const shelves = new Map<number, Box[]>();
  for (const cell of cells) shelves.set(shelf(cell), [...(shelves.get(shelf(cell)) ?? []), cell]);
  const order = new Map(cells.map((cell, at) => [cell, at]));
  return remembered((cell) => {
    const list = [-1, 0, 1]
      .flatMap((step) => shelves.get(shelf(cell) + step) ?? [])
      .filter((one) => one !== cell && (isLevel ? Math.abs(one.y - cell.y) < near && Math.abs(one.h - cell.h) < near : Math.abs(one.x - cell.x) < near && Math.abs(one.w - cell.w) < near))
      .sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    const linked = new Set<Box>();
    for (let at: Box | undefined = cell; at; ) {
      const last: Box = at;
      at = list.find((one) => !linked.has(one) && Math.abs(isAhead ? start(one) - end(last) : end(one) - start(last)) < near + 1);
      if (at) linked.add(at);
    }
    return [...linked];
  });
}

/** In a table, a cell is named by the start of its row and the head of its column. */
function tableNames(cell: Box, { within, next }: Table): { start: string; head: string } {
  const said = (list: readonly Box[]) => list.map((one) => join(within(one))).find(Boolean) ?? "";
  return { start: said(next.left(cell).toReversed()), head: said(next.up(cell)) };
}

/** Columns headed Yes and No hold one choice for every row, and so does "N/A" beside them. */
function isChoice(cell: Box, head: string, table: Table): boolean {
  const isAnswer = (text: string) => yes.test(nameFrom(text)) || no.test(nameFrom(text));
  if (isAnswer(head)) return true;
  return neither.test(head.trim()) && [...table.next.left(cell), ...table.next.right(cell)].some((one) => isAnswer(tableNames(one, table).head));
}
/** A price, a time or an amount: what stands in a table, and not what a form asks for. */
const isFigure = (text: string) => 2 * (text.match(/\d/g)?.length ?? 0) >= (text.match(/\p{L}/gu)?.length ?? 0) && /\d/.test(text);
/** Whether a cell with text is one entry of a table that is filled in already. */
function isEntry(cell: Box, { within, next }: Table): boolean {
  const row = [...next.left(cell), ...next.right(cell)];
  const column = next.up(cell).length + next.down(cell).length;
  return row.length > 1 && (column > 8 || (column > 1 && row.some((one) => isFigure(join(within(one))))));
}

/** Whether a cell with text heads a row or a column of a table that has empty cells. */
function isHead(cell: Box, { within, next }: Table): boolean {
  const hasEmpty = (from: Box, way: "right" | "down") => next[way](from).some((one) => !within(one).length);
  const row = [cell, ...next.left(cell), ...next.right(cell)];
  const column = [cell, ...next.up(cell), ...next.down(cell)];
  return row.some((one) => hasEmpty(one, "down")) || column.some((one) => hasEmpty(one, "right"));
}

type Add = (kind: Found["kind"], box: Box, label: string, more: Partial<Found> & { from: Found["from"] }) => void;
function addTicks(ticks: readonly { box: Box; round: boolean }[], text: readonly Word[], cells: readonly Box[], spoken: ReadonlySet<string>, add: Add): void {
  const level = (word: Word, box: Box) => along(word.y, bottom(word), box.y - 1, bottom(box) + 1) > 0.5;
  // Boxes that stand side by side share one habit: their words come after them, or before.
  const lines: { box: Box; round: boolean }[][] = [];
  for (const tick of ticks) {
    const line = lines.find((one) => Math.abs(middle(one[0].box) - middle(tick.box)) < 5);
    if (line) line.push(tick);
    else lines.push([tick]);
  }
  type Named = { box: Box; round: boolean; label?: Word; line: number };
  const named: Named[] = [];
  lines.forEach((line, index) => {
    line.sort((a, b) => a.box.x - b.box.x);
    const last = line[line.length - 1].box;
    const cell = cells.find((one) => inside(last, one, 1) && one.w > 60);
    const after = text.some((word) => level(word, last) && word.x > right(last) - 1 && word.x - right(last) < 34 && (!cell || word.x < right(cell)));
    line.forEach(({ box, round }, at) => {
      const from = at ? right(line[at - 1].box) : Number.NEGATIVE_INFINITY;
      const to = line[at + 1]?.box.x ?? Number.POSITIVE_INFINITY;
      const beside = after
        ? text.filter((word) => level(word, box) && word.x > right(box) - 1 && word.x < Math.min(to, right(box) + 34)).sort((a, b) => a.x - b.x)[0]
        : text.filter((word) => level(word, box) && right(word) < box.x + 1 && right(word) > Math.max(from, box.x - 130)).sort((a, b) => right(b) - right(a))[0];
      named.push({ box, round, label: beside, line: index });
    });
  });
  const used = new Set(named.map((one) => one.label));
  /** The question that a row or a column of buttons answers. */
  const question = (group: readonly Named[]): string => {
    const first = group[0].box;
    const start = Math.min(...group.map((one) => Math.min(one.box.x, one.label?.x ?? one.box.x)));
    const top = Math.min(...group.map((one) => one.box.y));
    const free = text.filter((word) => !used.has(word) && !spoken.has(word.text));
    const ahead = free.filter((word) => level(word, first) && right(word) <= start + 2 && start - right(word) < 240).sort((a, b) => right(b) - right(a))[0];
    const over = free.filter((word) => bottom(word) <= top + 2 && top - bottom(word) < 26 && word.x < right(first) + 40 && right(word) > start - 20).sort((a, b) => bottom(b) - bottom(a))[0];
    return (ahead ?? over)?.text ?? "";
  };
  const done = new Set<Named>();
  for (const one of named) {
    if (done.has(one)) continue;
    const row = named.filter((other) => !done.has(other) && other.line === one.line && other.round === one.round && other.box.x >= one.box.x);
    const answers = row.slice(0, 2).map((other) => nameFrom(other.label?.text ?? ""));
    const pair = answers.length === 2 && ((yes.test(answers[0]) && no.test(answers[1])) || (no.test(answers[0]) && yes.test(answers[1])));
    let group: Named[] = [];
    if (one.round) {
      group = row;
      if (group.length === 1) {
        // Buttons below each other, as long as the steps between them are alike.
        for (const next of named) {
          const last = group[group.length - 1].box;
          const step = next.box.y - last.y;
          if (next.round && !done.has(next) && next !== one && Math.abs(next.box.x - last.x) < 4 && step > 4 && step < 44) group.push(next);
        }
      }
    } else if (pair) group = row.slice(0, 2);
    if (group.length > 1) {
      const label = question(group);
      for (const [index, button] of group.entries()) {
        done.add(button);
        add("Radio", button.box, label, { from: "tick", option: nameFrom(button.label?.text ?? "") || String(index + 1), group: Math.round(one.box.y * 1000 + one.box.x) });
      }
      continue;
    }
    done.add(one);
    // A long statement goes on over several lines; the first one names the box.
    add("Checkbox", one.box, one.label?.text ?? "", { from: "tick" });
  }
}
