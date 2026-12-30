import { chromium } from 'playwright-core';
const [query = '', name = 'a'] = process.argv.slice(2), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal'] }), p = await b.newPage({ viewport: { width: 1200, height: 1440 } });
const seen = new Map(), tell = () => { let n = 0; for (const [t, c] of seen) if (n++ < 14) console.log(c > 1 ? `x${c}` : '', t); }; setTimeout(async () => { console.log('too slow'); tell(); await Promise.race([b.close(), new Promise((r) => setTimeout(r, 4000))]); process.exit(1); }, 100000); p.on('console', (m) => { const t = m.text().slice(0, 420); if (/^\[?Invalid|404/.test(t)) return; seen.set(t, (seen.get(t) ?? 0) + 1); }); p.on('pageerror', (e) => console.log('PAGEERROR', e.stack.slice(0, 1200)));
await p.goto(`http://localhost:5694/${/\bsole\b/.test(query) ? 'pixi' : 'index'}.html?${query}`, { waitUntil: 'commit' }); try { await p.waitForFunction(() => window.DONE, null, { timeout: 85000 }); } catch { console.log('not done'); }
for (const id of ['three', 'pixi']) if (await p.$(`#${id}`)) await p.locator(`#${id}`).screenshot({ path: `out/${name}-${id}.png` });
await (await import('node:fs/promises')).writeFile(`out/${name}-bits.json`, await p.evaluate(() => JSON.stringify(window.BITS ?? {})));
tell(); await b.close(); process.exit(0);
