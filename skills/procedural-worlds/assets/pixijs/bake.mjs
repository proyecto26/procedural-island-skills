// node bake.mjs: translates every surface and pass of the four islands in the three qualities once, also what is indoors, far away or only there in a strong wind, for WebGPU and for WebGL 2, into dist/code-<api>.json, and makes the package.
// Needs Chrome, and takes about a minute. A recipe of your own belongs in WORLDS if it has surfaces that the others have not.
import { spawn } from 'node:child_process'; import { pack, pages } from './build.mjs';
import { alike } from './bake/alike.js'; import { FORMAT } from '../ports/format.js'; import { open } from '../ports/tools/browser.mjs'; import { mkdir, writeFile } from 'node:fs/promises';
const WORLDS = ['village', 'town', 'alpine', 'volcanic']; let bad = 0;
await pages(); const server = spawn(process.execPath, [`${import.meta.dirname}/tools.mjs`, 'serve'], { stdio: 'ignore' }); process.on('exit', () => server.kill());
// The server of `npm run serve` will do as well, if it is there already.
for (let i = 0; !await fetch('http://localhost:5694/index.html').then((r) => r.ok, () => false); i++) { if (i === 50) { console.log('port 5694 does not answer'); process.exit(1); } await new Promise((r) => setTimeout(r, 100)); }
const jobs = ['webgpu', 'webgl'].flatMap((api) => WORLDS.flatMap((world) => ['low', 'medium', 'high'].map((quality) => ({ api, world, quality })))), b = await open();
const one = async (job) => {
  const p = await b.newPage(), said = []; let broken; const stop = new Promise((r) => { broken = r; }); p.on('pageerror', (e) => { said.push(e.message); broken(); }); p.on('console', (m) => /uniform\?|FAIL|pass uniform/.test(m.text()) && said.push(m.text()));
  await p.goto(`http://localhost:5694/index.html?bake=1&quick=1&strict=1&check=1&hour=22&wind=3&api=${job.api}&world=${job.world}&quality=${job.quality}${job.world === 'village' && job.quality === 'high' ? '&all=1' : ''}`, { waitUntil: 'commit' }); await Promise.race([stop, p.waitForFunction(() => window.DONE, null, { timeout: 85000 }).catch(() => said.push('not done'))]);
  Object.assign(job, await p.evaluate(() => ({ codes: window.CODES, clashes: window.CLASHES }))); for (const t of [...said, ...job.clashes.map((c) => `two codes for ${c}`)]) { bad++; console.log(job.api, job.world, job.quality, t.slice(0, 300)); } await p.close();
};
const queue = [...jobs]; await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await one(queue.shift()); })); await b.close(); server.kill();
// Both are looked at before either is written, so that a fault leaves the shaders of before as they are.
const files = ['webgpu', 'webgl'].map((api) => {
  const all = {}, held = {};
  for (const { codes, world } of jobs.filter((j) => j.api === api)) for (const [id, code] of Object.entries(codes ?? {})) {
    if (all[id] && alike(all[id]) !== alike(code)) { bad++; console.log(api, world, 'differs from', held[id], id); } all[id] ??= code; held[id] ??= world;
  }
  return { api, all };
});
const names = files.map(({ all }) => Object.keys(all).sort().join()); if (names[0] !== names[1]) { bad++; console.log('the two do not have the same codes'); }
if (bad) { console.log('nothing was written'); process.exit(1); }
await mkdir(`${import.meta.dirname}/dist`, { recursive: true });
for (const { api, all } of files) { const text = JSON.stringify({ format: FORMAT, ...all }); await writeFile(`${import.meta.dirname}/dist/code-${api}.json`, text); console.log(api, Object.keys(all).length, 'codes', text.length, 'bytes'); }
// What has no name stays for good as it is now, so these are worth a look.
for (const [id, { fields }] of Object.entries(files[0].all)) for (const [n, f] of Object.entries(fields)) if (!f.name) console.log('for good', id, n, JSON.stringify(f.value));
await pack();
