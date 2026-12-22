// Finds the lines and boxes of a scanned page by looking at its pixels: paper is
// told from ink, the page is turned upright, and long thin runs of ink are lines.
import { type Box, joinLines, type Line, type Marks, shared, type Word } from "./marks";

export type Picture = { data: ArrayLike<number>; width: number; height: number };
export type Scan = {
  /** On the upright page, in points. */
  marks: Marks;
  /** Where something is printed, though nobody knows what it says. */
  prints: Word[];
  /** How far the page was turned, in radians. */
  angle: number;
};

/** 1 where there is ink. The paper may be grey, yellow or darker at one side. */
export function inkOf({ data, width, height }: Picture): Uint8Array {
  const grey = new Uint8Array(width * height);
  for (let at = 0, from = 0; at < grey.length; at += 1, from += 4) grey[at] = (data[from] * 77 + data[from + 1] * 150 + data[from + 2] * 29) >> 8;
  // The brightness of the paper, tile by tile: nine tenths of a tile are darker.
  const tile = Math.max(12, Math.round(width / 40));
  const columns = Math.ceil(width / tile);
  const rows = Math.ceil(height / tile);
  const paper = new Float32Array(columns * rows);
  const counts = new Uint32Array(64);
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      counts.fill(0);
      let total = 0;
      for (let y = row * tile; y < Math.min(height, (row + 1) * tile); y += 2) {
        for (let x = column * tile; x < Math.min(width, (column + 1) * tile); x += 2) {
          counts[grey[y * width + x] >> 2] += 1;
          total += 1;
        }
      }
      let left = total * 0.1;
      let level = 63;
      while (level > 0 && left > counts[level]) {
        left -= counts[level];
        level -= 1;
      }
      paper[row * columns + column] = level * 4 + 2;
    }
  }
  const ink = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const fy = Math.min(rows - 1, Math.max(0, y / tile - 0.5));
    const top = Math.floor(fy) * columns;
    const low = Math.min(rows - 1, Math.floor(fy) + 1) * columns;
    const v = fy - Math.floor(fy);
    for (let x = 0; x < width; x += 1) {
      const fx = Math.min(columns - 1, Math.max(0, x / tile - 0.5));
      const a = Math.floor(fx);
      const b = Math.min(columns - 1, a + 1);
      const u = fx - a;
      const ground = (paper[top + a] * (1 - u) + paper[top + b] * u) * (1 - v) + (paper[low + a] * (1 - u) + paper[low + b] * u) * v;
      if (grey[y * width + x] < ground * 0.8 - 6) ink[y * width + x] = 1;
    }
  }
  return ink;
}

/** The angle at which the lines of the page lie, from its ink. */
export function skewOf(ink: Uint8Array, width: number, height: number): number {
  const xs: number[] = [];
  const ys: number[] = [];
  const step = Math.max(1, Math.round(Math.sqrt((width * height) / 1_200_000)));
  for (let y = 2; y < height - 2; y += step) {
    for (let x = 2; x < width - 2; x += 2 * step + 1) {
      if (!ink[y * width + x]) continue;
      xs.push(x - width / 2);
      ys.push(y);
    }
  }
  if (xs.length < 200) return 0;
  const every = Math.max(1, Math.floor(xs.length / 40_000));
  const reach = Math.ceil(width * 0.04) + 2;
  const bins = new Uint32Array(height + 2 * reach);
  // At the right angle the ink of each line falls into one bin, and the squares grow.
  const score = (angle: number) => {
    bins.fill(0);
    const slope = Math.tan(angle);
    for (let at = 0; at < xs.length; at += every) {
      const bin = Math.round(ys[at] - xs[at] * slope) + reach;
      if (bin >= 0 && bin < bins.length) bins[bin] += 1;
    }
    let sum = 0;
    for (const count of bins) sum += count * count;
    return sum;
  };
  const degree = Math.PI / 180;
  let best = 0;
  let most = score(0) * 1.02;
  const look = (from: number, to: number, by: number) => {
    for (let angle = from; angle <= to + 1e-9; angle += by) {
      const found = score(angle);
      if (found > most) {
        most = found;
        best = angle;
      }
    }
  };
  look(-4 * degree, 4 * degree, 0.2 * degree);
  look(best - 0.2 * degree, best + 0.2 * degree, 0.04 * degree);
  return Math.abs(best) < 0.05 * degree ? 0 : best;
}

