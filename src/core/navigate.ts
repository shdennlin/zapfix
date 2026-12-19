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
