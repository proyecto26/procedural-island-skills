// ask.mjs "query" "code": opens the page and answers what the code gives there.
import { open } from './browser.mjs';
const b = await open(), p = await b.newPage(); p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 600)));
setTimeout(() => { console.log('too slow'); process.exit(1); }, Number(process.env.WAIT ?? 60000));
if (process.env.INIT) await p.addInitScript(process.env.INIT); await p.goto(`http://localhost:5694/index.html?${process.argv[2]}`); await p.waitForFunction(() => window.DONE, null, { timeout: 50000 });
console.log(JSON.stringify(await p.evaluate(process.argv[3]), null, 1)); await b.close(); process.exit(0);
