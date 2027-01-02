import { createCollector } from '../core/batch.js';
import { boxParts, readBox, rings, scaleOf } from '../core/box.js';
import { describeElement, namedClasses } from '../core/describe.js';
import { locate, parseDraft, type Draft, type OpenNote } from '../core/draft.js';
import { EDITORS, editorUrl } from '../core/editor.js';
import { extendBy, gapsOf } from '../core/gaps.js';
import { createHold, type Hot } from '../core/hold.js';
import { breadcrumb, jumpTo, step, visibleWindow, type Direction, type NavState } from '../core/navigate.js';
import { placeBeside } from '../core/place.js';
import { resolveSource, sourceLabel } from '../core/resolve.js';
import type { Batch, BoxModel, Note, SourceRef } from '../types.js';

/** What became of a batch: the numbers its notes got, and what to paste to the AI. */
export interface Sent {
  path: string;
  count: number;
  ids: number[];
  prompt: string;
}

export interface StartOptions {
  endpoint: string;
  /** `KeyboardEvent.code` that toggles pick mode together with Alt. */
  toggleCode: string;
  /** Folder the batches are written to, shown in Settings. */
  dir: string;
  /** Vite's address that opens a file in the editor. Without it there is no button for that. */
  editor?: string;
  /** The folder the dev server runs in: what a relative file is relative to. */
  cwd?: string;
  /** Takes the batch in place of the dev server: for a page that has none, such as the one in site/. */
  send?: (batch: Batch) => Promise<Sent>;
}

interface Settings {
  /** Show margin, border and padding of the element, as the browser's DevTools do. */
  showSpacing: boolean;
  /** Copy the sentence for the AI to the clipboard after a send. */
  copyPrompt: boolean;
  /** Keep the notes (and their pins) after a send instead of clearing them. */
  keepNotes: boolean;
  /** Fold the dock back into the round button after a send. */
  collapseAfterSend: boolean;
  /** Keep Vite's updates back while picking or writing. */
  holdUpdates: boolean;
  /** Which editor opens a file: a key of EDITORS. */
  editor: string;
}

