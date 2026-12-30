// Chrome without a window. While it is being updated it now and then does not start, so this tries again.
import { chromium } from 'playwright-core';
export async function open(more = []) { for (let i = 0; ; i++) try { return await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal', ...more] }); } catch (e) { if (i === 5) throw e; await new Promise((r) => setTimeout(r, 1500)); } }
