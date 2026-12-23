# pick-notes

Pick elements on your dev page, write a short note on each, and send them all at once to your AI coding assistant.

0. A round button floats in the corner of the page (click: open or fold · drag: move · double-click: back to the corner). It also holds **Help** (shortcuts) and **Settings** (copy the sentence after sending, keep the notes, fold after sending, reset position).
1. Press **Alt+P** (or the crosshair button). Hover an element: a small card shows its component, source file and line, and its size.
1b. Not the element you meant? While picking, **↑** goes to the parent, **↓** back down (to where you came from, else the first child), **←/→** to the previous/next sibling, and **Enter** selects the highlighted one. Elements with no box are walked through, the keys never scroll the page, and a little mouse shake does not undo your choice.
1c. Above the note box the path to the element is shown (`body › main › section.card › h2`). Click a layer, or press **Alt+↑ / Alt+↓** in the note box, to make that layer the target instead; the layers you went up from stay in the list so you can go back down. (A note that already exists keeps its target.)
2. Click it, type what should change, press **⌘/Ctrl+Enter**. A numbered pin stays on the element. Repeat.
3. Press **Alt+Enter** (or Send). The batch is written to `.pick-notes/inbox.json` and `inbox.md`, and a sentence to paste into your AI chat is copied to the clipboard.

Notes you have not sent yet, and the text you are typing, are kept for the tab (`sessionStorage`): they survive a reload and hot updates while your AI edits the code. Each pin finds its element again by selector and text. When the element is gone, or it is not clear which one it is, the note stays in a list above the dock, marked "not found on the page now"; you can still edit and send it.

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

## Follow the notes (v2): state, CLI and the /pick skill

Every send also writes `.pick-notes/state.json`: one status per note (`new → reviewed → fixed → verified`, any step may end `failed`), with a summary and evidence. It starts again with each send. Only the CLI changes it:

```
pick-notes status [--json]                     the batch and each note's state
pick-notes next [--for review|fix] [--json]    the note to work on next
pick-notes mark <id> <status> --summary … --evidence …
```

Rules the CLI enforces: `verified` needs `--evidence` and only follows `fixed`; `reviewed`, `fixed` and `failed` need a `--summary`; a note never goes back to `new`.

`skills/pick/SKILL.md` is a Claude Code skill for it: `/pick` (or `/pick review`) reads each note's source, writes a plan and **changes nothing**, `/pick fix` edits and verifies with the project's own checks, `/pick status` shows progress. Install it by copying the folder:

```
cp -R skills/pick ~/.claude/skills/pick        # for every project
cp -R skills/pick <project>/.claude/skills/pick # for one project
```

Not yet: asking you to accept or reject a fixed note on the page, `/pick retry`, an MCP server, a Codex version.

## Dialogs and popovers

A native `<dialog>` opened with `showModal()` lives in the browser's top layer, above every `z-index`, and makes the rest of the page inert. The picker lives in the top layer too, moves into the open modal dialog (so it can be used there) and back out when it closes, and is raised again when a `[popover]` opens after it. Escape, when the picker uses it, does not also close your dialog.

## Safety

The receiving endpoint exists only in the dev server, answers only requests addressed to `localhost`/`127.0.0.1`/`[::1]`, caps the body at 256 KB and 100 notes, and writes only under `dir`, whose `.gitignore` is `*`.

## Develop

`bunx vitest run` (unit, CLI, skill); `bun run e2e` builds, then drives real Chromium against a small Svelte app in `test/fixture` and the built CLI, and checks reloads and hot updates on a temporary copy of it.
