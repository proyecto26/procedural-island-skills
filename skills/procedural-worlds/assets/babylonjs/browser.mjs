// Chrome without a window. While it is being updated it now and then does not start, so this tries again. Closing it may wait for ever too, so that gets ten seconds.
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url)('playwright-core');
export async function open(more = []) { for (let i = 0; ; i++) try { const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal', ...more] }), close = b.close.bind(b); b.close = () => Promise.race([close(), new Promise((r) => setTimeout(r, 10000))]); return b; } catch (e) { if (i === 5) throw e; await new Promise((r) => setTimeout(r, 1500)); } }
export { chromium };