const HOST_ATTR = 'data-zapfix';
const KEY = { settings: 'zapfix:settings', open: 'zapfix:open', position: 'zapfix:position' };
// Per tab, and gone with it: what was not sent yet.
const DRAFT_KEY = 'zapfix:draft';
const DEFAULTS: Settings = { showSpacing: true, copyPrompt: true, keepNotes: false, collapseAfterSend: false, holdUpdates: true, editor: 'auto' };

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font: 12px/1.45 ui-sans-serif, system-ui, sans-serif; }
kbd { font: 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background: #1d2535; border: 1px solid #34405a; border-bottom-width: 2px; border-radius: 4px; padding: 0 5px; color: #cdd5e1; }
.hl { position: fixed; pointer-events: none; border: 1.5px solid #5b9dff; background: rgba(91,157,255,.14); border-radius: 3px; z-index: 1; display: none; box-shadow: 0 0 0 1px rgba(10,14,22,.6); }
.hl i { display: none; position: absolute; border: 0 solid; }
.hl.spacing { border: 0; background: none; border-radius: 0; box-shadow: none; }
.hl.spacing i { display: block; }
/* The colours of the browser's DevTools, so there is nothing new to learn. */
.hl .margin { border-color: rgba(246,178,107,.66); }
.hl .border { border-color: rgba(255,229,153,.66); }
.hl .padding { border-color: rgba(147,196,125,.55); }
.hl .gap { background: repeating-linear-gradient(135deg, rgba(127,32,210,.7) 0 1px, rgba(127,32,210,.12) 1px 6px); }
.hl .content { background: rgba(111,168,220,.66); }
.spacing-text { color: #cdd5e1; font-variant-numeric: tabular-nums; }
.spacing-text:empty { display: none; }
.spacing-text div, .spacing-text span { font: inherit; }
.spacing-text span { white-space: nowrap; }
.card .spacing-text { margin-top: 4px; padding-top: 4px; border-top: 1px solid #2c3647; }
.pop .spacing-text { margin-bottom: 6px; }
.k::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 4px; border-radius: 2px; background: var(--k); }
.k.margin { --k: #f6b26b; } .k.border { --k: #ffe599; } .k.padding { --k: #93c47d; } .k.content { --k: #6fa8dc; } .k.gap { --k: repeating-linear-gradient(135deg, #b98af0 0 1px, #4a2a78 1px 3px); }
.card { position: fixed; pointer-events: none; z-index: 3; display: none; max-width: 380px; background: #111723; color: #e8ecf2; border: 1px solid #2c3647; border-radius: 10px; padding: 7px 10px; box-shadow: 0 10px 26px rgba(0,0,0,.55); }
.card .name { font-weight: 700; font-size: 13px; color: #7fb4ff; }
.card .file { color: #98a1ae; overflow-wrap: anywhere; }
.card .meta { color: #8a94a3; font-variant-numeric: tabular-nums; }
.pin { position: fixed; width: 20px; height: 20px; margin: -10px 0 0 -10px; border-radius: 50%; background: #4c8dff; color: #fff; font-weight: 700; text-align: center; line-height: 20px; cursor: pointer; z-index: 2; border: 0; padding: 0; box-shadow: 0 1px 4px rgba(0,0,0,.4); }
.pin.sent { width: auto; min-width: 20px; padding: 0 5px; border-radius: 10px; background: #4a5568; }
.pop { position: fixed; z-index: 4; width: 280px; background: #1b212b; color: #e8ecf2; border: 1px solid #414a59; border-radius: 8px; padding: 8px; box-shadow: 0 8px 24px rgba(0,0,0,.45); }
.at { display: flex; align-items: flex-start; gap: 4px; margin-bottom: 6px; }
.pop .where { color: #98a1ae; overflow-wrap: anywhere; }
.edit { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; margin: -3px 0; padding: 0; border: 0; border-radius: 5px; background: none; color: #98a1ae; cursor: pointer; }
.edit:hover, .edit:focus-visible { background: #2c3647; color: #fff; }
.edit[hidden] { display: none; }
.crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 1px 2px; margin-bottom: 6px; }
.crumb { background: none; border: 1px solid transparent; border-radius: 5px; color: #98a1ae; font-size: 11px; padding: 1px 5px; cursor: pointer; }
.crumb:hover { color: #e8ecf2; background: #1d2535; }
.crumb[aria-current="true"] { color: #fff; background: #25417a; border-color: #4c8dff; }
.crumbs .then, .crumbs .dots { color: #98a1ae; font-size: 11px; }
.pop textarea { width: 100%; height: 64px; resize: vertical; background: #0e1117; color: inherit; border: 1px solid #414a59; border-radius: 6px; padding: 6px; }
.row { display: flex; gap: 6px; justify-content: flex-end; margin-top: 6px; }
button.b { background: #232a36; color: #e8ecf2; border: 1px solid #414a59; border-radius: 6px; padding: 4px 10px; cursor: pointer; }
button.b.primary { background: #4c8dff; border-color: #4c8dff; color: #fff; }
button.b:disabled { opacity: .5; cursor: default; }

.tray { position: fixed; right: 16px; bottom: 16px; z-index: 5; }
.bar { display: flex; align-items: center; gap: 4px; background: #111723; color: #e8ecf2; border: 1px solid #2c3647; border-radius: 999px; padding: 4px; box-shadow: 0 10px 28px rgba(0,0,0,.5); }
.tray:not(.open) .bar { background: none; border: 0; box-shadow: none; padding: 0; }
.tray:not(.open) .bar > :not(.fab) { display: none; }
.sep { width: 1px; height: 18px; background: #2c3647; margin: 0 2px; }
.fab { position: relative; flex: none; width: 38px; height: 38px; border-radius: 50%; border: 2px solid transparent; padding: 0; cursor: grab; touch-action: none; color: #e8ecf2;
  background: linear-gradient(#151c2b, #151c2b) padding-box, conic-gradient(from 200deg, #35d0ba, #4c8dff, #a56bff, #35d0ba) border-box;
  display: inline-flex; align-items: center; justify-content: center; box-shadow: 0 6px 18px rgba(0,0,0,.5); transition: opacity .15s, transform .15s; }
.tray:not(.open):not(.picking) .fab { opacity: .6; }
.fab:hover { opacity: 1 !important; transform: scale(1.06); }
.tray.dragging .fab { cursor: grabbing; transform: scale(1.1); }
.tray.picking .fab { animation: pulse 1.5s ease-out infinite; }
@keyframes pulse { 0% { box-shadow: 0 0 0 0 rgba(76,141,255,.55); } 100% { box-shadow: 0 0 0 12px rgba(76,141,255,0); } }
@media (prefers-reduced-motion: reduce) { .tray.picking .fab { animation: none; box-shadow: 0 0 0 4px rgba(76,141,255,.4); } .fab { transition: none; } }
.badge { position: absolute; top: -6px; right: -6px; min-width: 17px; height: 17px; padding: 0 4px; border-radius: 9px; background: #f0a54a; color: #241600; font-weight: 700; font-size: 10px; line-height: 17px; text-align: center; border: 2px solid #111723; }
.badge:empty { display: none; }
.icon { width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center; border-radius: 50%; border: 1px solid transparent; background: transparent; color: #98a1ae; cursor: pointer; padding: 0; }
.icon:hover:not(:disabled) { background: #1d2535; color: #e8ecf2; }
.icon:disabled { opacity: .35; cursor: default; }
.icon.on { background: #4c8dff; color: #fff; box-shadow: 0 0 0 3px rgba(76,141,255,.3); }
.icon[aria-expanded="true"] { background: #1d2535; color: #fff; }
.send { height: 28px; border-radius: 999px; border: 0; padding: 0 12px; background: #4c8dff; color: #fff; font-weight: 600; cursor: pointer; }
.send:disabled { background: #232a36; color: #5f6876; cursor: default; }
.above { position: absolute; right: 0; bottom: calc(100% + 8px); width: 320px; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; pointer-events: none; }
.above > * { pointer-events: auto; }
.lost { list-style: none; margin: 0; padding: 4px; max-height: 40vh; overflow: auto; background: #111723; border: 1px solid #8a6a35; border-radius: 8px; box-shadow: 0 6px 18px rgba(0,0,0,.4); }
.lost:empty, .tray:not(.open) .lost, .tray.panel-open .lost { display: none; }
.lost button { display: grid; grid-template-columns: auto 1fr; gap: 0 8px; width: 100%; text-align: left; background: none; border: 0; border-radius: 5px; padding: 4px 6px; color: #e8ecf2; cursor: pointer; }
.lost button:hover { background: #1d2535; }
.lost b { grid-row: span 2; font-weight: 700; color: #f0a54a; }
.lost .t { overflow-wrap: anywhere; }
.lost .why { color: #f0a54a; }
.waiting { display: flex; align-items: center; gap: 8px; max-width: 320px; background: #111723; color: #cdd5e1; border: 1px solid #34507f; border-radius: 8px; padding: 6px 6px 6px 10px; box-shadow: 0 6px 18px rgba(0,0,0,.4); }
.waiting button { flex: none; }
.waiting[hidden], .tray.panel-open .waiting { display: none; }
.msg { max-width: 320px; background: #111723; color: #cdd5e1; border: 1px solid #2c3647; border-radius: 8px; padding: 6px 10px; box-shadow: 0 6px 18px rgba(0,0,0,.4); }
.msg:empty, .tray.panel-open .msg { display: none; }
.panel { position: absolute; right: 0; bottom: calc(100% + 10px); width: 300px; background: #111723; color: #cdd5e1; border: 1px solid #2c3647; border-radius: 12px; padding: 12px 14px; box-shadow: 0 14px 34px rgba(0,0,0,.55); display: none; }
.panel.show { display: block; }
.panel h3 { margin: 0 0 8px; font-size: 13px; color: #e8ecf2; }
.panel ol { margin: 0 0 10px; padding-left: 18px; color: #98a1ae; }
.panel .keys { display: grid; grid-template-columns: auto 1fr; gap: 5px 10px; align-items: center; margin: 0 0 8px; }
.panel .note { color: #8a94a3; margin: 8px 0 0; word-break: break-all; }
.panel[data-panel="settings"] { width: 330px; max-height: calc(100vh - 90px); overflow: auto; }
.panel fieldset { border: 0; margin: 0; padding: 0; }
.panel fieldset + fieldset { margin-top: 10px; padding-top: 10px; border-top: 1px solid #2c3647; }
.panel legend { float: left; width: 100%; padding: 0; margin-bottom: 2px; color: #98a1ae; font-size: 11px; font-weight: 600; }
.panel .opt { clear: both; display: grid; grid-template-columns: 1fr auto; gap: 0 12px; align-items: center; padding: 6px 0; }
.panel label.opt { cursor: pointer; }
.panel .opt b { color: #e8ecf2; font-weight: 500; }
.panel .opt small { grid-column: 1; color: #98a1ae; font-size: 11px; }
.panel .opt input, .panel .opt button, .panel .opt select { grid-column: 2; grid-row: 1 / span 2; }
.panel .opt select { padding: 4px 6px; border: 1px solid #414a59; border-radius: 6px; background: #232a36; color: #e8ecf2; color-scheme: dark; cursor: pointer; }
.panel .opt select:focus-visible { outline: 2px solid #f0a54a; outline-offset: 2px; }
.panel .opt input { appearance: none; position: relative; width: 30px; height: 18px; margin: 0; border-radius: 9px; background: #4a5568; cursor: pointer; transition: background .15s; }
.panel .opt input::before { content: ''; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: #fff; transition: transform .15s; }
.panel .opt input:checked { background: #4c8dff; }
.panel .opt input:checked::before { transform: translateX(12px); }
.panel .opt input:focus-visible { outline: 2px solid #f0a54a; outline-offset: 2px; }
.panel .legend { display: flex; gap: 10px; margin: 0 0 4px; color: #98a1ae; font-size: 11px; }
.panel .legend span { font: inherit; }
@media (prefers-reduced-motion: reduce) { .panel .opt input, .panel .opt input::before { transition: none; } }
`;

const loadJson = <T>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
};
const saveJson = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage may be blocked; the picker still works for this page load */
  }
};
const loadDraft = (): Draft | null => {
  try {
    return parseDraft(sessionStorage.getItem(DRAFT_KEY));
  } catch {
    return null;
  }
};
const storeDraft = (draft: Draft) => {
  try {
    if (draft.notes.length || draft.open) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* storage may be blocked or full; the notes are still in memory */
  }
};

/** The settings that are on or off. */
type Switch = Exclude<keyof Settings, 'editor'>;
const option = (key: Switch, name: string, hint: string) =>
  `<label class="opt"><b>${name}</b><small>${hint}</small><input type="checkbox" role="switch" data-setting="${key}"></label>`;

/** `hot` is given only when Vite's updates can be kept back (see core/hold.ts). */
export function start(options: StartOptions, hot?: Hot) {
  if (document.querySelector(`[${HOST_ATTR}]`)) return;
  const draft = loadDraft();
  const collector = createCollector(draft ?? undefined);
  const elements = new Map<number, Element>();
  const settings: Settings = { ...DEFAULTS, ...loadJson<Partial<Settings>>(KEY.settings, {}) };
  const hotkey = options.toggleCode.replace(/^(Key|Digit)/, '');

  const host = document.createElement('div');
  host.setAttribute(HOST_ATTR, '');
  // Above everything the page can draw: the page's own dropdowns and dialogs use z-index values far
  // beyond the few the picker needs. The host is a zero-size fixed box, so it covers nothing itself.
  host.style.cssText =
    'position:fixed;inset:auto;top:0;left:0;width:0;height:0;margin:0;padding:0;border:0;overflow:visible;background:transparent;z-index:2147483647;';
  // A native <dialog> opened with showModal() and any [popover] live in the browser's top layer, above every
  // z-index, and a modal dialog makes the rest of the page inert. So the picker is in the top layer too, and
  // while a modal dialog is open it lives inside that dialog (see placeHost).
  host.setAttribute('popover', 'manual');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${CSS}</style>
    <div class="hl"><i class="margin"></i><i class="border"></i><i class="padding"></i><i class="content"></i></div><div class="card"><div class="name"></div><div class="file"></div><div class="meta"></div><div class="spacing-text"></div></div><div class="pins"></div>
    <div class="tray"><div class="above"><ul class="lost" aria-label="Notes whose element is not on the page"></ul><div class="waiting" role="status" hidden><span>The page has updates. They are applied when you are done.</span><button class="b" data-act="apply">Apply now</button></div><div class="msg" role="status"></div></div>
      <div class="panel" data-panel="help" role="dialog" aria-label="Help">
        <h3>Zapfix</h3>
        <ol><li>Pick an element on the page.</li><li>Write what should change; add as many as you like.</li><li>Send them all at once, then paste the copied sentence to your AI.</li></ol>
        <div class="keys">
          <span><kbd>Alt</kbd>+<kbd>${hotkey}</kbd></span><span>Start or stop picking</span>
          <span><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd></span><span>While picking: parent, child, previous, next element</span>
          <span><kbd>Enter</kbd></span><span>While picking: select the highlighted element</span>
          <span><kbd>Alt</kbd>+<kbd>↑</kbd>/<kbd>↓</kbd></span><span>In the note box: parent or child layer (or click a layer above it)</span>
          <span><kbd>⌘</kbd>/<kbd>Ctrl</kbd>+<kbd>Enter</kbd></span><span>Add the note</span>
          <span><kbd>Alt</kbd>+<kbd>Enter</kbd></span><span>Send all notes</span>
          <span><kbd>Esc</kbd></span><span>Stop picking or close</span>
          <span>Round button</span><span>Click: open or close · drag: move · double-click: reset</span>
        </div>
        <p class="note">Dev only: this panel is not part of your build.</p>
      </div>
      <div class="panel" data-panel="settings" role="dialog" aria-label="Settings">
        <h3>Settings</h3>
        <fieldset><legend>While picking</legend>
          ${option('showSpacing', 'Show spacing', 'Margin, border, padding and gap, as in DevTools')}
          <div class="legend"><span class="k margin">margin</span><span class="k border">border</span><span class="k padding">padding</span><span class="k content">content</span><span class="k gap">gap</span></div>
          ${hot ? option('holdUpdates', 'Hold page updates', 'The page does not change while you pick or write') : ''}
          ${options.editor ? `<label class="opt"><b>Open files in</b><small>Auto takes the editor that is running</small><select data-choice="editor">${EDITORS.map((e) => `<option value="${e.key}">${e.name}</option>`).join('')}</select></label>` : ''}
        </fieldset>
        <fieldset><legend>After sending</legend>
          ${option('copyPrompt', 'Copy the sentence for my AI', 'Ready to paste into the chat')}
          ${option('keepNotes', 'Keep the notes on the page', 'Otherwise the list starts empty again')}
          ${option('collapseAfterSend', 'Fold into the round button', 'Puts the toolbar away')}
        </fieldset>
        <fieldset><legend>Toolbar</legend>
          <div class="opt"><b>Position</b><small>Drag the round button to move it</small><button class="b" data-act="reset-position">Reset</button></div>
        </fieldset>
        <p class="note">Notes are written to <b class="dir"></b>/batches</p>
      </div>
      <div class="bar">
        <button class="icon" data-act="pick" aria-pressed="false" title="Pick an element (Alt+${hotkey})" aria-label="Pick an element">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="4.2"/><path d="M8 1v3M8 12v3M1 8h3M12 8h3"/></svg></button>
        <button class="send" data-act="send">Send</button>
        <button class="icon" data-act="clear" title="Clear all notes" aria-label="Clear all notes">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8"/></svg></button>
        <span class="sep"></span>
        <button class="icon" data-act="help" aria-expanded="false" title="Help" aria-label="Help">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6.3"/><path d="M6.2 6.2a1.9 1.9 0 1 1 2.6 1.8c-.5.3-.8.7-.8 1.3M8 11.6v.1"/></svg></button>
        <button class="icon" data-act="settings" aria-expanded="false" title="Settings" aria-label="Settings">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M2 4.5h7M12 4.5h2M2 11.5h2M7 11.5h7"/><circle cx="10.5" cy="4.5" r="1.6"/><circle cx="5.5" cy="11.5" r="1.6"/></svg></button>
        <button class="fab" data-act="fab" aria-expanded="false" title="Zapfix: click to open, drag to move, double-click to reset" aria-label="Zapfix">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="14" height="14" rx="3.5" stroke-dasharray="2.6 2.4"/><circle cx="10" cy="10" r="2.2" fill="currentColor" stroke="none"/><path d="M10 1v3M10 16v3M1 10h3M16 10h3"/></svg>
          <span class="badge"></span></button>
      </div>
    </div>`;
  document.documentElement.appendChild(host);
  const canPopover = typeof host.showPopover === 'function';
  const modalDialog = () => [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].filter((d) => d.matches(':modal')).pop() ?? null;
  // An auto popover closes on a press anywhere outside it, by DOM position and not by what is on top: a note
  // box outside it closes it as soon as it is clicked. So the picker moves inside the open one.
  const autoPopover = () =>
    [...document.querySelectorAll<HTMLElement>('[popover]:popover-open')]
      .filter((el) => el !== host && el.popover !== 'manual')
      .pop() ?? null;
  function placeHost() {
    const parent: Element = (canPopover ? autoPopover() : null) ?? modalDialog() ?? document.documentElement;
    const moved = host.parentElement !== parent;
    if (moved) parent.appendChild(host);
    if (canPopover) {
      try {
        if (host.matches(':popover-open')) host.hidePopover();
        host.showPopover(); // the last one shown is the topmost of the top layer
      } catch {
        /* not connected yet, or the browser refuses: the z-index above still works for ordinary pages */
      }
    }
    // Moving the host takes the focus away: give it back to the note box, so typing can go on.
    if (moved) root.querySelector<HTMLTextAreaElement>('.pop textarea')?.focus();
    // A dialog with a transform would carry the fixed box away from the window's corner: undo that.
    host.style.transform = '';
    const r = host.getBoundingClientRect();
    if (r.left || r.top) host.style.transform = `translate(${-r.left}px,${-r.top}px)`;
  }
  let placing = 0;
  const schedulePlace = () => {
    cancelAnimationFrame(placing);
    placing = requestAnimationFrame(placeHost);
  };
  placeHost();
  new MutationObserver(schedulePlace).observe(document, { subtree: true, attributes: true, attributeFilter: ['open'] });
  // Inside a page's dialog or popover, the picker goes with it when the page takes that away.
  new MutationObserver(() => {
    if (!host.isConnected) schedulePlace();
  }).observe(document, { subtree: true, childList: true });
  document.addEventListener('toggle', schedulePlace, true); // a [popover] opened after us
  document.addEventListener('close', schedulePlace, true); // a dialog closed

  const $ = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T;
  const hl = $('.hl');
  const card = $('.card');
  const pins = $('.pins');
  const tray = $('.tray');
  const fab = $<HTMLButtonElement>('.fab');
  const badge = $('.badge');
  const msgEl = $('.msg');
  const lostEl = $('.lost');
  const pickBtn = $<HTMLButtonElement>('[data-act="pick"]');
  const sendBtn = $<HTMLButtonElement>('.send');
  const clearBtn = $<HTMLButtonElement>('[data-act="clear"]');
  const helpBtn = $<HTMLButtonElement>('[data-act="help"]');
  const settingsBtn = $<HTMLButtonElement>('[data-act="settings"]');
  const panels = { help: $('[data-panel="help"]'), settings: $('[data-panel="settings"]') };
  $('.dir').textContent = options.dir;

  let picking = false;
  let open = loadJson<boolean>(KEY.open, false);
  let panel: 'help' | 'settings' | null = null;
  let popover: HTMLElement | null = null;
  // The note box that is open: what to keep of it, and how to give it its element again (null: it is not there).
  let box: { state: () => OpenNote | null; at: () => Pick<Note, 'target' | 'page'>; target: () => Element | null; refresh: () => void; attach: (el: Element | null) => void } | null = null;
  // The element picked out at the moment: by the mouse, or moved by the arrow keys. After a key press the
  // choice is kept until the mouse has really moved (a few pixels of shaking must not take it back).
  let hovered: Element | null = null;
  let trail: readonly Element[] = [];
  let lock: { x: number; y: number } | null = null;
  let lastMouse = { x: 0, y: 0 };

  const waitingEl = $('.waiting');
  const hold = hot && createHold(hot, (waiting) => (waitingEl.hidden = !waiting));
  let holdPending = false;
  // Decided once the current step is over: a note box that is replaced by another one must not let updates in between.
  function syncHold() {
    if (!hold || holdPending) return;
    holdPending = true;
    queueMicrotask(() => {
      holdPending = false;
      hold.set(settings.holdUpdates && (picking || popover !== null));
    });
  }

  function areasOf(el: Element, r: DOMRect) {
    const { sx, sy } = scaleOf(el, r);
    return rings(readBox(el), sx, sy);
  }
  /** The element with its margin and the gaps next to it: what a note about it may be about, so the note box must not cover it. */
  function outerArea(el: Element) {
    const r = el.getBoundingClientRect();
    const [top, right, bottom, left] = areasOf(el, r).margin.width;
    const area = { left: r.left - left, top: r.top - top, right: r.right + right, bottom: r.bottom + bottom };
    return el.parentElement ? extendBy(area, gapsOf(el.parentElement)) : area;
  }
  /** Puts the highlight on the element: its areas in colour, or a plain box. */
  function frame(el: Element) {
    const r = el.getBoundingClientRect();
    Object.assign(hl.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    // Text that wraps has one box per line: its padding is not around the whole.
    const spacing = settings.showSpacing && el.getClientRects().length === 1;
    hl.classList.toggle('spacing', spacing);
    for (const old of hl.querySelectorAll('.gap')) old.remove();
    if (!spacing) return;
    // Its own gaps, and those of its parent: the space around it that is not its margin.
    const gaps = [...gapsOf(el), ...(el.parentElement ? gapsOf(el.parentElement) : [])].filter((g) => g.right > 0 && g.bottom > 0 && g.left < innerWidth && g.top < innerHeight);
    for (const g of gaps) {
      const mark = document.createElement('i');
      mark.className = 'gap';
      Object.assign(mark.style, { left: `${g.left - r.left}px`, top: `${g.top - r.top}px`, width: `${g.right - g.left}px`, height: `${g.bottom - g.top}px` });
      hl.append(mark);
    }
    for (const [name, ring] of Object.entries(areasOf(el, r))) {
      const css = (s: readonly number[]) => s.map((n) => `${n}px`).join(' ');
      Object.assign((hl.querySelector(`.${name}`) as HTMLElement).style, { inset: css(ring.inset), borderWidth: css(ring.width) });
    }
  }
  function writeSpacing(into: HTMLElement, box: BoxModel | undefined) {
    into.textContent = '';
    if (!settings.showSpacing || !box) return;
    for (const line of boxParts(box)) {
      const row = document.createElement('div');
      line.forEach((part, i) => {
        if (i > 0) row.append(' · ');
        const span = document.createElement('span');
        if (part.kind) span.className = `k ${part.kind}`;
        span.textContent = part.text;
        row.append(span);
      });
      into.append(row);
    }
  }

  const isOurs = (e: Event) => e.composedPath().includes(host);
  const say = (text: string) => {
    msgEl.textContent = text;
  };

  function setOpen(on: boolean) {
    open = on;
    saveJson(KEY.open, on);
    if (!on) setPanel(null);
    render();
  }

  function setPanel(next: 'help' | 'settings' | null) {
    panel = panel === next ? null : next;
    for (const [name, el] of Object.entries(panels)) el.classList.toggle('show', panel === name);
    helpBtn.setAttribute('aria-expanded', String(panel === 'help'));
    settingsBtn.setAttribute('aria-expanded', String(panel === 'settings'));
    tray.classList.toggle('panel-open', panel !== null);
  }

  function render() {
    tray.classList.toggle('open', open);
    tray.classList.toggle('picking', picking);
    fab.setAttribute('aria-expanded', String(open));
    pickBtn.classList.toggle('on', picking);
    pickBtn.setAttribute('aria-pressed', String(picking));
    pickBtn.title = picking ? 'Stop picking (Esc)' : `Pick an element (Alt+${hotkey})`;
    const n = collector.unsent();
    sendBtn.disabled = n === 0;
    clearBtn.disabled = collector.count() === 0;
    sendBtn.textContent = n ? `Send ${n}` : 'Send';
    badge.textContent = n ? String(n) : '';
    placePins();
    renderLost();
    keep();
  }

  function keep() {
    storeDraft({ version: 1, ...collector.snapshot(), open: box?.state() ?? null });
  }

  const here = () => location.pathname;
  const find = (at: Pick<Note, 'target' | 'page'>) => (at.page === undefined || at.page === here() ? locate(at.target, document) : null);
  // A sent note is shown with the number the AI uses for it.
  const numberOf = (note: Note) => (note.sentAs === undefined ? String(note.id) : `#${note.sentAs}`);
  const isLost = (note: Note) => !elements.get(note.id)?.isConnected;

  // The page was rendered again (HMR, a reload, a client-side navigation): give the notes their elements back.
  // It runs on every change of the page, since after a reload the app may render long after the picker started.
  function reconcile() {
    let changed = false;
    for (const note of collector.list()) {
      if (!isLost(note)) continue;
      const el = find(note);
      if (el) {
        elements.set(note.id, el);
        collector.retarget(note.id, resolveSource(el), describeElement(el));
        changed = true;
      } else if (elements.delete(note.id)) changed = true;
    }
    if (box && !box.target()?.isConnected) box.attach(find(box.at()));
    if (changed) render();
    else {
      placePins(); // the layout may have moved
      renderLost();
    }
  }

  let lostShown = '';
  function renderLost() {
    const rows = collector.list().filter(isLost).map((n) => ({ id: n.id, number: numberOf(n), text: n.text, why: n.page && n.page !== here() ? `on ${n.page}` : 'not found on the page now' }));
    const key = JSON.stringify(rows);
    if (key === lostShown) return;
    lostShown = key;
    lostEl.textContent = '';
    for (const row of rows) {
      const li = document.createElement('li');
      li.innerHTML = '<button><b></b><span class="t"></span><span class="why"></span></button>';
      (li.querySelector('b') as HTMLElement).textContent = row.number;
      (li.querySelector('.t') as HTMLElement).textContent = row.text;
      (li.querySelector('.why') as HTMLElement).textContent = row.why;
      li.addEventListener('click', () => openPopover(null, row.id));
      lostEl.appendChild(li);
    }
  }

  const pinOf = new Map<number, HTMLButtonElement>();
  function placePins() {
    // The buttons are kept, not made again: this runs while the page changes, maybe between a press and its click.
    const shown = new Set<number>();
    for (const note of collector.list()) {
      const el = elements.get(note.id);
      if (!el || !el.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue; // hidden now (a closed dialog, say): no pin in the corner
      shown.add(note.id);
      let b = pinOf.get(note.id);
      if (!b) {
        b = document.createElement('button');
        b.className = 'pin';
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          openPopover(elements.get(note.id) ?? null, note.id);
        });
        pinOf.set(note.id, b);
        pins.appendChild(b);
      }
      b.textContent = numberOf(note);
      b.classList.toggle('sent', note.sentAs !== undefined);
      b.title = note.text;
      b.style.left = `${r.left}px`;
      b.style.top = `${r.top}px`;
    }
    for (const [id, b] of pinOf) {
      if (shown.has(id)) continue;
      b.remove();
      pinOf.delete(id);
    }
  }

  function setPicking(on: boolean) {
    picking = on;
    if (on && !open) setOpen(true);
    if (!on) {
      hl.style.display = 'none';
      card.style.display = 'none';
      hovered = null;
      trail = [];
      lock = null;
    }
    document.documentElement.style.cursor = on ? 'crosshair' : '';
    syncHold();
    render();
  }

  const refreshBox = () => box?.refresh();

  function closePopover() {
    popover?.remove();
    popover = null;
    box = null;
    syncHold();
    if (!picking) hl.style.display = 'none';
    keep();
  }

  /** `el` is null for a note whose element is not on the page; `saved` is a note box from before a reload. */
  function openPopover(el: Element | null, id: number | null, saved?: OpenNote) {
    closePopover();
    card.style.display = 'none'; // the note box names the element itself; the hover card would only cover it
    const note = id === null ? null : (collector.list().find((n) => n.id === id) ?? null);
    // What is known of the element, also while the element itself is away.
    let facts: Pick<Note, 'source' | 'target' | 'page'> | null = saved ?? note;
    if (el) facts = { source: resolveSource(el), target: describeElement(el), page: here() };
    if (!facts) return;
    let known = facts;
    // For a new note the target can still be changed: it is `nav.current` until the note is added.
    let nav: NavState | null = el && { current: el, trail: [] };
    const pop = document.createElement('div');
    pop.className = 'pop';
    pop.innerHTML = `${id === null ? '<div class="crumbs" role="group" aria-label="Choose another layer"></div>' : ''}<div class="at"><div class="where"></div><button class="edit" data-act="editor" title="Open in your editor" aria-label="Open in your editor" hidden>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 4.5L1 8l3.5 3.5M11.5 4.5L15 8l-3.5 3.5M9.5 2.5l-3 11"/></svg></button></div><div class="spacing-text"></div><textarea placeholder="What should change here?"></textarea>
      <div class="row">${note ? '<button class="b" data-act="remove">Remove</button>' : ''}
      <button class="b" data-act="cancel">Cancel</button><button class="b primary" data-act="save">${note ? 'Save' : 'Add'} ⌘↵</button></div>`;
    const whereEl = pop.querySelector('.where') as HTMLElement;
    const editBtn = pop.querySelector('.edit') as HTMLButtonElement;
    const crumbsEl = pop.querySelector('.crumbs') as HTMLElement | null;
    const area = pop.querySelector('textarea') as HTMLTextAreaElement;
    area.value = saved?.text ?? note?.text ?? '';

    const aim = (next: NavState | null) => {
      nav = next;
      if (nav) known = { source: resolveSource(nav.current), target: describeElement(nav.current), page: here() };
      refresh();
      keep();
    };
    const refresh = () => {
      const label = sourceLabel(known.source) ?? known.target.selector;
      whereEl.textContent = nav ? label : `${label} · not found on the page now`;
      editBtn.hidden = !options.editor || !known.source.file;
      writeSpacing(pop.querySelector('.spacing-text') as HTMLElement, known.target.box);
      if (crumbsEl) crumbsEl.textContent = '';
      if (!nav) {
        hl.style.display = 'none';
        return;
      }
      frame(nav.current);
      if (!crumbsEl) return;
      const { crumbs, selected } = breadcrumb(nav, { ignore: ours });
      const win = visibleWindow(crumbs.length, selected, 6);
      crumbsEl.textContent = '';
      const dots = () => {
        const d = document.createElement('span');
        d.className = 'dots';
        d.textContent = '…';
        crumbsEl.appendChild(d);
      };
      const sep = () => {
        const x = document.createElement('span');
        x.className = 'then';
        x.textContent = '›';
        crumbsEl.appendChild(x);
      };
      if (win.start > 0) {
        dots();
        sep();
      }
      for (let i = win.start; i < win.end; i++) {
        if (i > win.start) sep();
        const btn = document.createElement('button');
        btn.className = 'crumb';
        btn.textContent = crumbs[i].label;
        btn.title = describeElement(crumbs[i].el).selector;
        if (i === selected) btn.setAttribute('aria-current', 'true');
        btn.addEventListener('click', () => {
          aim(jumpTo(crumbs, i));
          area.focus();
        });
        crumbsEl.appendChild(btn);
      }
      if (win.end < crumbs.length) {
        sep();
        dots();
      }
    };
    refresh();

    const save = () => {
      const text = area.value.trim();
      if (!text) return;
      if (id === null) {
        const added = collector.add(text, known.source, known.target, known.page);
        if (nav) elements.set(added.id, nav.current);
      } else collector.update(id, text);
      closePopover();
      say('');
      render();
    };
    pop.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest('[data-act]')?.getAttribute('data-act');
      if (act === 'save') save();
      else if (act === 'editor') {
        void openInEditor(known.source);
        area.focus();
      } else if (act === 'cancel') closePopover();
      else if (act === 'remove' && id !== null) {
        collector.remove(id);
        elements.delete(id);
        closePopover();
        say('');
        render();
      }
    });
    pop.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (id === null && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        if (nav) aim(step(nav, e.key === 'ArrowUp' ? 'up' : 'down', { ignore: ours }));
      } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        save();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closePopover();
      }
    });
    area.addEventListener('input', keep);
    root.appendChild(pop);
    popover = pop;
    const { x, y, width, height } = known.target.rect;
    const about = el ? outerArea(el) : { left: x, top: y, right: x + width, bottom: y + height };
    const spot = placeBeside(about, { width: pop.offsetWidth, height: pop.offsetHeight }, { width: innerWidth, height: innerHeight });
    Object.assign(pop.style, { left: `${spot.left}px`, top: `${spot.top}px` });
    syncHold();
    box = {
      // Nothing typed yet, or nothing changed: there is nothing to bring back.
      state: () => (area.value.trim() && area.value !== note?.text ? { id, text: area.value, ...known } : null),
      at: () => known,
      target: () => nav?.current ?? null,
      refresh,
      attach: (next) => (next || nav) && aim(next && { current: next, trail: [] }),
    };
    area.focus();
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    }
  }

  async function openInEditor(source: SourceRef) {
    const at = sourceLabel(source);
    if (!options.editor || !source.file || !at) return;
    const url = editorUrl(settings.editor, source, options.cwd);
    if (url) {
      // Inside the picker, or pick mode would take the click for one on the page.
      const link = document.createElement('a');
      link.href = url;
      root.append(link);
      link.click();
      link.remove();
      say(`Opening ${at} in ${EDITORS.find((e) => e.key === settings.editor)?.name}. If nothing opens, check that it is installed.`);
      return;
    }
    try {
      const res = await fetch(`${options.editor}?file=${encodeURIComponent(at)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // Vite does not say whether an editor was found: that is only in its terminal.
      say(`Opening ${at}. If nothing opens, look in the terminal of your dev server.`);
    } catch (e) {
      say(`Not opened: ${(e as Error).message}`);
    }
  }

  async function post(batch: Batch): Promise<Sent> {
    const res = await fetch(options.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(batch),
    });
    const out = (await res.json()) as Partial<Sent> & { error?: string };
    if (!res.ok || !out.prompt || !out.ids) throw new Error(out.error ?? `HTTP ${res.status}`);
    return out as Sent;
  }

  async function send() {
    if (collector.unsent() === 0) return;
    const theme = document.documentElement.getAttribute('data-theme');
    const batch: Batch = collector.toBatch({
      url: location.href,
      viewport: { width: innerWidth, height: innerHeight },
      theme: theme === 'light' || theme === 'dark' ? theme : null,
    });
    sendBtn.disabled = true;
    say('Sending…');
    try {
      const out = await (options.send ?? post)(batch);
      const copied = settings.copyPrompt ? await copy(out.prompt) : false;
      if (settings.keepNotes) collector.markSent(batch.notes.map((n) => n.id), out.ids);
      else {
        collector.clear();
        elements.clear();
      }
      const [first, last] = [out.ids[0], out.ids[out.ids.length - 1]];
      say(`Sent ${out.count} as #${first}${last === first ? '' : `–#${last}`} → ${out.path}${copied ? '. Prompt copied: paste it to your AI.' : ''}`);
      setPicking(false); // done: updates that were held may come
      if (settings.collapseAfterSend) setOpen(false);
    } catch (e) {
      say(`Not sent: ${(e as Error).message}`);
    }
    render();
  }

  // The round button: a click opens or closes the dock, a drag (more than 4 px) moves it. The place is
  // kept as the distance from the window's right and bottom edges, so the button stays put when the
  // dock opens to its left.
  let pos = loadJson<{ right: number; bottom: number } | null>(KEY.position, null);
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)));
  function place(right: number, bottom: number) {
    const r = tray.getBoundingClientRect();
    const rr = clamp(right, 4, innerWidth - r.width - 4);
    const bb = clamp(bottom, 4, innerHeight - r.height - 4);
    Object.assign(tray.style, { right: `${rr}px`, bottom: `${bb}px` });
    return { right: rr, bottom: bb };
  }
  if (pos && typeof pos.right === 'number' && typeof pos.bottom === 'number') {
    const p = pos;
    requestAnimationFrame(() => (pos = place(p.right, p.bottom)));
  } else pos = null;

  // Called by onPress below: a press on the picker goes no further than the window.
  function pressFab(e: PointerEvent) {
    e.preventDefault();
    const r = tray.getBoundingClientRect();
    const offX = r.right - e.clientX;
    const offY = r.bottom - e.clientY;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let moved = false;
    fab.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return;
      moved = true;
      tray.classList.add('dragging');
      pos = place(innerWidth - (m.clientX + offX), innerHeight - (m.clientY + offY));
    };
    const up = () => {
      fab.removeEventListener('pointermove', move);
      fab.removeEventListener('pointerup', up);
      tray.classList.remove('dragging');
      if (moved) {
        if (pos) saveJson(KEY.position, pos);
      } else setOpen(!open);
    };
    fab.addEventListener('pointermove', move);
    fab.addEventListener('pointerup', up);
  }
  const resetPosition = () => {
    pos = null;
    try {
      localStorage.removeItem(KEY.position);
    } catch {
      /* nothing to remove */
    }
    Object.assign(tray.style, { right: '', bottom: '' });
  };
  fab.addEventListener('dblclick', resetPosition);
  addEventListener('resize', () => pos && (pos = place(pos.right, pos.bottom)));

  // Pick mode: the page does not react to the click, the picker takes it.
  function show(el: Element) {
    hovered = el;
    const r = outerArea(el); // the card must not cover the space it is about
    frame(el);
    const source = resolveSource(el);
    const target = describeElement(el);
    (card.querySelector('.name') as HTMLElement).textContent = source.component ?? target.tag;
    (card.querySelector('.file') as HTMLElement).textContent = sourceLabel(source) ?? target.selector;
    (card.querySelector('.meta') as HTMLElement).textContent =
      `${target.tag}${namedClasses(target.classes).slice(0, 2).map((c) => `.${c}`).join('')} · ${target.rect.width}×${target.rect.height}`;
    writeSpacing(card.querySelector('.spacing-text') as HTMLElement, target.box);
    card.style.display = 'block';
    const c = card.getBoundingClientRect();
    const above = r.top - c.height - 8;
    Object.assign(card.style, {
      left: `${clamp(r.left, 6, innerWidth - c.width - 6)}px`,
      top: `${above >= 6 ? above : Math.min(r.bottom + 8, innerHeight - c.height - 6)}px`,
    });
  }
  const onMove = (e: MouseEvent) => {
    lastMouse = { x: e.clientX, y: e.clientY };
    if (!picking || isOurs(e) || popover) return;
    if (lock && Math.hypot(e.clientX - lock.x, e.clientY - lock.y) < 8) return;
    lock = null;
    const el = e.target as Element;
    if (!(el instanceof Element)) return;
    trail = [];
    show(el);
  };
  const ours = (el: Element) => el === host || host.contains(el);
  function navigate(dir: Direction) {
    const start = hovered ?? document.elementFromPoint(lastMouse.x, lastMouse.y);
    if (!start || ours(start)) return;
    const next = step({ current: start, trail }, dir, { ignore: ours });
    trail = next.trail;
    lock = { ...lastMouse };
    show(next.current);
  }
  const ARROWS: Record<string, Direction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  const swallow = (e: Event) => {
    if (!picking || isOurs(e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  // Menus close on a press outside them, and for the page the picker is outside. So the page does not get to
  // see a press on the picker: a menu stays open, and what is in it can be picked.
  const onPress = (e: Event) => {
    if (!isOurs(e)) return swallow(e);
    e.stopImmediatePropagation();
    const path = e.composedPath();
    if (e.type === 'pointerdown' && path.includes(fab)) pressFab(e as PointerEvent);
    // The focus stays in the page too: other menus close when they lose it.
    if (e.type === 'mousedown' && path.includes(pickBtn)) e.preventDefault();
  };
  const onClick = (e: MouseEvent) => {
    if (!picking || isOurs(e)) return;
    swallow(e);
    const el = e.target as Element;
    if (el instanceof Element) openPopover(el, null);
  };
  const onKey = (e: KeyboardEvent) => {
    if (picking && !popover && !e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
      const dir = ARROWS[e.key];
      if (dir) {
        e.preventDefault();
        e.stopPropagation();
        navigate(dir);
        return;
      }
      if (e.key === 'Enter' && hovered) {
        e.preventDefault();
        e.stopPropagation();
        openPopover(hovered, null);
        return;
      }
    }
    if (e.altKey && e.code === options.toggleCode) {
      e.preventDefault();
      setPicking(!picking);
    } else if (e.altKey && e.key === 'Enter') {
      e.preventDefault();
      void send();
    } else if (e.key === 'Escape' && !popover) {
      // Taken by the picker: it must not also close the page's own dialog.
      if (panel) {
        e.preventDefault();
        setPanel(null);
      } else if (picking) {
        e.preventDefault();
        setPicking(false);
      }
    }
  };

  document.addEventListener('mousemove', onMove, true);
  // pointer events too: many widgets (menus, dropdowns) open on pointerdown, before any click.
  // On the window, and before the page's own code runs (see the plugin): the first listener there wins.
  addEventListener('pointerdown', onPress, true);
  addEventListener('mousedown', onPress, true);
  addEventListener('touchstart', (e) => isOurs(e) && e.stopImmediatePropagation(), { capture: true, passive: true });
  addEventListener('pointerup', swallow, true);
  addEventListener('mouseup', swallow, true);
  addEventListener('click', onClick, true);
  // The picker's own buttons need these, so they are stopped only on their way out.
  for (const type of ['pointerup', 'mouseup', 'click']) host.addEventListener(type, (e) => e.stopPropagation());
  document.addEventListener('keydown', onKey, true);
  addEventListener('scroll', placePins, true);
  addEventListener('resize', placePins);

  for (const box of root.querySelectorAll<HTMLInputElement>('[data-setting]')) {
    const key = box.dataset.setting as Switch;
    box.checked = settings[key];
    box.addEventListener('change', () => {
      settings[key] = box.checked;
      syncHold();
      saveJson(KEY.settings, settings);
      if (popover) refreshBox();
      else if (picking && hovered) show(hovered);
    });
  }

  const choice = root.querySelector<HTMLSelectElement>('[data-choice="editor"]');
  if (choice) {
    choice.value = settings.editor;
    if (choice.selectedIndex < 0) choice.value = settings.editor = 'auto'; // one that is not offered any more
    choice.addEventListener('change', () => {
      settings.editor = choice.value;
      saveJson(KEY.settings, settings);
    });
  }

  root.addEventListener('click', (e) => {
    const act = (e.target as HTMLElement).closest('[data-act]')?.getAttribute('data-act');
    if (act === 'pick') setPicking(!picking);
    else if (act === 'send') void send();
    else if (act === 'apply') hold?.apply();
    else if (act === 'help') setPanel('help');
    else if (act === 'settings') setPanel('settings');
    else if (act === 'reset-position') resetPosition();
    else if (act === 'clear') {
      collector.clear();
      elements.clear();
      closePopover();
      say('');
      render();
    }
  });
  render();
  if (draft?.open && (draft.open.id === null || collector.list().some((n) => n.id === draft.open?.id))) openPopover(null, draft.open.id, draft.open);
  reconcile();
  let pending = 0;
  new MutationObserver(() => {
    pending ||= requestAnimationFrame(() => {
      pending = 0;
      if (!host.isConnected) placeHost(); // it was inside a dialog that was replaced
      reconcile();
    });
  }).observe(document, { subtree: true, childList: true });
}
