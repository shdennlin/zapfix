import { describe, expect, it } from 'vitest';
import { EDITORS, editorUrl } from '../src/core/editor.js';

const at = (file: string, line?: number, column?: number) => ({ file, line, column });

describe('the address that opens a file in an editor', () => {
  it('has the full path, the line and the column', () => {
    expect(editorUrl('vscode', at('/app/src/Card.jsx', 12, 5), '/app')).toBe('vscode://file/app/src/Card.jsx:12:5');
    expect(editorUrl('zed', at('/app/src/Card.jsx', 12, 5), '/app')).toBe('zed://file/app/src/Card.jsx:12:5');
    expect(editorUrl('insiders', at('/app/a.js', 1, 1), '/app')).toBe('vscode-insiders://file/app/a.js:1:1');
    expect(editorUrl('vscodium', at('/app/a.js', 1, 1), '/app')).toBe('vscodium://file/app/a.js:1:1');
  });
  it('makes a relative path full: Svelte gives one from the folder the server runs in', () => {
    expect(editorUrl('vscode', at('src/App.svelte', 7, 2), '/app')).toBe('vscode://file/app/src/App.svelte:7:2');
    expect(editorUrl('vscode', at('src/App.svelte', 7, 2), '/app/')).toBe('vscode://file/app/src/App.svelte:7:2');
  });
  it('leaves out what is not known', () => {
    expect(editorUrl('vscode', at('/app/Card.vue'), '/app')).toBe('vscode://file/app/Card.vue');
    expect(editorUrl('vscode', at('/app/Card.vue', 3), '/app')).toBe('vscode://file/app/Card.vue:3');
  });
  it('keeps signs in a path from being read as part of the address', () => {
    expect(editorUrl('vscode', at('/my app/[id]/a#b?c%.svelte', 1), '/')).toBe('vscode://file/my%20app/%5Bid%5D/a%23b%3Fc%25.svelte:1');
  });
  it('knows a path of Windows', () => {
    expect(editorUrl('vscode', at('C:\\app\\src\\a.jsx', 5, 10), 'C:\\app')).toBe('vscode://file/C:/app/src/a.jsx:5:10');
    expect(editorUrl('vscode', at('src/a.svelte', 5), 'C:\\app')).toBe('vscode://file/C:/app/src/a.svelte:5');
  });
  it('is none for Auto, an editor it does not know, or a file it does not know', () => {
    expect(editorUrl('auto', at('/app/a.js', 1), '/app')).toBeNull();
    expect(editorUrl('constructor', at('/app/a.js', 1), '/app')).toBeNull();
    expect(editorUrl('vscode', {}, '/app')).toBeNull();
    expect(editorUrl('vscode', at('src/a.js', 1), undefined)).toBeNull();
  });
  it('offers Auto first', () => expect(EDITORS[0]).toMatchObject({ key: 'auto' }));
});
