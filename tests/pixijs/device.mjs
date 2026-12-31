// device.mjs "query" name: the same page in Chrome on a phone joined by USB, steered over its debugging port.
// Before it: adb reverse tcp:5694 tcp:5694; adb forward tcp:9333 localabstract:chrome_devtools_remote
import { writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
const [query = '', name = 'phone'] = process.argv.slice(2), port = 'http://localhost:9333', url = `http://localhost:5694/${/\bsole\b/.test(query) ? 'pixi' : 'index'}.html?${query}`;
const open = async () => { try { return (await (await fetch(`${port}/json/list`)).json()).find((t) => t.url === url); } catch { return undefined; } };
if (!(await open())) execFileSync('adb', ['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', `'${url}'`, 'com.android.chrome']); let tab; for (let i = 0; i < 40 && !tab; i++) { await new Promise((r) => setTimeout(r, 500)); try { tab = (await (await fetch(`${port}/json/list`)).json()).find((t) => t.url === url); } catch { /* Chrome is still starting */ } }
if (!tab) { console.log('the page did not open'); process.exit(1); }
const ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map(); let next = 0;
await new Promise((r) => ws.addEventListener('open', r)); ws.addEventListener('close', () => { if (process.exitCode === undefined) { console.log('the page was closed: the browser gave it up'); process.exit(1); } }); const said = new Map(); ws.addEventListener('message', ({ data }) => { const m = JSON.parse(data); const e = m.method === 'Log.entryAdded' ? m.params.entry.text : m.method === 'Runtime.consoleAPICalled' && /error|warning/.test(m.params.type) ? m.params.args.map((a) => a.value ?? a.description ?? '').join(' ') : m.method === 'Runtime.exceptionThrown' ? m.params.exceptionDetails.exception?.description : null; if (e) said.set(e, (said.get(e) ?? 0) + 1); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const id = ++next; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const run = async (expression) => { const m = await Promise.race([send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }), new Promise((r) => setTimeout(r, 8000, {}))]); return m.result?.result?.value; };
send('Log.enable'); send('Runtime.enable');
let broken = null; ws.addEventListener('message', ({ data }) => { const m = JSON.parse(data); if (m.method === 'Runtime.exceptionThrown') { broken = m.params.exceptionDetails.exception?.description ?? 'error'; console.log('the page failed:', broken.slice(0, 300)); } });
const until = Date.now() + 100000; let done = false, told = 0, quiet = 0; while (!done && !broken && Date.now() < until && quiet < 6) { await new Promise((r) => setTimeout(r, 1000)); const log = await run('[Boolean(window.DONE), ...(window.LOG ?? [])]'); if (!log) { quiet++; continue; } quiet = 0; done = log[0]; for (const line of log.slice(1 + told)) console.log('·', line.slice(0, 300)); told = log.length - 1; }
if (!done) console.log('not done');
for (const line of await run('[navigator.userAgent, `gpu ${Boolean(navigator.gpu)}`, `${innerWidth}x${innerHeight} @${devicePixelRatio}`, ...(window.LOG ?? [])]') ?? []) console.log(line.slice(0, 600));
if (name !== 'none') for (const id of ['three', 'pixi']) { const data = await run(`document.getElementById('${id}')?.toDataURL('image/jpeg', 0.85)`); if (data) await writeFile(`out/${name}-${id}.jpg`, Buffer.from(data.split(',')[1], 'base64')); }
await writeFile(`out/${name}-said.txt`, [...said].map(([t, n]) => `x${n} ${t}`).join('\n----\n'));
ws.close = () => {}; process.exitCode = 0; await fetch(`${port}/json/close/${tab.id}`).catch(() => {}); process.exit(0);
