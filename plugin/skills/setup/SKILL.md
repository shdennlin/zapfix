---
name: setup
description: Install zapfix into the Vite project you are in, so that elements can be picked on its dev page. Only when the user types /zapfix:setup or asks for zapfix to be installed.
disable-model-invocation: true
---

# Set up zapfix in this project

Install the `zapfix` package from npm and add its plugin to the Vite config.

Reply in the language the user writes in.

## 1. Find the app

The folder with `vite.config.*` that the user means. With several, ask which one. Read its `CLAUDE.md` or `AGENTS.md` first and follow it.

Stop and say why when there is no Vite config, or Vite is older than 5. Below 6.3 it works, but the page is not held still while the user writes: tell them.

## 2. Install

As a dev dependency, with the project's own package manager (its lockfile tells which): `bun add -d zapfix`, `pnpm add -D zapfix`, `yarn add -D zapfix` or `npm i -D zapfix`.

When `zapfix` is already there, leave it. When `node_modules/zapfix` is a link to a folder on this machine, ask before you replace it.

## 3. Add the plugin to the Vite config

Keep the other plugins and the style of the file:

```js
import { zapfix } from 'zapfix/vite';

export default defineConfig({
  plugins: [/* the ones that are there */ zapfix()],
});
```

It runs with the dev server only and puts nothing in a build.

## 4. The skill for the notes

When you run from the plugin, the pick skill is already there (`/zapfix:pick` in Claude Code, `$zapfix:pick` in Codex): copy nothing. Without the plugin, copy `node_modules/zapfix/plugin/skills/pick` to `.claude/skills/pick` for Claude Code, or `.agents/skills/pick` for Codex.

## 5. Check, then report

- The project's own build or config check still succeeds.
- `node -e "import('zapfix/vite').then(() => console.log('ok'))"` in the app folder prints `ok`.

Do not leave a dev server running, and do not commit unless asked.

Tell the user the files you changed, what you checked and what you did not, and how to start: the usual dev command, then **Alt+P** to pick, **⌘/Ctrl+Enter** to add a note, **Alt+Enter** to send, and `/zapfix:pick` here.
