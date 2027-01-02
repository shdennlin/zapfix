import type { BoxModel, Layout, Sides } from '../types.js';

const px = (v: string) => Number.parseFloat(v) || 0;
const round = (n: number) => Math.round(n * 100) / 100;
const len = (n: number) => (round(n) === 0 ? '0' : `${round(n)}px`);
const isZero = (s: Sides) => s.every((n) => round(n) === 0);

/** Four sides (top, right, bottom, left), as short as CSS writes them. */
export function sides(s: Sides): string {
  const [t, r, b, l] = s.map(len);
  if (r !== l) return `${t} ${r} ${b} ${l}`;
  if (t !== b) return `${t} ${r} ${b}`;
  return t === r ? t : `${t} ${r}`;
}

function layoutOf(cs: CSSStyleDeclaration): Layout {
  const flex = /flex$/.test(cs.display);
  if (!flex && !/grid$/.test(cs.display)) return { display: cs.display };
  const gap = (v: string) => (!v || v === 'normal' || px(v) === 0 ? '0' : v);
  const [row, column] = [gap(cs.rowGap), gap(cs.columnGap)];
  return {
    display: cs.display,
    ...(flex && cs.flexDirection ? { direction: cs.flexDirection } : {}),
    ...(row === '0' && column === '0' ? {} : { gap: row === column ? row : `${row} ${column}` }),
  };
}

const paddingOf = (cs: CSSStyleDeclaration): Sides => [px(cs.paddingTop), px(cs.paddingRight), px(cs.paddingBottom), px(cs.paddingLeft)];

/** The spacing the browser uses for the element, and what its parent adds: a wide space is often the parent's gap. */
export function readBox(el: Element): BoxModel {
  const cs = getComputedStyle(el);
  const parent = el.parentElement;
  const ps = parent && getComputedStyle(parent);
  return {
    margin: [px(cs.marginTop), px(cs.marginRight), px(cs.marginBottom), px(cs.marginLeft)],
    border: [px(cs.borderTopWidth), px(cs.borderRightWidth), px(cs.borderBottomWidth), px(cs.borderLeftWidth)],
    padding: paddingOf(cs),
    ...layoutOf(cs),
    ...(parent && ps ? { parent: { tag: parent.tagName.toLowerCase(), padding: paddingOf(ps), ...layoutOf(ps) } } : {}),
  };
}

export interface Part {
  /** What the text is about, when it has a colour in the overlay. */
  kind: 'margin' | 'border' | 'padding' | 'gap' | null;
  text: string;
}

const layoutParts = (l: Layout): Part[] =>
  /(flex|grid)$/.test(l.display)
    ? [{ kind: null, text: [l.display, l.direction].filter(Boolean).join(' ') }, ...(l.gap ? [{ kind: 'gap' as const, text: `gap ${l.gap}` }] : [])]
    : [];

/** What is worth saying of the spacing, line by line. Zeros are left out. */
export function boxParts(box: BoxModel): Part[][] {
  const own = (['margin', 'border', 'padding'] as const).filter((kind) => !isZero(box[kind])).map((kind) => ({ kind, text: `${kind} ${sides(box[kind])}` }));
  const lines: Part[][] = [own, layoutParts(box)];
  if (box.parent) {
    // The parent's padding is not drawn, so it gets no colour.
    const parts: Part[] = [...layoutParts(box.parent), ...(isZero(box.parent.padding) ? [] : [{ kind: null, text: `padding ${sides(box.parent.padding)}` }])];
    lines.push(parts.map((p, i) => (i === 0 ? { ...p, text: `parent <${box.parent!.tag}>: ${p.text}` } : p)));
  }
  return lines.filter((line) => line.length > 0);
}

export const boxLines = (box: BoxModel): string[] => boxParts(box).map((line) => line.map((p) => p.text).join(' · '));

/** How much larger than its own size the element is shown. Styles do not know of a transform, the rectangle does. */
export function scaleOf(el: Element, r: { width: number; height: number }): { sx: number; sy: number } {
  // offsetWidth is rounded: less than a pixel is no scale.
  const scale = (shown: number, own: number | undefined) => (own && Math.abs(shown - own) >= 1 ? shown / own : 1);
  const { offsetWidth, offsetHeight } = el as Partial<HTMLElement>;
  return { sx: scale(r.width, offsetWidth), sy: scale(r.height, offsetHeight) };
}

export interface Ring {
  /** From the edges of the element (its border box) inwards; negative is outside. */
  inset: Sides;
  width: Sides;
}

/** Where to draw each area, for an element that is shown `sx` × `sy` times its own size. */
export function rings(box: BoxModel, sx: number, sy: number): Record<'margin' | 'border' | 'padding' | 'content', Ring> {
  const scale = (s: Sides) => s.map((n, i) => Math.max(0, n) * (i % 2 ? sx : sy)) as unknown as Sides;
  const add = (a: Sides, b: Sides) => a.map((n, i) => n + b[i]) as unknown as Sides;
  const [margin, border, padding] = [scale(box.margin), scale(box.border), scale(box.padding)];
  const none: Sides = [0, 0, 0, 0];
  return {
    margin: { inset: margin.map((n) => (n ? -n : 0)) as unknown as Sides, width: margin },
    border: { inset: none, width: border },
    padding: { inset: border, width: padding },
    content: { inset: add(border, padding), width: none },
  };
}
