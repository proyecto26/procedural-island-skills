// Copies the engine of the skill into this branch, and lists the files of the page in index.html so that browsers fetch them all at once.
//   node tools/update.mjs              the engine of origin/main
//   node tools/update.mjs v0.2.0       that of a tag, branch or commit
//   node tools/update.mjs --list       only the list, after a change to the page
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const page = readFileSync('index.html', 'utf8'), { imports } = JSON.parse(page.match(/<script type="importmap">(.*?)<\/script>/s)[1]), files = new Set();
const from = process.argv[2] ?? 'origin/main', fetched = from !== '--list', remove = (path) => rmSync(path, { recursive: true, force: true });
if (fetched) {
  if (!/^[\w./-]+$/.test(from)) throw new Error(`Not a tag, branch or commit: ${from}`);
  execSync('git fetch --quiet --tags origin main'); execSync(`git rev-parse --quiet --verify ${from}^{commit}`);
  remove('engine.new'); mkdirSync('engine.new');
  execSync(`set -o pipefail; git archive ${from} skills/procedural-worlds/assets/engine/src | tar -x --strip-components=5 -C engine.new`, { shell: '/bin/bash' });
  // These two run the demo pages of the skill. page.js takes their place here.
  for (const file of ['main.js', 'gallery.js']) remove(`engine.new/${file}`);
}

function visit(file) {
  if (files.has(file)) return; files.add(file);
  for (const [, name] of readFileSync(fetched ? file.replace(/^engine\//, 'engine.new/') : file, 'utf8').matchAll(/(?:^|[;\n}])\s*(?:import|export)\b[^;'"]*?\bfrom\s*['"]([^'"]+)['"]/g)) {
    const known = Object.keys(imports).find((key) => (key.endsWith('/') ? name.startsWith(key) : name === key));
    if (!known && !name.startsWith('.')) throw new Error(`${file} imports ${name}, which the import map of index.html does not know`);
    visit(posix.normalize(known ? imports[known] + name.slice(known.length) : posix.join(posix.dirname(file), name)));
  }
}
visit('worker.js'); files.clear(); visit('page.js');
const list = [...files].map((file) => `  <link rel="modulepreload" href="${file}">\n`).join('');
writeFileSync('index.new.html', page.replace(/(<!-- files:.*?-->\n).*?( *<!-- \/files -->)/s, (_, before, after) => before + list + after));
// Up to here nothing has changed. An engine.old that is there already comes from an update that was broken off: this stops then, so that nothing gets lost.
if (fetched) { renameSync('engine', 'engine.old'); renameSync('engine.new', 'engine'); }
renameSync('index.new.html', 'index.html'); if (fetched) remove('engine.old');
console.log(`${files.size} files listed`);
