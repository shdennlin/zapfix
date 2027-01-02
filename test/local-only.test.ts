import { existsSync, mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer as httpServer, request } from 'node:http';
import { createServer as listen, connect, type AddressInfo } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { createServer, type InlineConfig, type ViteDevServer } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import { isLocalRequest } from '../src/vite/handler.js';
import { zapfix } from '../src/vite/index.js';

const SECRET = 'only for the one who wrote it';
const BATCH = JSON.stringify({
  createdAt: 'T', url: 'http://localhost/', viewport: { width: 1, height: 1 }, theme: null,
  notes: [{ id: 1, text: 'n', source: { framework: 'none', chain: [] }, target: { selector: 'x', testid: null, tag: 'div', classes: [], text: '', rect: { x: 0, y: 0, width: 1, height: 1 } } }],
});

let server: ViteDevServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

const project = () => realpathSync(mkdtempSync(join(tmpdir(), 'zapfix-local-')));

const freePort = () =>
  new Promise<number>((done) => {
    const s = listen().listen(0, () => {
      const { port } = s.address() as AddressInfo;
      s.close(() => done(port));
    });
  });

async function start(root: string, dir?: string, config: InlineConfig = {}) {
  mkdirSync(join(root, 'src'), { recursive: true });
  writeFileSync(join(root, 'index.html'), '<p>the page</p>');
  writeFileSync(join(root, 'src/app.js'), 'export const app = 1;');
  server = await createServer({
    root, configFile: false, logLevel: 'silent', plugins: [zapfix({ dir })], optimizeDeps: { noDiscovery: true }, ...config,
    server: { port: await freePort(), strictPort: true, host: '127.0.0.1', ws: false, watch: null, ...config.server },
  });
  await server.listen();
  return (server.httpServer!.address() as AddressInfo).port;
}

/** Sends the path as it is written: fetch() would tidy `..` and the like away. */
const send = (port: number, path: string, { method = 'GET', host = '127.0.0.1', headers = {}, body = '' } = {}) =>
  new Promise<{ status: number; text: string }>((resolve, reject) => {
    const req = request({ host, port, path, method, headers: { host: `localhost:${port}`, ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c)).on('end', () => resolve({ status: res.statusCode!, text }));
    });
    req.on('error', reject).end(body);
  });

describe('isLocalRequest', () => {
  const local = { host: 'localhost:5173' };
  it.each([
    ['IPv4 loopback', '127.0.0.1', local, true],
    ['the rest of 127/8', '127.8.0.1', local, true],
    ['IPv6 loopback', '::1', local, true],
    ['IPv4 loopback written as IPv6', '::ffff:127.0.0.1', local, true],
    ['a page of this machine', '::1', { ...local, origin: 'http://localhost:5173' }, true],
    ['a LAN address', '192.168.1.7', local, false],
    ['a LAN address written as IPv6', '::ffff:192.168.1.7', local, false],
    ['another IPv6 address', 'fe80::1', local, false],
    ['an address that only starts alike', '127.0.0.1.evil.com', local, false],
    ['no address', undefined, local, false],
    ['another host name', '127.0.0.1', { host: 'evil.com' }, false],
    ['a page of another site', '127.0.0.1', { ...local, origin: 'https://evil.com' }, false],
    ['a page without an origin of its own', '127.0.0.1', { ...local, origin: 'null' }, false],
    ['X-Forwarded-For', '127.0.0.1', { ...local, 'x-forwarded-for': '100.64.0.1' }, false],
    ['X-Forwarded-For naming this machine', '127.0.0.1', { ...local, 'x-forwarded-for': '127.0.0.1' }, false],
    ['an empty X-Forwarded-For', '127.0.0.1', { ...local, 'x-forwarded-for': '' }, false],
    ['Forwarded', '127.0.0.1', { ...local, forwarded: 'for=100.64.0.1' }, false],
  ])('%s', (_name, address, headers, ok) => {
    expect(isLocalRequest(address, headers)).toBe(ok);
  });
});

