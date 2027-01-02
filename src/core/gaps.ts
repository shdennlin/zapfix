import { readBox, scaleOf } from './box.js';
import type { Area } from './place.js';

const size = (a: Area) => ({ width: a.right - a.left, height: a.bottom - a.top });

/** One axis at a time: an item runs from `s` to `e` along the container, and from `cs` to `ce` across it. */
interface Span {
  s: number;
  e: number;
  cs: number;
  ce: number;
}

/** The middle `gap` of the space between two ends: what is left over comes from justify-content. */
function middle(from: number, to: number, gap: number): [number, number] | null {
  const width = Math.min(gap, to - from);
  if (width < 0.5) return null;
  const mid = (from + to) / 2;
  return [mid - width / 2, mid + width / 2];
}

export interface FlexOptions {
  column: boolean;
  /** The items run from the end: a reversed direction, or a row in a right-to-left page. */
  mirrored: boolean;
  wrap: boolean;
  /** The gap between items, and between lines. */
  main: number;
  cross: number;
}

/** `items` with their margins, in the order they are laid out. */
export function flexGaps(items: readonly Area[], content: Area, o: FlexOptions): Area[] {
  const span = (a: Area): Span => (o.column ? { s: a.top, e: a.bottom, cs: a.left, ce: a.right } : { s: a.left, e: a.right, cs: a.top, ce: a.bottom });
  const area = ({ s, e, cs, ce }: Span): Area => (o.column ? { left: cs, top: s, right: ce, bottom: e } : { left: s, top: cs, right: e, bottom: ce });
  const lines: Span[][] = [];
  for (const item of items.map(span)) {
    const line = lines[lines.length - 1];
    const last = line?.[line.length - 1];
    // A new line starts where the items start again.
    const again = last && o.wrap && (o.mirrored ? item.e > last.s + 1 : item.s < last.e - 1);
    if (!line || again) lines.push([item]);
    else line.push(item);
  }
  const out: Area[] = [];
  const rows = lines.map((line) => {
    const cs = Math.min(...line.map((i) => i.cs));
    const ce = Math.max(...line.map((i) => i.ce));
    const sorted = [...line].sort((a, b) => a.s - b.s);
    for (let i = 1; i < sorted.length; i++) {
      const m = middle(sorted[i - 1].e, sorted[i].s, o.main);
      if (m) out.push(area({ s: m[0], e: m[1], cs, ce }));
    }
    return { cs, ce };
  });
  rows.sort((a, b) => a.cs - b.cs);
  const whole = span(content);
  for (let i = 1; i < rows.length; i++) {
    const m = middle(rows[i - 1].ce, rows[i].cs, o.cross);
    if (m) out.push(area({ s: whole.s, e: whole.e, cs: m[0], ce: m[1] }));
  }
  return out;
}

export interface GridOptions {
  /** The sizes of the tracks. */
  columns: readonly number[];
  rows: readonly number[];
  columnGap: number;
  rowGap: number;
  /** justify-content and align-content: where the tracks go when they do not fill the grid. */
  justify: string;
  align: string;
  mirrored: boolean;
}

function trackGaps(tracks: readonly number[], gap: number, length: number, how: string): [number, number][] {
  const n = tracks.length;
  const free = length - tracks.reduce((a, b) => a + b, 0) - gap * (n - 1);
  const spread = free > 0 ? free : 0;
  const between = how.includes('space-between') && n > 1 ? spread / (n - 1) : how.includes('space-around') ? spread / n : how.includes('space-evenly') ? spread / (n + 1) : 0;
  let at = how.includes('center') ? free / 2 : /\bend\b|flex-end/.test(how) ? free : how.includes('space-around') ? between / 2 : how.includes('space-evenly') ? between : 0;
  const out: [number, number][] = [];
  for (const track of tracks.slice(0, -1)) {
    at += track;
    const m = middle(at, at + gap + between, gap);
    if (m) out.push(m);
    at += gap + between;
  }
  return out;
}

