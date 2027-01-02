<p align="center"><img src="docs/images/logo.svg" alt="zapfix logo: a smiling lightning bolt whose tail is a pointer" width="160"></p>

# zapfix

[![npm](https://img.shields.io/npm/v/zapfix)](https://www.npmjs.com/package/zapfix)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![Vite 5 or later](https://img.shields.io/badge/vite-%E2%89%A5%205-646cff?logo=vite&logoColor=white)
![Claude Code plugin](https://img.shields.io/badge/Claude%20Code-plugin-d97757)
![Codex plugin](https://img.shields.io/badge/Codex-plugin-111111)

Pick elements on your dev page, write a short note on each, and send them all at once to your AI coding assistant.

**[Try it in your browser](https://shdennlin.github.io/zapfix/)**, nothing to install.

![Two notes are written on a page and sent, a terminal runs the fix command, then the space below the title and the gap between the cards get smaller](docs/images/demo.gif)

<sub>The page and the picker are real. The terminal and the edits your AI would make are scripted for the recording.</sub>

| Hover to see the source and the spacing | Write a note on each element | Updates wait while you write |
| --- | --- | --- |
| ![A card names the component, file and line of the hovered title, whose margin is drawn in orange](docs/images/pick.png) | ![A note box on a card, with the gap between the cards drawn in purple lines](docs/images/notes.png) | ![A notice says the page has updates, with an Apply now button](docs/images/updates-held.png) |

## Install

You need Vite 5 or later.

### With Claude Code (recommended)

Add this repository as a plugin marketplace and install the plugin:

```text
/plugin marketplace add https://github.com/shdennlin/zapfix.git
/plugin install zapfix@zapfix
```

Then open your app's project and let Claude set it up:

```text
/zapfix:setup
```

It installs the `zapfix` package, adds it to `vite.config` and checks the result.

### With Codex

Add the marketplace and install the plugin (needs a Codex CLI with `codex plugin`; tried with 0.180.0):

```sh
codex plugin marketplace add https://github.com/shdennlin/zapfix.git
codex plugin add zapfix@zapfix
```

Then, in a Codex chat opened in your app's project:

```text
$zapfix:setup
```

### By hand

```sh
npm i -D zapfix   # or: bun add -d zapfix
```

```js
// vite.config.js
import { zapfix } from 'zapfix/vite';
export default { plugins: [zapfix() /* , sveltekit() or react() */] };
```

The skills without the plugin, from your app's folder: `cp -R node_modules/zapfix/plugin/skills/pick .claude/skills/` for Claude Code, or `.agents/skills/` for Codex (then `/pick` or `$pick`). With another AI assistant, ask it to follow `node_modules/zapfix/plugin/skills/setup/SKILL.md`.

## Use

1. Start your dev server as usual.
2. On the page: **Alt+P** and click an element.
3. Type the change, **⌘/Ctrl+Enter**. Repeat for each thing you want changed.
4. **Alt+Enter** to send.
5. In your AI chat, run the pick skill to see the plan, then the same with `fix`.

| Claude Code | Codex | What it does |
| --- | --- | --- |
| `/zapfix:pick` | `$zapfix:pick` | Reads the notes and plans. Changes nothing. |
| `/zapfix:pick fix` | `$zapfix:pick fix` | Makes the changes and checks them. |
| `/zapfix:pick status` | `$zapfix:pick status` | Shows where each note stands. |

With a copied skill instead of the plugin, drop `zapfix:` (`/pick`, `$pick`).

Without a skill, paste the sentence that was copied when you sent. It is dev only: nothing of it ends up in a build.

## How it compares

Checked on 2027-01-02, from each project's README; none of the others was installed or tried. "—" means the README does not say, not that the tool cannot do it. Things change: check the project itself.

| Tool | Works with | Install | Notes reach your AI by | Screenshots | Progress per note | Stars · last push |
| --- | --- | --- | --- | --- | --- | --- |
| **zapfix** | Vite 5+ (Svelte, React, Vue, plain JS) | npm, then a Vite plugin (a setup skill does both) | files in the project + skill, or paste | no | yes, with evidence | new |
| [React Grab](https://github.com/aidenybai/react-grab) | React | one command: `npx grab@latest init` | copy one element (⌘C), paste | — | — | 7.8k · 2026-12-11 |
| [Agentation](https://github.com/benjitaylor/agentation) | React 18+ | npm, then add a component | paste, or MCP | — | — | 5.8k · 2026-12-05 |
| [Instruckt](https://github.com/joshcirre/instruckt) | Vue, Svelte, React, Livewire | npm, then a Vite plugin (Composer for Laravel) | paste, files, or MCP (Laravel, Tauri) | yes | notes can be dismissed | 66 · 2026-03-25 |
| [Agent UI Annotation](https://github.com/YeomansIII/agent-ui-annotation) | React, Vue, Svelte, Angular, plain JS | npm, then add a component | paste | — | — | 71 · 2026-08-18 |
| [AnnotaKit](https://github.com/nodestarQ/annotaKit) | Svelte 5 | npm, then add a component | paste, or MCP | — | through MCP | 12 · 2026-03-22 |

### Which one to pick

| What you want | Try |
| --- | --- |
| Hand one element to your AI, quickly | React Grab |
| A React app, with your AI receiving notes as you write them | Agentation |
| Screenshots with your notes, or a Laravel app | Instruckt |
| An Angular app | Agent UI Annotation |
| ⚡ **Mark many things at once and see which were really fixed** | **zapfix** |

Related library, not a note tool: [element-source](https://github.com/aidenybai/element-source) (453 stars) finds the source location of a DOM element in React, Vue, Svelte, Solid and Preact.

## More

<details>
<summary>All shortcuts and picking details</summary>

| Key or action | What it does |
| --- | --- |
| **Alt+P**, or the crosshair button | Start or stop picking |
| **↑** / **↓** | While picking: parent, or back down (else the first child) |
| **←** / **→** | While picking: previous or next sibling |
| **Enter** | While picking: select the highlighted element |
| **Alt+↑** / **Alt+↓** | In the note box: make the parent or child layer the target |
| **⌘/Ctrl+Enter** | Add the note |
| **Alt+Enter**, or Send | Send all notes |
| **Esc** | Stop picking or close |
| Round button | Click: open or fold · drag: move · double-click: back to the corner |

Elements with no box are walked through, the arrow keys never scroll the page, and a little mouse shake does not undo your choice. The path above the note box (`body › main › section.card › h2`) is clickable, and the layers you went up from stay in the list so you can go back down. A note that already exists keeps its target.

The small button next to the file opens it in your editor at that line. Vite finds the editor that is running (set `LAUNCH_EDITOR`, for example `LAUNCH_EDITOR=code`, to tell it which). Or choose one under **Open files in** in Settings: VS Code, VS Code Insiders, VSCodium or Zed. Your browser then opens it, and asks first. It is there when the framework's dev build names the file, so not with plain JavaScript.

A round button floats in the corner of the page. It also holds **Help** (shortcuts) and **Settings** (show spacing, hold page updates, which editor opens a file, copy the sentence after sending, keep the notes on the page, fold after sending, reset position).

While you pick, the element's margin, border, padding and content are drawn in the colours of the browser's DevTools, and the card gives the values. The purple lines are the gap of a flex or grid container, its own or its parent's: a space that looks too wide is often the parent's gap and not a margin. **Show spacing** in Settings turns the drawing and the values off; the notes carry them either way. Text that wraps over several lines gets a plain box.

</details>

<details>
<summary>What happens while your AI edits</summary>

Notes you have not sent yet, and the text you are typing, are kept for the tab (`sessionStorage`): they survive a reload and hot updates while your AI edits the code. Each pin finds its element again by selector and text. When the element is gone, or it is not clear which one it is, the note stays in a list above the dock, marked "not found on the page now"; you can still edit and send it.

While you pick or write, the page is not updated under you: hot updates and full reloads wait, and the dock says so. They are applied when you leave pick mode (or close the note box) and after a send; **Apply now** lets them in at once. Only this tab waits. It needs Vite 6.3 or later (older ones update the page as always) and can be turned off in Settings. The page you see may be behind the code, so the line of a note written then may be too.

A send is written to a folder of its own, `.zapfix/batches/<n>/`.

</details>

<details>
<summary>Options and Vite versions</summary>

Options: `dir` (default `.zapfix`), `toggleCode` (default `KeyP`, with Alt).

It needs Vite 5 or later (declared in `peerDependencies`): the picker comes in through a Vite plugin, so a page served by something else cannot use it. Vite 4 and older are not tested.

| Vite | Pick, write and send | Hold page updates while you pick or write |
| --- | --- | --- |
| 6.3 and later, 7, 8 | yes | yes |
| 5, 6.0 to 6.2 | yes | no: the page updates as always, your notes are kept |

Tested with Vite 5.4, 6.2, 6.4 and 8.4, and tried by hand with 7.3. How exactly a note names the source depends on the framework (next section).

</details>

<details>
<summary>What a note holds, by framework</summary>

The text you wrote, the element's source (`file:line:column` and the component chain where the framework's dev build says so), its test id and selector, class names, text, box, and spacing (margin, border, padding, layout and gap, also of its parent).

| Framework | Source |
| --- | --- |
| Svelte 5 | file, line, column, component chain (`__svelte_meta`) |
| React ≤ 18 | file, line, column (`_debugSource`), component chain |
| React 19 | file, line, column, component chain (React drops the place, so the plugin keeps it) |
| Vue 3 | file (the single-file component, no line), component chain |
| anything else | test id, selector, text, box |

</details>

<details>
<summary>Note states, CLI and the /pick skill</summary>

Every send is kept apart, so you can go on writing notes while your AI works on the earlier ones:

```
.zapfix/batches/3/
  notes.json   what you sent
  notes.md     the same, to read
  state.json   the progress: one status per note, with a summary and evidence
```

A note goes `new → reviewed → fixed → verified`; any step may end `failed`, and `dropped` is for a note you do not want any more. Notes are numbered through the whole project (the second send goes on where the first one ended), so `#5` is all you or your AI need to name one. If you keep the notes on the page after sending, their pins show that number, and only new or changed notes are sent the next time. Only the CLI changes the state:

```
zapfix status [--all] [--json]             what has work left, and the latest send (--all: every send)
zapfix next [--for review|fix] [--json]    the note to work on next
zapfix mark <id> <status> --summary … --evidence …
zapfix drop <id>…                          notes that are not wanted any more
```

Rules the CLI enforces: `verified` needs `--evidence` and only follows `fixed`; `reviewed`, `fixed` and `failed` need a `--summary`; a note never goes back to `new`. A new fix needs new evidence: `fixed` and `failed` clear what was there. A verified note that is not right after all goes to `failed` first; when the CLI refuses a step, it says which one comes first. `next` takes the oldest send first and gives failed notes last, so a note that keeps failing holds up nothing.

The files of the first version (`inbox.json`, `inbox.md`, `state.json`, `history/`) are not read any more, and not removed either.

`plugin/skills/pick/SKILL.md` is the skill for it: `/pick` (or `/pick review`) reads each note's source, writes a plan and **changes nothing**, `/pick fix` edits and verifies with the project's own checks, `/pick status` shows progress.

Not yet: asking you to accept or reject a fixed note on the page, `/pick retry`, an MCP server.

</details>

<details>
<summary>Dialogs, popovers and safety</summary>

A native `<dialog>` opened with `showModal()` lives in the browser's top layer, above every `z-index`, and makes the rest of the page inert. The picker lives in the top layer too, moves into the open modal dialog (so it can be used there) and back out when it closes, and is raised again when a `[popover]` opens after it. Escape, when the picker uses it, does not also close your dialog.

The receiving endpoint exists only in the dev server, answers only this machine (the connection comes from a loopback address, is addressed to `localhost`/`127.0.0.1`/`[::1]`, and carries no `X-Forwarded-For` or `Forwarded`), caps the body at 256 KB and 100 notes, and writes only under `dir`, whose `.gitignore` is `*`. The dev server does not serve that folder.

So sending gives a 403 from another device, through a proxy or tunnel that adds those headers, and when the dev server runs in a container that sees your browser at another address. A tunnel or proxy on your machine that adds neither header cannot be told from you: do not open one to people you do not trust.

</details>

<details>
<summary>Develop</summary>

`bun run demo` makes the pictures at the top of this page again from the app in `demo/app` (it needs ffmpeg).

`bun run site` opens the playground (`site/`) on http://localhost:5190/zapfix/: a dashboard, and something to pick for each case, such as spacing, menus, dialogs, lists and a page that changes. There it runs the real plugin, so notes are written to `site/.zapfix/`. The same page is published to GitHub Pages on every push to `main`; it has no dev server behind it, so it shows what your AI would get in place of writing it to a file.

`bunx vitest run` (unit, CLI, skill, plugin manifests); `bun run e2e` builds, then drives real Chromium against a small Svelte app in `test/fixture` and the built CLI, and checks reloads, hot updates and holding them on temporary copies of it and of a small SvelteKit app in `test/fixture-kit`.

`bun run e2e:frameworks` does the same steps with React 19 (on Vite 8, and on Vite 7 with `@vitejs/plugin-react` 5), React 18, Vue and plain JavaScript, and checks how exactly each one names the source (the table under "What a note holds, by framework"); on Vite 5.4 and 6.2 it checks that holding updates is left out. One or some of them: `bun run e2e:frameworks react19 vue` (`react19`, `react19vite7`, `react18`, `vue`, `js`, `vite54`, `vite62`). They live in `test/frameworks` with a `package.json` and lockfile of their own, installed by that command.

</details>

## License

[MIT](LICENSE)