describe('the endpoint', () => {
  const post = (port: number, more: object = {}) => send(port, '/__zapfix', { method: 'POST', body: BATCH, ...more });

  it('takes notes from this machine', async () => {
    const root = project();
    expect((await post(await start(root))).status).toBe(200);
    expect(existsSync(join(root, '.zapfix/batches/1/notes.json'))).toBe(true);
  });

  it.each([['x-forwarded-for', '100.64.0.1'], ['forwarded', 'for=100.64.0.1']])('writes nothing for a request passed on by a proxy: %s', async (name, value) => {
    const root = project();
    expect((await post(await start(root), { headers: { [name]: value } })).status).toBe(403);
    expect(existsSync(join(root, '.zapfix'))).toBe(false);
  });

  it('writes nothing for another address that says it is localhost', async (context) => {
    const root = project();
    const port = await start(root, undefined, { server: { host: '0.0.0.0' } });
    // Not every address answers: the one of a VPN may not.
    const reached = (host: string) => new Promise<boolean>((done) => {
      const s = connect({ host, port, timeout: 1000 });
      const end = (ok: boolean) => () => { s.destroy(); done(ok); };
      s.on('connect', end(true)).on('error', end(false)).on('timeout', end(false));
    });
    let lan: string | undefined;
    for (const i of Object.values(networkInterfaces()).flat()) {
      if (!lan && i && !i.internal && i.family === 'IPv4' && (await reached(i.address))) lan = i.address;
    }
    if (!lan) return context.skip();
    expect((await post(port, { host: lan })).status).toBe(403);
    expect(existsSync(join(root, '.zapfix'))).toBe(false);
  });
});