function turn(ink: Uint8Array, width: number, height: number, angle: number): Uint8Array {
  const turned = new Uint8Array(ink.length);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  for (let y = 0; y < height; y += 1) {
    const dy = y - height / 2;
    for (let x = 0; x < width; x += 1) {
      const dx = x - width / 2;
      const fx = Math.round(width / 2 + dx * cos - dy * sin);
      const fy = Math.round(height / 2 + dx * sin + dy * cos);
      if (fx >= 0 && fx < width && fy >= 0 && fy < height) turned[y * width + x] = ink[fy * width + fx];
    }
  }
  return turned;
}

/** Turns a point of the upright page back to where it is on the scan. */
export function turnBack(x: number, y: number, angle: number, size: { width: number; height: number }): { x: number; y: number } {
  const dx = x - size.width / 2;
  const dy = y - size.height / 2;
  return { x: size.width / 2 + dx * Math.cos(angle) - dy * Math.sin(angle), y: size.height / 2 + dx * Math.sin(angle) + dy * Math.cos(angle) };
}

type Run = { from: number; to: number; first: number; last: number };
/**
 * Long runs of ink along one direction. `at(i, j)` reads the pixel i along the
 * line and j across it. Runs in neighbouring rows are one line, as thick as they
 * are many, and a line has paper on both of its sides.
 */
function runs(at: (along: number, across: number) => number, length: number, breadth: number, least: number, thickest: number): Run[] {
  const done: Run[] = [];
  let open: Run[] = [];
  for (let across = 0; across <= breadth; across += 1) {
    if (across < breadth) {
      let from = -1;
      let last = -1;
      let dark = 0;
      const close = () => {
        const size = last - from + 1;
        if (from >= 0 && size >= least && dark >= size * 0.8) {
          const known = open.find((one) => one.last >= across - 2 && Math.min(one.to, last) - Math.max(one.from, from) > 0.3 * Math.min(one.to - one.from, size));
          if (known) {
            known.from = Math.min(known.from, from);
            known.to = Math.max(known.to, last);
            known.last = across;
          } else open.push({ from, to: last, first: across, last: across });
        }
        from = -1;
        dark = 0;
      };
      for (let along = 0; along < length; along += 1) {
        if (!at(along, across)) continue;
        if (from >= 0 && along - last > 3) close();
        if (from < 0) from = along;
        last = along;
        dark += 1;
      }
      close();
    }
    const kept: Run[] = [];
    for (const one of open) (one.last < across - 2 || across === breadth ? done : kept).push(one);
    open = kept;
  }
  const clear = (run: Run, across: number) => {
    if (across < 0 || across >= breadth) return true;
    let dark = 0;
    for (let along = run.from; along <= run.to; along += 1) dark += at(along, across);
    return dark <= 0.4 * (run.to - run.from + 1);
  };
  return done.filter((run) => run.last - run.first + 1 <= thickest && clear(run, run.first - 3) && clear(run, run.last + 3));
}

