// phone-mem.mjs "query"…: runs each page in Chrome on the phone, one after the other, and tells how much memory its graphics process took at most. Closes the page above 2.5 GB, before Android closes Chrome.
import { execFile, execFileSync } from 'node:child_process'; import { promisify } from 'node:util';
const adb = (...a) => promisify(execFile)('adb', a).then((r) => r.stdout, () => ''), port = 'http://localhost:9333', wait = (ms) => new Promise((r) => setTimeout(r, ms));
const gpu = async () => Math.max(0, ...(await adb('shell', 'ps -A -o RSS,NAME | grep com.android.chrome:privileged')).split('\n').map((l) => parseInt(l) || 0)) / 1024;
for (const query of process.argv.slice(2)) {
  const url = `http://localhost:5694/pixi.html?${query}`; execFileSync('adb', ['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', `'${url}'`, 'com.android.chrome'], { stdio: 'ignore' });
  let tab, most = 0, log = [], end = 'time is up'; const t0 = Date.now(); for (let i = 0; i < 30 && !tab; i++) { await wait(400); tab = await fetch(`${port}/json/list`).then((r) => r.json()).then((l) => l.find((t) => t.url === url), () => null); }
  if (!tab) { console.log(query, 'did not open'); continue; }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; ws.onerror = r; }); ws.onmessage = ({ data }) => { const v = JSON.parse(data).result?.result?.value; if (v) log = v; }; let gone = false; ws.onclose = () => { gone = true; };
  const first = await gpu(); while (Date.now() - t0 < 60000) { if (!gone) ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { returnByValue: true, expression: '[Boolean(window.DONE), ...(window.LOG ?? [])]' } })); most = Math.max(most, await gpu()); if (most > 2500) { end = 'TOO MUCH'; break; } if (gone) { end = 'closed'; break; } if (log[0]) { end = 'done'; break; } await wait(250); }
  console.log(`${query}\n  ${end} after ${((Date.now() - t0) / 1000).toFixed(0)} s; graphics process ${first.toFixed(0)} → ${most.toFixed(0)} MB; ${log.filter((l) => /^frame 0|FAIL|RENDER|ERROR/.test(l)).join(' · ').slice(0, 300)}`); await fetch(`${port}/json/close/${tab.id}`).catch(() => {}); await wait(3500);
}
