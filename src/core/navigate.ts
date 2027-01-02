import { namedClasses } from './describe.js';

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface NavState {
  current: Element;
  /** The elements we came up from, nearest last, so a step down returns to where we were. */
  trail: readonly Element[];
}

export interface NavOptions {
  /** Whether an element takes room on the page. Default: its box has a width and a height. */
  sized?: (el: Element) => boolean;
  /** Elements that must never be reached (the picker's own). */
  ignore?: (el: Element) => boolean;
}

const hasBox = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

/**
 * The first descendant that takes room, looking through wrappers that do not (such as
 * `display: contents`). An ignored element is skipped whole, with everything inside it.
 */
function firstWithBox(el: Element, sized: (el: Element) => boolean, ignore: (el: Element) => boolean): Element | null {
  for (const child of el.children) {
    if (ignore(child)) continue;
    if (sized(child)) return child;
    const inner = firstWithBox(child, sized, ignore);
    if (inner) return inner;
  }
  return null;
}

/**
 * One step through the element tree: up to the parent, down to the child we came from (else the first
 * child), left and right to the previous or next sibling. Elements with no box (hidden wrappers) are
 * walked through (a hidden wrapper is passed on the way up and on the way down), `<html>` is never reached, and a step with nowhere to go returns the same state.
 */
export function step(state: NavState, dir: Direction, opts: NavOptions = {}): NavState {
  const sized = opts.sized ?? hasBox;
  const ignore = opts.ignore ?? (() => false);
  const ok = (el: Element) => !ignore(el) && sized(el);
  const { current, trail } = state;
  const html = current.ownerDocument.documentElement;

  if (dir === 'up') {
    let parent = current.parentElement;
    while (parent && parent !== html && !ok(parent)) parent = parent.parentElement;
    if (!parent || parent === html) return state;
    return { current: parent, trail: [...trail, current] };
  }

  if (dir === 'down') {
    const back = trail[trail.length - 1];
    if (back && back !== current && current.contains(back) && ok(back)) {
      return { current: back, trail: trail.slice(0, -1) };
    }
    const first = firstWithBox(current, sized, ignore);
    return first ? { current: first, trail: [] } : state;
  }

  let sibling = dir === 'left' ? current.previousElementSibling : current.nextElementSibling;
  while (sibling && !ok(sibling)) {
    sibling = dir === 'left' ? sibling.previousElementSibling : sibling.nextElementSibling;
  }
  return sibling ? { current: sibling, trail: [] } : state;
}

// ── Breadcrumb: the path to the chosen element, with the layers below it that we came up from ──

export interface Crumb {
  el: Element;
  label: string;
}

/** "section.card", "div#app", "h2": the tag, then the id or the first class, kept short. */
export function crumbLabel(el: Element): string {
  const tag = el.tagName.toLowerCase();
  if (el.id) return `${tag}#${el.id.length > 20 ? `${el.id.slice(0, 19)}…` : el.id}`;
  const cls = namedClasses(el.classList)[0];
  return cls ? `${tag}.${cls.length > 20 ? `${cls.slice(0, 19)}…` : cls}` : tag;
}

/**
 * The layers to show, from the top down: the ancestors of the chosen element (`<html>` and layers with
 * no box left out), the chosen element, and then the layers below it that a step up has remembered
 * (so after going up you can still go back down). `selected` is the index of the chosen element.
 */
export function breadcrumb(state: NavState, opts: NavOptions = {}): { crumbs: Crumb[]; selected: number } {
  const sized = opts.sized ?? hasBox;
  const ignore = opts.ignore ?? (() => false);
  const ok = (el: Element) => !ignore(el) && sized(el);
  const html = state.current.ownerDocument.documentElement;

  const above: Element[] = [];
  for (let p = state.current.parentElement; p && p !== html; p = p.parentElement) {
    if (ok(p)) above.unshift(p);
  }
  // The remembered layers, nearest first, each one inside the one before it.
  const below: Element[] = [];
  let from = state.current;
  for (const el of [...state.trail].reverse()) {
    if (el !== from && from.contains(el) && ok(el)) {
      below.push(el);
      from = el;
    }
  }
  const all = [...above, state.current, ...below];
  return { crumbs: all.map((el) => ({ el, label: crumbLabel(el) })), selected: above.length };
}

/** The state after choosing layer `index` of the breadcrumb: the layers below it are remembered. */
export function jumpTo(crumbs: readonly Crumb[], index: number): NavState {
  const target = crumbs[index];
  if (!target) throw new RangeError(`no layer ${index}`);
  return { current: target.el, trail: crumbs.slice(index + 1).map((c) => c.el).reverse() };
}

/** Which layers to show when there are too many: `max` of them around the chosen one. */
export function visibleWindow(count: number, selected: number, max: number): { start: number; end: number } {
  if (count <= max) return { start: 0, end: count };
  const start = Math.min(Math.max(selected - Math.floor(max / 2), 0), count - max);
  return { start, end: start + max };
}
