// Copies the engine of the skill into this branch, with the three.js that it needs, and lists the files of the page in index.html so that browsers fetch them all at once.
//   node tools/update.mjs              the engine of origin/main
//   node tools/update.mjs v0.2.0       that of a tag, branch or commit
//   node tools/update.mjs --list       only the list, after a change to the page
// The first two need pnpm (npm i -g pnpm).
import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const page = readFileSync('index.html', 'utf8'), { imports } = JSON.parse(page.match(/<script type="importmap">(.*?)<\/script>/s)[1]), files = new Set();
const from = process.argv[2] ?? 'origin/main', fetched = from !== '--list', remove = (path) => rmSync(path, { recursive: true, force: true });
/** The folders that an update replaces, where the new ones are put together, and three.js as npm has it. */
const PARTS = ['engine', 'three'], NEW = 'update.new', NPM = `${NEW}/node_modules/three`;
if (fetched) {
  if (!/^[\w./-]+$/.test(from)) throw new Error(`Not a tag, branch or commit: ${from}`);
  execSync('git fetch --quiet --tags origin main'); execSync(`git rev-parse --quiet --verify ${from}^{commit}`);
  remove(NEW); mkdirSync(NEW);
  execSync(`set -o pipefail; git archive ${from} skills/procedural-worlds/assets/engine | tar -x --strip-components=4 -C ${NEW}`, { shell: '/bin/bash' });
  renameSync(`${NEW}/src`, `${NEW}/engine`);
  // These two run the demo pages of the skill. page.js takes their place here.
  for (const file of ['main.js', 'gallery.js']) remove(`${NEW}/engine/${file}`);
  // The lock file of the engine tells which three.js. npm has it only in full, which is more than twice as much to load.
  execSync('pnpm install --frozen-lockfile --prefer-offline', { cwd: NEW, stdio: ['ignore', 'ignore', 'inherit'] });
  const { minify } = await import(pathToFileURL(createRequire(resolve(NEW, 'package.json')).resolve('vite'))), { version } = JSON.parse(readFileSync(`${NPM}/package.json`, 'utf8'));
  mkdirSync(`${NEW}/three`); copyFileSync(`${NPM}/LICENSE`, `${NEW}/three/LICENSE`);
  for (const name of ['three.core.js', 'three.nodes.js', 'three.webgpu.js', 'three.tsl.js']) {
    const { code, errors } = await minify(name, readFileSync(`${NPM}/build/${name}`, 'utf8'), { module: true }); if (errors.length) throw new Error(`${name} could not be made smaller: ${errors[0].message}`);
    writeFileSync(`${NEW}/three/${name}`, `// three.js ${version}, minified. MIT license: see LICENSE.\n${code}`);
  }
}

/** Where a file of the page is until the update is complete. */
const now = (file) => (fetched && PARTS.includes(file.split('/')[0]) ? `${NEW}/${file}` : file);
function visit(file) {
  if (files.has(file)) return; files.add(file);
  // three.js has hundreds of addons. Only those that are used come along.
  if (fetched && file.startsWith('three/addons/')) { mkdirSync(posix.dirname(now(file)), { recursive: true }); copyFileSync(file.replace('three/addons', `${NPM}/examples/jsm`), now(file)); }
  for (const [, name] of readFileSync(now(file), 'utf8').matchAll(/(?:^|[;\n}])\s*(?:import|export)\b[^;'"]*?\bfrom\s*['"]([^'"]+)['"]/g)) {
    const known = Object.keys(imports).find((key) => (key.endsWith('/') ? name.startsWith(key) : name === key));
    if (!known && !name.startsWith('.')) throw new Error(`${file} imports ${name}, which the import map of index.html does not know`);
    visit(posix.normalize(known ? imports[known] + name.slice(known.length) : posix.join(posix.dirname(file), name)));
  }
}
visit('worker.js'); files.clear(); visit('page.js');
const list = [...files].map((file) => `  <link rel="modulepreload" href="${file}">\n`).join('');
writeFileSync('index.new.html', page.replace(/(<!-- files:.*?-->\n).*?( *<!-- \/files -->)/s, (_, before, after) => before + list + after));
// Up to here nothing has changed. An update.old that is there already comes from an update that was broken off: this stops then, so that nothing gets lost.
if (fetched) { mkdirSync('update.old'); for (const part of PARTS) { renameSync(part, `update.old/${part}`); renameSync(`${NEW}/${part}`, part); } }
renameSync('index.new.html', 'index.html'); if (fetched) { remove('update.old'); remove(NEW); }
console.log(`${files.size} files listed`);
