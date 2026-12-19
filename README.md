# pick-notes

Pick elements on your dev page, write a short note on each, and send them all at once to your AI coding assistant.

0. A round button floats in the corner of the page (click: open or fold · drag: move · double-click: back to the corner). It also holds **Help** (shortcuts) and **Settings** (copy the sentence after sending, keep the notes, fold after sending, reset position).
1. Press **Alt+P** (or the crosshair button). Hover an element: a small card shows its component, source file and line, and its size.
2. Click it, type what should change, press **⌘/Ctrl+Enter**. A numbered pin stays on the element. Repeat.
3. Press **Alt+Enter** (or Send). The batch is written to `.pick-notes/inbox.json` and `inbox.md`, and a sentence to paste into your AI chat is copied to the clipboard.

Dev only: it is injected by a Vite plugin that applies to `vite serve`, never to a build.

## Use (Vite, SvelteKit, React + Vite)

```js
// vite.config.js
import { pickNotes } from 'pick-notes/vite';
export default { plugins: [pickNotes() /* , sveltekit() or react() */] };
```

Options: `dir` (default `.pick-notes`), `toggleCode` (default `KeyP`, with Alt).

## What a note holds

The text you wrote, the element's source (`file:line:column` and the component chain where the framework's dev build says so), its test id and selector, class names, text, and box.

| Framework | Source |
| --- | --- |
| Svelte 5 | file, line, column, component chain (`__svelte_meta`) |
| React ≤ 18 | file, line (`_debugSource`), component chain |
| React 19 | component chain only (React removed `_debugSource`) |
| Vue 3 | single-file component, component chain |
| anything else | test id, selector, text, box |

## Safety

The receiving endpoint exists only in the dev server, answers only requests addressed to `localhost`/`127.0.0.1`/`[::1]`, caps the body at 256 KB and 100 notes, and writes only under `dir`, whose `.gitignore` is `*`.

## Develop

`bun test` is `bunx vitest run` (unit); `bun run e2e` builds, then drives real Chromium against a small Svelte app in `test/fixture`.
