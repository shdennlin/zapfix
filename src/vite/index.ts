import type { Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import type { SourceMapPayload } from 'node:module';
import { fileURLToPath } from 'node:url';
import { isNotes, leadsToNotes } from './folder.js';
import { correctPlaces, keepJsxSource } from './jsx.js';
import { BadBatch, MAX_BODY_BYTES, isLocalRequest, parseBatch, writeBatch } from './handler.js';

export interface ZapfixOptions {
  /** Where the batches are written, relative to the project root. Default ".zapfix". */
  dir?: string;
  /** The key that toggles pick mode together with Alt. Default "KeyP". */
  toggleCode?: string;
}

const VIRTUAL = 'virtual:zapfix/client';
const RESOLVED = '\0' + VIRTUAL;
const ENDPOINT = '/__zapfix';
// SvelteKit has no index.html to inject into: its client entry is the first module the page loads.
const KIT_ENTRY = /\/@sveltejs\/kit\/src\/runtime\/client\/entry\.js$/;

/**
 * Whether the picker can keep updates back: the Vite client that runs must await its "before" listeners.
 * Looked up in the client itself, since that came in a minor version (6.3) and is not documented.
 */
export async function canHold(resolve: (id: string) => Promise<{ id: string } | null>): Promise<boolean> {
  try {
    const client = await resolve('/@vite/client');
    if (!client) return false;
    return /await\s+[\w.]*notifyListeners\(\s*["']vite:beforeUpdate/.test(readFileSync(client.id.split('?')[0], 'utf8'));
  } catch {
    return false;
  }
}

/** The code with right lines in its JSX, or null. What goes wrong here must never stop the page of the user. */
function correctJsx(context: { parse(code: string): unknown; getCombinedSourcemap(): unknown }, code: string, file: string): string | null {
  if (!code.includes('columnNumber')) return null;
  try {
    return correctPlaces(code, context.getCombinedSourcemap() as SourceMapPayload, readFileSync(file, 'utf8'), (c) => context.parse(c));
  } catch {
    return null;
  }
}

/** Without `import.meta.hot` the picker does not hold updates, and does not speak of it. */
export const startCall = (options: object, hold: boolean) => `start(${JSON.stringify(options)}${hold ? ', import.meta.hot' : ''});`;

/** Dev only: injects the picker into the page and receives the batches it sends. */
export function zapfix(options: ZapfixOptions = {}): Plugin {
  const dir = options.dir ?? '.zapfix';
  let root = process.cwd();
  let base = '/';
  return {
    name: 'zapfix',
    apply: 'serve',
    configResolved(config) {
      root = config.root;
      base = config.base;
    },
    resolveId(id) {
      return id === VIRTUAL ? RESOLVED : null;
    },
    load: {
      // Before Vite's own plugins, which read the file for `?raw` and `?url`.
      order: 'pre',
      async handler(id) {
        if (isNotes(id, dir, root)) throw new Error('zapfix does not serve its notes');
        if (id !== RESOLVED) return null;
        const client = readFileSync(fileURLToPath(new URL('../client.js', import.meta.url)), 'utf8');
        const hold = await canHold((source) => this.resolve(source));
        return `${client}\n${startCall({ endpoint: ENDPOINT, editor: `${base}__open-in-editor`, cwd: process.cwd(), toggleCode: options.toggleCode ?? 'KeyP', dir }, hold)}\n`;
      },
    },
    transformIndexHtml() {
      // An inline `import 'virtual:…'` would reach the browser as written; a src is served by Vite.
      // First in the head: the picker must listen on the window before the page's own code does.
      return [{ tag: 'script', attrs: { type: 'module', src: `${base}@id/__x00__${VIRTUAL}` }, injectTo: 'head-prepend' }];
    },
    transform(code, id) {
      const file = id.split('?')[0];
      if (KIT_ENTRY.test(file)) return { code: `import '${VIRTUAL}';\n${code}`, map: null };
      const own = /\.[cm]?[jt]sx?$/.test(file) && !file.includes('/node_modules/');
      const changed = keepJsxSource(code) ?? (own ? correctJsx(this, code, file) : null);
      return changed === null ? null : { code: changed, map: null };
    },
    configureServer(server) {
      // Vite serves any file of the project: without this, whoever reaches the dev server can read the notes.
      server.middlewares.use((req, res, next) => {
        const { publicDir } = server.config;
        if (!leadsToNotes(req.url ?? '/', dir, { root, base, publicDir })) return next();
        res.statusCode = 403;
        res.end('zapfix does not serve its notes');
      });
      server.middlewares.use(ENDPOINT, (req, res) => {
        const reply = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(body));
        };
        if (req.method !== 'POST') return reply(405, { error: 'POST only' });
        if (!isLocalRequest(req.socket.remoteAddress, req.headers)) return reply(403, { error: 'local requests only' });
        const chunks: Buffer[] = [];
        let size = 0;
        req.on('data', (c: Buffer) => {
          size += c.length;
          if (size > MAX_BODY_BYTES) {
            reply(413, { error: 'too large' });
            req.destroy();
          } else chunks.push(c);
        });
        req.on('end', () => {
          if (res.writableEnded) return;
          try {
            const batch = parseBatch(JSON.parse(Buffer.concat(chunks).toString('utf8')));
            reply(200, writeBatch(root, dir, batch));
          } catch (e) {
            reply(e instanceof BadBatch || e instanceof SyntaxError ? 400 : 500, { error: (e as Error).message });
          }
        });
      });
    },
  };
}

export default zapfix;
