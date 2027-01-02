import { realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';

/** The path as the disk knows it: links followed, letters as they are. What does not exist is kept as written below the last folder that does. */
function real(path: string): string {
  const missing: string[] = [];
  for (let p = path; ; p = dirname(p)) {
    try {
      return join(realpathSync.native(p), ...missing);
    } catch {
      if (dirname(p) === p) return path;
      missing.unshift(basename(p));
    }
  }
}

function within(folder: string, path: string): boolean {
  const r = relative(folder, path);
  return r !== '..' && !r.startsWith(`..${sep}`) && !isAbsolute(r);
}

/** What is valid is decoded, the rest stays: one stray `%` must not hide a path. */
const decode = (s: string) =>
  s.replace(/(?:%[0-9a-f]{2})+/gi, (part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });

function notesFolder(root: string, dir: string): string {
  const out = real(join(root, dir)); // as writeBatch() does
  // With the project inside the notes folder (`dir: '.'`) only the batches are notes.
  return within(out, real(root)) ? join(out, 'batches') : out;
}

/** The same for a module, once Vite has resolved it: an alias can lead here from a URL that does not show it. */
export function isNotes(id: string, dir: string, root: string): boolean {
  const file = id.split('?')[0];
  return isAbsolute(file) && within(notesFolder(root, dir), real(file));
}

/** Every file Vite could take this URL for: below the project or the public folder, or by its full path. */
function filesOf(url: string, { root, base, publicDir }: Places): string[] {
  const paths = [url.split('?')[0]];
  try {
    // Parts of Vite read the URL this way, which drops a host and turns `\` into `/`.
    paths.push(new URL(url, 'http://localhost').pathname);
  } catch {
    /* not a URL: only the path as it is written */
  }
  const files: string[] = [];
  for (const written of paths) {
    const path = decode(written);
    const all = path.startsWith(base) ? [path, `/${path.slice(base.length)}`] : [path];
    for (let p of all) {
      for (;;) {
        files.push(resolve('/', p), join(root, p), join(root, normalize(p)));
        if (publicDir) files.push(join(publicDir, normalize(p)));
        const inner = /^\/+@(?:fs|id)\/(.*)$/s.exec(p);
        if (!inner) break;
        // On Windows a full path starts with its drive, not with a slash.
        p = /^[a-z]:/i.test(inner[1]) ? inner[1] : `/${inner[1]}`;
      }
    }
  }
  return files;
}

export interface Places {
  root: string;
  base: string;
  publicDir: string;
}

/**
 * Whether the URL leads into the notes folder. Decided by where the file is and not by a pattern for
 * `server.fs.deny`: setting that from a plugin drops Vite's own entries, and `dir` may hold glob characters.
 */
export function leadsToNotes(url: string, dir: string, places: Places): boolean {
  const notes = notesFolder(places.root, dir);
  return filesOf(url, places).some((file) => within(notes, real(file)));
}