export function gridGaps(content: Area, o: GridOptions): Area[] {
  const { width, height } = size(content);
  return [
    ...trackGaps(o.columns, o.columnGap, width, o.justify).map(([s, e]) =>
      o.mirrored ? { ...content, left: content.right - e, right: content.right - s } : { ...content, left: content.left + s, right: content.left + e },
    ),
    ...trackGaps(o.rows, o.rowGap, height, o.align).map(([s, e]) => ({ ...content, top: content.top + s, bottom: content.top + e })),
  ];
}

/** `area` with the gaps that touch it. */
export function extendBy(area: Area, gaps: readonly Area[]): Area {
  const out = { ...area };
  const near = (a: number, b: number) => Math.abs(a - b) <= 1;
  for (const g of gaps) {
    const beside = g.top < area.bottom && g.bottom > area.top;
    const inLine = g.left < area.right && g.right > area.left;
    if (beside && near(g.right, area.left)) out.left = g.left;
    if (beside && near(g.left, area.right)) out.right = g.right;
    if (inLine && near(g.bottom, area.top)) out.top = g.top;
    if (inLine && near(g.top, area.bottom)) out.bottom = g.bottom;
  }
  return out;
}

/** The boxes that a flex container lays out, with their margins: elements and bare text. */
function itemsOf(container: Element, sx: number, sy: number): Area[] {
  const items: { order: number; area: Area }[] = [];
  const collect = (parent: Element) => {
    for (const node of parent.childNodes) {
      if (node instanceof Element) {
        const cs = getComputedStyle(node);
        if (cs.display === 'none' || cs.position === 'absolute' || cs.position === 'fixed') continue;
        if (cs.display === 'contents') {
          collect(node);
          continue;
        }
        const r = node.getBoundingClientRect();
        const [top, right, bottom, left] = readBox(node).margin;
        items.push({ order: Number(cs.order) || 0, area: { left: r.left - left * sx, top: r.top - top * sy, right: r.right + right * sx, bottom: r.bottom + bottom * sy } });
      } else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
        const range = document.createRange();
        range.selectNodeContents(node);
        items.push({ order: 0, area: range.getBoundingClientRect() });
      }
    }
  };
  collect(container);
  return items.sort((a, b) => a.order - b.order).map((i) => i.area);
}

/** Where the gaps of a flex or grid container are in the window. None for any other element. */
export function gapsOf(container: Element): Area[] {
  const cs = getComputedStyle(container);
  const flex = /flex$/.test(cs.display);
  if (!flex && !/grid$/.test(cs.display)) return [];
  const r = container.getBoundingClientRect();
  const { sx, sy } = scaleOf(container, r);
  const { border, padding } = readBox(container);
  const inner = (i: number) => (border[i] + padding[i]) * (i % 2 ? sx : sy);
  const content = { left: r.left + inner(3), top: r.top + inner(0), right: r.right - inner(1), bottom: r.bottom - inner(2) };
  const { width, height } = size(content);
  const px = (v: string, whole: number, scale: number) => (v.endsWith('%') ? (Number.parseFloat(v) / 100) * whole : (Number.parseFloat(v) || 0) * scale);
  const columnGap = px(cs.columnGap, width, sx);
  const rowGap = px(cs.rowGap, height, sy);
  if (!columnGap && !rowGap) return [];
  const rtl = cs.direction === 'rtl';
  if (flex) {
    const column = cs.flexDirection.startsWith('column');
    return flexGaps(itemsOf(container, sx, sy), content, {
      column,
      mirrored: cs.flexDirection.endsWith('reverse') !== (!column && rtl),
      wrap: cs.flexWrap !== 'nowrap',
      main: column ? rowGap : columnGap,
      cross: column ? columnGap : rowGap,
    });
  }
  const tracks = (v: string, scale: number) => [...v.replace(/\[[^\]]*\]/g, '').matchAll(/([\d.]+)px/g)].map((m) => Number(m[1]) * scale);
  return gridGaps(content, {
    columns: tracks(cs.gridTemplateColumns, sx), rows: tracks(cs.gridTemplateRows, sy),
    columnGap, rowGap, justify: cs.justifyContent, align: cs.alignContent, mirrored: rtl,
  });
}
