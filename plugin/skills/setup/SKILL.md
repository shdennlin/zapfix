---
name: setup
description: Install zapfix into the Vite project you are in, so that elements can be picked on its dev page. Only when the user types /zapfix:setup or asks for zapfix to be installed.
argument-hint: "[path to the zapfix folder]"
disable-model-invocation: true
---

# Set up zapfix in this project

zapfix is not on npm yet. It is used from a folder on this machine: build it there, link it into the project, add it to the Vite config.

Reply in the language the user writes in.

## 1. Find the two folders

- **zapfix**: the argument, or else ask the user where their copy is. It is the folder whose `package.json` has `"name": "zapfix"`. Do not search the whole disk, and do not use a copy inside Claude's plugin cache: it moves with every update.
- **The app**: the folder with `vite.config.*` that the user means. With several, ask which one. Read its `CLAUDE.md` or `AGENTS.md` first and follow it.

Stop and say why when there is no Vite config, or Vite is older than 5. Below 6.3 it works, but the page is not held still while the user writes: tell them.

## 2. Build and link

In the zapfix folder: `bun install && bun run build`.

In the app folder: `ln -s <zapfix folder> node_modules/zapfix`. When something is already there, look at what it is and leave a working link alone. Do not add it to `package.json` or the lockfile: the path exists only on this machine.

## 3. Add the plugin to the Vite config

The link is not there on other machines or in CI, so the import must not be a fixed one. Add this to the config, keeping its other plugins and style:

```js
// Optional dev tool: ZAPFIX=1 turns it on. Skipped where zapfix is not linked (CI, other machines).
async function zapfixPlugin() {
  if (process.env.ZAPFIX !== '1') return null;
  try {
    const specifier = 'zapfix/vite';
    return (await import(/* @vite-ignore */ specifier)).zapfix();
  } catch (e) {
    console.warn('ZAPFIX=1 but zapfix could not be loaded:', e.message);
    return null;
  }
}
```

and `await zapfixPlugin()` as one entry of `plugins`. A config written as `defineConfig(({ mode }) => ({ ... }))` then needs an `async` function.

## 4. The skill for the notes

When you run from the plugin, the pick skill is already there (`/zapfix:pick` in Claude Code, `$zapfix:pick` in Codex): copy nothing. Without the plugin, copy `<zapfix folder>/plugin/skills/pick` to `<app>/.claude/skills/pick` for Claude Code, or `<app>/.agents/skills/pick` for Codex.

## 5. Check, then report

- `ZAPFIX=1` with the project's own build or config check still succeeds, and so does the same without it.
- `node -e "import('zapfix/vite').then(() => console.log('ok'))"` in the app folder prints `ok`.

Do not leave a dev server running, and do not commit unless asked.

Tell the user the files you changed, what you checked and what you did not, and how to start: `ZAPFIX=1 <the dev command>`, then **Alt+P** to pick, **⌘/Ctrl+Enter** to add a note, **Alt+Enter** to send, and `/zapfix:pick` here.
