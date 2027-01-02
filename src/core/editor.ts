import type { SourceRef } from '../types.js';

export interface Editor {
  key: string;
  name: string;
  /** What its addresses start with. None: Vite looks for the editor that is running. */
  scheme?: string;
}

/**
 * Editors whose address for a file, line and column is given by their makers; others can be found by Auto.
 * VS Code: https://code.visualstudio.com/docs/configure/command-line#_opening-vs-code-with-urls
 * VSCodium is the same program with its own scheme: `urlProtocol` in VSCodium's prepare_vscode.sh.
 * Zed: crates/zed/src/zed/open_listener.rs, and the tests in it.
 */
export const EDITORS: readonly Editor[] = [
  { key: 'auto', name: 'Auto' },
  { key: 'vscode', name: 'VS Code', scheme: 'vscode' },
  { key: 'insiders', name: 'VS Code Insiders', scheme: 'vscode-insiders' },
  { key: 'vscodium', name: 'VSCodium', scheme: 'vscodium' },
  { key: 'zed', name: 'Zed', scheme: 'zed' },
];

const isFull = (path: string) => /^(\/|[A-Za-z]:\/)/.test(path);

/** The address that opens the file in that editor; null when Vite has to do it. `cwd` is where the dev server runs. */
export function editorUrl(key: string, source: Pick<SourceRef, 'file' | 'line' | 'column'>, cwd: string | undefined): string | null {
  const scheme = EDITORS.find((e) => e.key === key)?.scheme;
  if (!scheme || !source.file) return null;
  const slashes = (path: string) => path.replace(/\\/g, '/');
  let path = slashes(source.file);
  if (!isFull(path)) {
    if (!cwd) return null;
    path = `${slashes(cwd).replace(/\/$/, '')}/${path}`;
  }
  const safe = path.split('/').map((part, i) => (i === 0 ? part : encodeURIComponent(part))).join('/');
  const at = source.line ? `:${source.line}${source.column ? `:${source.column}` : ''}` : '';
  return `${scheme}://file${safe.startsWith('/') ? '' : '/'}${safe}${at}`;
}
