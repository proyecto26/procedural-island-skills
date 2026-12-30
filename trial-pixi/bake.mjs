// Translates every surface and pass of the four islands once, for WebGPU and for WebGL 2, into out/code-<api>.json. Needs the server of serve.mjs.
import { chromium } from 'playwright-core'; import { writeFile } from 'node:fs/promises';
const WORLDS = ['village', 'town', 'alpine', 'volcanic'], plain = (v) => JSON.stringify(v).replace(/\b(\w*?[A-Za-z_])\d+\b/g, '$1'); let bad = 0;
const jobs = ['webgpu', 'webgl'].flatMap((api) => WORLDS.map((world) => ({ api, world }))), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal'] });
const one = async (job) => {
  const p = await b.newPage(), said = []; let broken; const stop = new Promise((r) => { broken = r; }); p.on('pageerror', (e) => { said.push(e.message); broken(); }); p.on('console', (m) => /uniform\?|FAIL|pass uniform/.test(m.text()) && said.push(m.text()));
  await p.goto(`http://localhost:5694/index.html?bake=1&quick=1&hour=22&api=${job.api}&world=${job.world}`, { waitUntil: 'commit' }); await Promise.race([stop, p.waitForFunction(() => window.DONE, null, { timeout: 85000 }).catch(() => said.push('not done'))]);
  Object.assign(job, await p.evaluate(() => ({ codes: window.CODES, clashes: window.CLASHES }))); for (const t of [...said, ...job.clashes.map((c) => `two codes for ${c}`)]) { bad++; console.log(job.api, job.world, t.slice(0, 300)); } await p.close();
};
const queue = [...jobs]; await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await one(queue.shift()); })); await b.close();
for (const api of ['webgpu', 'webgl']) {
  const all = {}, held = {}; for (const { codes, world } of jobs.filter((j) => j.api === api)) for (const [id, code] of Object.entries(codes ?? {})) { if (all[id] && plain(all[id]) !== plain(code)) { bad++; console.log(api, world, 'differs from', held[id], id); } all[id] ??= code; held[id] ??= world; }
  const text = JSON.stringify(all); await writeFile(`${import.meta.dirname}/out/code-${api}.json`, text); console.log(api, Object.keys(all).length, 'codes', text.length, 'bytes');
  // What has no name stays for good as it is now, so these are worth a look.
  if (api === 'webgpu') for (const [id, { fields }] of Object.entries(all)) for (const [n, f] of Object.entries(fields)) if (!f.name) console.log('for good', id, n, JSON.stringify(f.value));
}
process.exit(bad ? 1 : 0);