/** Pieces of ink that hang together, as their outer boxes in pixels. */
function pieces(ink: Uint8Array, width: number, height: number): Box[] {
  const parents: number[] = [];
  const boxes: { x0: number; y0: number; x1: number; y1: number }[] = [];
  const root = (one: number) => {
    let at = one;
    while (parents[at] !== at) {
      parents[at] = parents[parents[at]];
      at = parents[at];
    }
    return at;
  };
  let above: { from: number; to: number; id: number }[] = [];
  for (let y = 0; y < height; y += 1) {
    const row: typeof above = [];
    let look = 0;
    for (let x = 0; x < width; x += 1) {
      if (!ink[y * width + x]) continue;
      const from = x;
      while (x + 1 < width && ink[y * width + x + 1]) x += 1;
      let id = -1;
      while (look < above.length && above[look].to < from - 1) look += 1;
      for (let at = look; at < above.length && above[at].from <= x + 1; at += 1) {
        const other = root(above[at].id);
        if (id < 0) id = other;
        else if (id !== other) {
          parents[other] = id;
          const a = boxes[id];
          const b = boxes[other];
          boxes[id] = { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
        }
      }
      if (id < 0) {
        id = parents.length;
        parents.push(id);
        boxes.push({ x0: from, y0: y, x1: x, y1: y });
      } else {
        const box = boxes[id];
        box.x0 = Math.min(box.x0, from);
        box.x1 = Math.max(box.x1, x);
        box.y1 = y;
      }
      row.push({ from, to: x, id });
    }
    above = row;
  }
  return boxes.filter((_, index) => parents[index] === index).map((one) => ({ x: one.x0, y: one.y0, w: one.x1 - one.x0 + 1, h: one.y1 - one.y0 + 1 }));
}

/** Whether a piece of ink is an empty square, an empty circle or neither. */
function shapeOf(ink: Uint8Array, width: number, box: Box): "square" | "round" | undefined {
  const { x, y, w, h } = box;
  const depth = Math.max(2, Math.round(Math.min(w, h) * 0.2));
  const dark = (px: number, py: number) => ink[Math.round(py) * width + Math.round(px)] === 1;
  let filled = 0;
  let seen = 0;
  for (let py = y + h * 0.28; py < y + h * 0.72; py += 1) {
    for (let px = x + w * 0.28; px < x + w * 0.72; px += 1) {
      filled += dark(px, py) ? 1 : 0;
      seen += 1;
    }
  }
  if (filled > seen * 0.06) return undefined;
  const side = (count: number, hit: (at: number, deep: number) => boolean) => {
    let hits = 0;
    for (let at = 0; at < count; at += 1) for (let deep = 0; deep < depth; deep += 1) if (hit(at, deep)) { hits += 1; break; }
    return hits / count;
  };
  const sides = [side(w, (at, deep) => dark(x + at, y + deep)), side(w, (at, deep) => dark(x + at, y + h - 1 - deep)), side(h, (at, deep) => dark(x + deep, y + at)), side(h, (at, deep) => dark(x + w - 1 - deep, y + at))];
  const corner = Math.max(2, Math.round(Math.min(w, h) * 0.13));
  const corners = [[x, y], [x + w - corner, y], [x, y + h - corner], [x + w - corner, y + h - corner]].filter(([cx, cy]) => {
    for (let py = 0; py < corner; py += 1) for (let px = 0; px < corner; px += 1) if (dark(cx + px, cy + py)) return true;
    return false;
  }).length;
  if (corners === 4 && Math.min(...sides) >= 0.86) return "square";
  if (corners > 1) return undefined;
  let hits = 0;
  for (let at = 0; at < 24; at += 1) {
    const angle = (at * Math.PI) / 12;
    for (let reach = 0.74; reach <= 1.02; reach += 0.04) {
      if (!dark(Math.min(x + w - 1, Math.max(x, x + w / 2 + (Math.cos(angle) * w * reach) / 2)), Math.min(y + h - 1, Math.max(y, y + h / 2 + (Math.sin(angle) * h * reach) / 2)))) continue;
      hits += 1;
      break;
    }
  }
  return hits >= 22 ? "round" : undefined;
}

export function readPixels(picture: Picture, pointsWide: number): Scan {
  const { width, height } = picture;
  const point = width / pointsWide;
  const raw = inkOf(picture);
  const angle = skewOf(raw, width, height);
  const ink = angle ? turn(raw, width, height, angle) : raw;
  const size = { width: pointsWide, height: height / point };
  const thickest = Math.max(4, 4.5 * point);

  const level = runs((x, y) => ink[y * width + x], width, height, Math.round(24 * point), thickest);
  const across: Line[] = level.map((run) => ({ from: run.from / point, to: (run.to + 1) / point, at: (run.first + run.last + 1) / 2 / point, thick: (run.last - run.first + 1) / point }));
  const upright = runs((y, x) => ink[y * width + x], height, width, Math.round(9 * point), thickest);
  const down: Line[] = upright
    .map((run) => ({ from: run.from / point, to: (run.to + 1) / point, at: (run.first + run.last + 1) / 2 / point, thick: (run.last - run.first + 1) / point }))
    // Short strokes are letters, unless a line crosses both of their ends.
    .filter((line) => line.to - line.from >= 36 || [line.from, line.to].every((end) => across.some((one) => Math.abs(one.at - end) < 3 && one.from <= line.at + 3 && one.to >= line.at - 3)));

  const parts = pieces(ink, width, height);
  const small = parts.filter((box) => Math.min(box.w, box.h) >= 6.5 * point && Math.max(box.w, box.h) <= 24 * point && Math.abs(box.w - box.h) <= 0.3 * Math.max(box.w, box.h));
  const inPoints = (box: Box): Box => ({ x: box.x / point, y: box.y / point, w: box.w / point, h: box.h / point });
  const ticks: Box[] = [];
  const rounds: Box[] = [];
  const marked: Box[] = [];
  for (const box of small) {
    const shape = shapeOf(ink, width, box);
    if (!shape) continue;
    // A zero or an O has letters right beside it. A button does not.
    if (shape === "round" && parts.some((one) => one !== box && one.h > box.h * 0.45 && Math.abs(one.y + one.h / 2 - box.y - box.h / 2) < box.h * 0.5 && Math.max(one.x - box.x - box.w, box.x - one.x - one.w) < box.w * 0.2 && Math.max(one.x - box.x - box.w, box.x - one.x - one.w) >= 0)) continue;
    (shape === "square" ? ticks : rounds).push(inPoints(box));
    marked.push(box);
  }

  // What is left after the lines and boxes is print.
  const rest = ink.slice();
  const wipe = (box: Box) => {
    for (let y = Math.max(0, Math.floor(box.y)); y < Math.min(height, box.y + box.h); y += 1) rest.fill(0, y * width + Math.max(0, Math.floor(box.x)), y * width + Math.min(width, Math.ceil(box.x + box.w)));
  };
  for (const run of level) wipe({ x: run.from - 1, y: run.first - 1, w: run.to - run.from + 3, h: run.last - run.first + 3 });
  for (const line of down) wipe({ x: (line.at - line.thick / 2) * point - 1, y: line.from * point - 1, w: line.thick * point + 2, h: (line.to - line.from) * point + 2 });
  for (const box of marked) wipe(box);
  const cell = Math.max(1, Math.round(point * 1.1));
  const columns = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const coarse = new Uint8Array(columns * rows);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (rest[y * width + x]) coarse[Math.floor(y / cell) * columns + Math.floor(x / cell)] = 1;
  // Letters of one line stand close together: small gaps between them are closed.
  const reach = 5;
  for (let y = 0; y < rows; y += 1) {
    let last = Number.NEGATIVE_INFINITY;
    for (let x = 0; x < columns; x += 1) {
      if (!coarse[y * columns + x]) continue;
      if (x - last <= reach) coarse.fill(1, y * columns + last, y * columns + x);
      last = x;
    }
  }
  const prints = pieces(coarse, columns, rows)
    .map((box) => ({ text: "", x: (box.x * cell) / point, y: (box.y * cell) / point, w: (box.w * cell) / point, h: (box.h * cell) / point }))
    .filter((box) => box.w > 3 && box.h > 3.2 && box.h < 60);
  // A dark edge of the scanner glass is not a line of the form.
  const edge = 4;
  const within = (line: Line, reachable: number) => line.at > edge && line.at < reachable - edge;
  return {
    marks: { width: size.width, height: size.height, across: joinLines(across.filter((one) => within(one, size.height)), 4, 1.6), down: joinLines(down.filter((one) => within(one, size.width)), 4, 1.6), ticks, rounds, patches: [] },
    prints: prints.filter((one) => ![...ticks, ...rounds].some((box) => shared(box, one) > 0.5)),
    angle,
  };
}