describe('the notes folder', () => {
  const fill = (folder: string) => {
    mkdirSync(join(folder, 'batches/1'), { recursive: true });
    for (const f of ['key', 'batches/1/notes.md', 'batches/1/notes.json', 'batches/1/x.js']) writeFileSync(join(folder, f), f.endsWith('.json') ? JSON.stringify({ SECRET }) : f.endsWith('.js') ? `export default '${SECRET}'` : SECRET);
  };
  const refused = async (port: number, path: string) => {
    const r = await send(port, path);
    expect(r.text, path).not.toContain(SECRET);
    expect(r.status, path).toBe(403);
  };

  it.each([[undefined, '.zapfix'], ['notes', 'notes'], ['./tmp/my notes/', 'tmp/my notes'], ['tmp/[a]', 'tmp/[a]'], ['/rooted', 'rooted']])('is not served, with dir %s', async (dir, folder) => {
    const root = project();
    fill(join(root, folder));
    const port = await start(root, dir);
    const url = encodeURI(folder);
    for (const path of [
      `/${url}/key`, `/${url}/batches/1/notes.md`, `/${url}/batches/1/notes.json`, `/${url}/batches/1/notes.json?import`,
      `/${url}/batches/1/notes.md?raw`, `/${url}/batches/1/notes.md?import&raw`, `/${url}/batches/1/x.js`, `/${url}/batches/1/notes.md?url&inline`,
      `//${url}/key`, `/src/../${url}/key`, `/src/%2e%2e/${url}/key`, `/src/..%2f${url}/key`, `/${url}%2fkey`, `/${url}/key%3Fraw`, `/${url}/key%23x`,
      `http://localhost/${url}/key`, `//x/${url}/key`, `/src/..\\${url}/key`, `/%/../${url}/key`, `/../${basename(root)}/${url}/key`,
      `/@fs${encodeURI(root)}/${url}/key`, `/@fs/${encodeURI(root)}/${url}/batches/1/notes.md?raw`, `/@id${encodeURI(root)}/${url}/batches/1/x.js`,
      `/@id/${encodeURI(root)}/${url}/batches/1/x.js`, `${encodeURI(root)}/${url}/batches/1/x.js`,
    ]) await refused(port, path);
  });

  it('is not served in other letters, where the disk takes them for the same', async () => {
    const root = project();
    fill(join(root, '.zapfix'));
    const port = await start(root);
    const r = await send(port, '/.ZAPFIX/key');
    expect(r.text).not.toContain(SECRET);
    if (existsSync(join(root, '.ZAPFIX'))) expect(r.status).toBe(403);
  });

  it('is not served below a base', async () => {
    const root = project();
    fill(join(root, '.zapfix'));
    const port = await start(root, undefined, { base: '/app/' });
    for (const path of ['/app/.zapfix/key', '/app//.zapfix/key', `/app/@fs${root}/.zapfix/key`]) await refused(port, path);
    expect((await send(port, '/app/src/app.js')).status).toBe(200);
  });

  it('is not served from the public folder', async () => {
    const root = project();
    fill(join(root, 'public/notes'));
    await refused(await start(root, 'public/notes'), '/notes/key');
  });

  it('is not served when it lies outside the project, nor through a link to it', async () => {
    const root = project();
    const out = project();
    fill(join(out, 'notes'));
    symlinkSync(join(out, 'notes'), join(root, 'link'));
    const port = await start(root, `../${basename(out)}/notes`, { server: { fs: { strict: false } } });
    await refused(port, `/@fs${out}/notes/key`);
    await refused(port, '/link/key');
  });

  it('is not served when it came after the server', async () => {
    const root = project();
    const port = await start(root);
    fill(join(root, '.zapfix'));
    await refused(port, '/.zapfix/key');
  });

  it('is not served through an alias', async () => {
    const root = project();
    fill(join(root, '.zapfix'));
    const port = await start(root, undefined, { resolve: { alias: { '~': root, '@': join(root, 'src/lib') } } });
    const open: string[] = [];
    for (const at of ['/@id/~/', '/~/', '/@id/@/../../', '/@/../../']) {
      for (const file of ['batches/1/notes.md?raw', 'batches/1/notes.md?import&raw', 'batches/1/notes.md?url&inline', 'batches/1/notes.md?import&url&inline', 'batches/1/notes.json?import', 'batches/1/x.js', 'batches/1/x.js?import']) {
        const { text } = await send(port, `${at}.zapfix/${file}`);
        if (text.includes(SECRET) || text.includes(Buffer.from(SECRET).toString('base64'))) open.push(at + file);
      }
    }
    expect(open).toEqual([]);
  });

  it('is not served by a server that has Vite below a path of its own', async () => {
    const root = project();
    fill(join(root, '.zapfix'));
    await start(root);
    const outer = httpServer((req, res) => {
      Object.assign(req, { originalUrl: req.url });
      req.url = req.url!.replace('/outer', '');
      server!.middlewares(req, res);
    });
    const port = await new Promise<number>((done) => outer.listen(0, '127.0.0.1', () => done((outer.address() as AddressInfo).port)));
    try {
      await refused(port, '/outer/.zapfix/key');
    } finally {
      outer.close();
    }
  });

  it('takes nothing else with it', async () => {
    const root = project();
    fill(join(root, 'notes'));
    const port = await start(root, 'notes');
    mkdirSync(join(root, 'src/notes'));
    mkdirSync(join(root, 'notes-2'));
    writeFileSync(join(root, 'src/notes/a.js'), 'export const a = 1;');
    writeFileSync(join(root, 'notes-2/b.js'), 'export const b = 1;');
    for (const path of ['/', '/src/app.js', '/src/notes/a.js', '/notes-2/b.js', '/@id/__x00__virtual:zapfix/client', '/@vite/client', '/100%']) {
      expect((await send(port, path, { headers: { accept: 'text/html,*/*' } })).status, path).not.toBe(403);
    }
  });

  it('leaves the app alone when the notes are kept in the project folder itself', async () => {
    const root = project();
    fill(root);
    const port = await start(root, '.');
    expect((await send(port, '/src/app.js')).status).toBe(200);
    await refused(port, '/batches/1/notes.md');
  });
});
