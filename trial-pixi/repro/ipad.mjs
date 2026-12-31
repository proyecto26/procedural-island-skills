// node ipad.mjs repro/ipad.mjs <rounds> <address part>...: opens the small scene in turn with each choice; every opening counts, whatever its end.
import { appendFile } from 'node:fs/promises';
export default async ({ go, run, wait, shot, log }) => { const [rounds, ...choices] = process.argv.slice(3), tally = {};
  for (let i = 0; i < Number(rounds); i++) for (const q of choices) { let s, end; try {
    await go(`https://proyecto26.com/procedural-island-skills/trial-pixi/${q.startsWith('lab') ? 'lab.html?api=webgpu&quality=medium&' + q.slice(4) : 'repro.html?' + q}&v=${Date.now()}`); await wait(q.startsWith('lab') ? 11000 : 6000);
    // Safari tells of a lost device only when it is asked for something.
    await run('navigator.gpu.requestAdapter(); await new Promise((r) => setTimeout(r, 300))'); s = await run('return { ...STATE, now: performance.now() }'); await wait(1500); const t = await run('return { pictures: STATE.pictures, now: performance.now(), lost: STATE.lost }');
    end = s.lost || t.lost ? 'lost' : !s.ready ? 'not ready' : 'stayed'; s = { ...s, lost: s.lost ?? t.lost, rate: Math.round((t.pictures - s.pictures) / (t.now - s.now) * 1000) }; if (i === 0) await shot(`repro-${q.replace(/\W/g, '-')}`);
  } catch (e) { end = 'session ended'; s = String(e.message).slice(0, 120); }
    (tally[q] ??= {})[end] = (tally[q][end] ?? 0) + 1; await appendFile('out/repro-ipad.jsonl', `${JSON.stringify({ at: new Date().toISOString(), q, end, s })}\n`); log(i + 1, q.padEnd(24), end.padEnd(12), typeof s === 'string' ? s : `${s.api} ${s.size} ${s.rate}/s ${s.grown ?? ''} ${s.pipelines ? `pipelines ${s.pipelines}, longest wait ${s.longest} ms` : ''} ${s.lost ? JSON.stringify(s.lost) : ''} ${s.errors.slice(0, 2).join(' | ').slice(0, 200)}`); if (end === 'session ended') { log(JSON.stringify(tally)); return; } }
  log(JSON.stringify(tally)); };
