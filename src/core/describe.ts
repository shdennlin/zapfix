import type { Target } from '../types.js';
import { readBox } from './box.js';
import { textOf } from './draft.js';

const esc = (v: string) => v.replace(/["\\]/g, '\\$&');

// Made by Svelte to keep a component's styles apart: `s-` and a base64 hash in vite-plugin-svelte, `svelte-` elsewhere.
const MADE_CLASS = /^(s-(?=.*[A-Z\d])[\w-]{12}|svelte-[a-z\d]{5,8})$/;

/** The classes that say something to a person. (The note itself keeps them all.) */
export const namedClasses = (classes: Iterable<string>): string[] => [...classes].filter((c) => !MADE_CLASS.test(c));

/** A selector a person can read: the test id when there is one, else a short path with positions. */
export function selectorOf(el: Element): string {
  const testid = el.getAttribute('data-testid');
  if (testid) return `[data-testid="${esc(testid)}"]`;
  const parts: string[] = [];
  for (let e: Element | null = el, depth = 0; e && e !== e.ownerDocument.documentElement && depth < 4; e = e.parentElement, depth++) {
    const id = e.getAttribute('id');
    if (id && !/\d{4,}/.test(id)) {
      parts.unshift(`#${CSS.escape(id)}`);
      break;
    }
    const tid = e.getAttribute('data-testid');
    if (tid && e !== el) {
      parts.unshift(`[data-testid="${esc(tid)}"]`);
      break;
    }
    const tag = e.tagName.toLowerCase();
    const same = e.parentElement ? [...e.parentElement.children].filter((c) => c.tagName === e!.tagName) : [];
    parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(e) + 1})` : tag);
  }
  return parts.join(' > ');
}

export function describeElement(el: Element): Target {
  const r = el.getBoundingClientRect();
  return {
    selector: selectorOf(el),
    testid: el.getAttribute('data-testid'),
    tag: el.tagName.toLowerCase(),
    classes: [...el.classList].slice(0, 12),
    text: textOf(el),
    rect: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) },
    box: readBox(el),
  };
}
