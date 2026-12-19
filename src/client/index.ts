import { createCollector } from '../core/batch.js';
import { describeElement } from '../core/describe.js';
import { resolveSource, sourceLabel } from '../core/resolve.js';
import type { Batch } from '../types.js';

export interface StartOptions {
  endpoint: string;
  /** `KeyboardEvent.code` that toggles pick mode together with Alt. */
  toggleCode: string;
}

const HOST_ATTR = 'data-pick-notes';

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
.hl { position: fixed; pointer-events: none; border: 2px solid #4c8dff; background: rgba(76,141,255,.12); border-radius: 3px; z-index: 1; display: none; }
.tag { position: fixed; pointer-events: none; background: #1a2233; color: #e8ecf2; padding: 2px 6px; border-radius: 3px; z-index: 2; display: none; font-family: ui-monospace, monospace; max-width: 60vw; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pin { position: fixed; width: 20px; height: 20px; margin: -10px 0 0 -10px; border-radius: 50%; background: #4c8dff; color: #fff; font-weight: 700; text-align: center; line-height: 20px; cursor: pointer; z-index: 3; border: 0; padding: 0; box-shadow: 0 1px 4px rgba(0,0,0,.4); }
.pop { position: fixed; z-index: 4; width: 280px; background: #1b212b; color: #e8ecf2; border: 1px solid #414a59; border-radius: 8px; padding: 8px; box-shadow: 0 8px 24px rgba(0,0,0,.45); }
.pop .where { color: #98a1ae; font-family: ui-monospace, monospace; margin-bottom: 6px; word-break: break-all; }
.pop textarea { width: 100%; height: 64px; resize: vertical; background: #0e1117; color: inherit; border: 1px solid #414a59; border-radius: 6px; padding: 6px; }
.row { display: flex; gap: 6px; justify-content: flex-end; margin-top: 6px; }
button.b { background: #232a36; color: #e8ecf2; border: 1px solid #414a59; border-radius: 6px; padding: 4px 10px; cursor: pointer; }
button.b.primary { background: #4c8dff; border-color: #4c8dff; color: #fff; }
button.b:disabled { opacity: .5; cursor: default; }
.tray { position: fixed; right: 12px; bottom: 12px; z-index: 5; display: flex; gap: 8px; align-items: center; background: #1b212b; color: #e8ecf2; border: 1px solid #414a59; border-radius: 10px; padding: 6px 8px; box-shadow: 0 8px 24px rgba(0,0,0,.45); }
.tray .msg { color: #98a1ae; max-width: 260px; }
.tray .mode { color: #4c8dff; }
`;

export function start(options: StartOptions) {
  if (document.querySelector(`[${HOST_ATTR}]`)) return;
  const collector = createCollector();
  const elements = new Map<number, Element>();

  const host = document.createElement('div');
  host.setAttribute(HOST_ATTR, '');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${CSS}</style>
    <div class="hl"></div><div class="tag"></div><div class="pins"></div>
    <div class="tray"><span class="mode"></span><span class="msg"></span>
      <button class="b" data-act="pick"></button>
      <button class="b primary" data-act="send">Send</button>
      <button class="b" data-act="clear">Clear</button></div>`;
  document.documentElement.appendChild(host);

  const $ = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T;
  const hl = $('.hl');
  const tag = $('.tag');
  const pins = $('.pins');
  const modeEl = $('.mode');
  const msgEl = $('.msg');
  const pickBtn = $<HTMLButtonElement>('[data-act="pick"]');
  const sendBtn = $<HTMLButtonElement>('[data-act="send"]');
  const clearBtn = $<HTMLButtonElement>('[data-act="clear"]');

  let picking = false;
  let editing: { el: Element; id: number | null } | null = null;
  let popover: HTMLElement | null = null;

  const isOurs = (e: Event) => e.composedPath().includes(host);

  function say(text: string) {
    msgEl.textContent = text;
  }

  function render() {
    modeEl.textContent = picking ? 'Picking…' : '';
    pickBtn.textContent = picking ? 'Stop (Esc)' : 'Pick (Alt+P)';
    const n = collector.count();
    sendBtn.disabled = n === 0;
    clearBtn.disabled = n === 0;
    sendBtn.textContent = n ? `Send ${n}` : 'Send';
    if (!msgEl.textContent) msgEl.textContent = n ? `${n} note${n === 1 ? '' : 's'}` : '';
    placePins();
  }

  function placePins() {
    pins.textContent = '';
    for (const note of collector.list()) {
      const el = elements.get(note.id);
      if (!el || !el.isConnected) continue;
      const r = el.getBoundingClientRect();
      const b = document.createElement('button');
      b.className = 'pin';
      b.textContent = String(note.id);
      b.title = note.text;
      b.style.left = `${r.left}px`;
      b.style.top = `${r.top}px`;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        openPopover(el, note.id);
      });
      pins.appendChild(b);
    }
  }

  function setPicking(on: boolean) {
    picking = on;
    if (!on) {
      hl.style.display = 'none';
      tag.style.display = 'none';
    }
    document.documentElement.style.cursor = on ? 'crosshair' : '';
    render();
  }

  function closePopover() {
    popover?.remove();
    popover = null;
    editing = null;
  }

  function openPopover(el: Element, id: number | null) {
    closePopover();
    editing = { el, id };
    const note = id === null ? null : collector.list().find((n) => n.id === id) ?? null;
    const source = resolveSource(el);
    const where = sourceLabel(source) ?? describeElement(el).selector;
    const r = el.getBoundingClientRect();
    const pop = document.createElement('div');
    pop.className = 'pop';
    pop.innerHTML = `<div class="where"></div><textarea placeholder="What should change here?"></textarea>
      <div class="row">${note ? '<button class="b" data-act="remove">Remove</button>' : ''}
      <button class="b" data-act="cancel">Cancel</button><button class="b primary" data-act="save">${note ? 'Save' : 'Add'} ⌘↵</button></div>`;
    (pop.querySelector('.where') as HTMLElement).textContent = where;
    const area = pop.querySelector('textarea') as HTMLTextAreaElement;
    area.value = note?.text ?? '';
    pop.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 296))}px`;
    pop.style.top = `${Math.max(8, Math.min(r.bottom + 6, innerHeight - 170))}px`;
    const save = () => {
      const text = area.value.trim();
      if (!text) return;
      if (id === null) {
        const added = collector.add(text, source, describeElement(el));
        elements.set(added.id, el);
      } else collector.update(id, text);
      closePopover();
      msgEl.textContent = '';
      render();
    };
    pop.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest('[data-act]')?.getAttribute('data-act');
      if (act === 'save') save();
      else if (act === 'cancel') closePopover();
      else if (act === 'remove' && id !== null) {
        collector.remove(id);
        elements.delete(id);
        closePopover();
        msgEl.textContent = '';
        render();
      }
    });
    pop.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        save();
      } else if (e.key === 'Escape') closePopover();
    });
    root.appendChild(pop);
    popover = pop;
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

  async function send() {
    if (collector.count() === 0) return;
    const theme = document.documentElement.getAttribute('data-theme');
    const batch: Batch = collector.toBatch({
      url: location.href,
      viewport: { width: innerWidth, height: innerHeight },
      theme: theme === 'light' || theme === 'dark' ? theme : null,
    });
    sendBtn.disabled = true;
    say('Sending…');
    try {
      const res = await fetch(options.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(batch),
      });
      const out = (await res.json()) as { path?: string; count?: number; prompt?: string; error?: string };
      if (!res.ok || !out.prompt) throw new Error(out.error ?? `HTTP ${res.status}`);
      const copied = await copy(out.prompt);
      collector.clear();
      elements.clear();
      say(`Sent ${out.count} → ${out.path}${copied ? '. Prompt copied: paste it to your AI.' : ''}`);
    } catch (e) {
      say(`Not sent: ${(e as Error).message}`);
    }
    render();
  }

  // Pick mode: the page does not react to the click, the picker takes it.
  const onMove = (e: MouseEvent) => {
    if (!picking || isOurs(e) || popover) return;
    const el = e.target as Element;
    if (!(el instanceof Element)) return;
    const r = el.getBoundingClientRect();
    Object.assign(hl.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    const label = sourceLabel(resolveSource(el)) ?? describeElement(el).selector;
    tag.textContent = label;
    Object.assign(tag.style, { display: 'block', left: `${Math.max(4, r.left)}px`, top: `${Math.max(4, r.top - 22)}px` });
  };
  const swallow = (e: Event) => {
    if (!picking || isOurs(e)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const onClick = (e: MouseEvent) => {
    if (!picking || isOurs(e)) return;
    swallow(e);
    const el = e.target as Element;
    if (el instanceof Element) openPopover(el, null);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.altKey && e.code === options.toggleCode) {
      e.preventDefault();
      setPicking(!picking);
    } else if (e.altKey && e.key === 'Enter') {
      e.preventDefault();
      void send();
    } else if (e.key === 'Escape' && !popover && picking) setPicking(false);
  };

  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('mousedown', swallow, true);
  document.addEventListener('mouseup', swallow, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey, true);
  addEventListener('scroll', placePins, true);
  addEventListener('resize', placePins);

  root.addEventListener('click', (e) => {
    const act = (e.target as HTMLElement).closest('[data-act]')?.getAttribute('data-act');
    if (act === 'pick') setPicking(!picking);
    else if (act === 'send') void send();
    else if (act === 'clear') {
      collector.clear();
      elements.clear();
      closePopover();
      msgEl.textContent = '';
      render();
    }
  });
  render();
}
