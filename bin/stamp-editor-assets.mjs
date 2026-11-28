// Post-build: give the admin's guide-editor bundle a new URL on every change.
//
// assets/guide-editor.js / .css keep the same file name on every build (the
// admin page is plain HTML that Vite doesn't process, so it can't use Vite's
// hashed names). Cloudflare and browsers cached that fixed URL for a year, so
// after a deploy admins kept getting the old editor. This rewrites the two
// references in dist/admin.html to `?v=<content hash>`: a changed bundle gets
// a new URL (cache miss everywhere), an unchanged one keeps its cache.
// admin.html itself is served no-cache, so the new URLs always reach people.
//
// Runs after `vite build` (see package.json "build"). Fails the build loudly
// if the files or references it expects are missing, rather than shipping a
// page that silently keeps the stale URL.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const adminPath = path.join(dist, 'admin.html');

const hashOf = (file) => createHash('sha256')
  .update(readFileSync(path.join(dist, 'assets', file)))
  .digest('hex')
  .slice(0, 10);

let html = readFileSync(adminPath, 'utf8');
for (const file of ['guide-editor.js', 'guide-editor.css']) {
  const v = hashOf(file);
  // Matches the plain or an already-stamped reference: assets/guide-editor.js(?v=...)
  const ref = new RegExp(`(["'])assets/${file.replace('.', '\\.')}(?:\\?v=[0-9a-f]+)?\\1`, 'g');
  const count = (html.match(ref) || []).length;
  if (count === 0) {
    console.error(`[stamp] no reference to assets/${file} in dist/admin.html`);
    process.exit(1);
  }
  html = html.replace(ref, `$1assets/${file}?v=${v}$1`);
  console.log(`[stamp] assets/${file} → ?v=${v} (${count} reference${count === 1 ? '' : 's'})`);
}
writeFileSync(adminPath, html);
