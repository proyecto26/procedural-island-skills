// Chrome without a window. While it is being updated it now and then does not start, so this tries again. Closing it may wait for ever too, so that gets ten seconds.
import { createRequire } from 'node:module';
/** Takes Playwright from where PLAYWRIGHT_FROM says, from the folder one is in, or from a port that has it. */
function playwright() {
  const ports = ['pixijs', 'babylonjs', 'playcanvas'].map((port) => `${import.meta.dirname}/../../${port}/package.json`);
  for (const from of [process.env.PLAYWRIGHT_FROM, `${process.cwd()}/package.json`, ...ports].filter(Boolean)) try { return createRequire(from)('playwright-core'); } catch { /* not there */ }
  throw new Error('Run `npm install` in the folder of a port first.');
}
export async function open(more = []) { const { chromium } = playwright(); for (let i = 0; ; i++) try { const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal', ...more] }), close = b.close.bind(b); b.close = () => Promise.race([close(), new Promise((r) => setTimeout(r, 10000))]); return b; } catch (e) { if (i === 5) throw e; await new Promise((r) => setTimeout(r, 1500)); } }
