// compare.mjs name ...: how far the picture of PixiJS (out/<name>-babylon.png) is from that of three.js (out/<name>-three.png). Ends with 1 past the limits.
// Both are first made four times smaller, so that a leaf that has moved by a pixel does not count, but a wall of another colour does.
// `a:b` compares two files given by their names without .png.
import { readFile } from 'node:fs/promises'; import { inflateSync } from 'node:zlib';
export const LIMITS = { psnr: 36, mean: 2.5, worst: 9, patch: 20 }, SHRINK = 4, NX = 8, NY = 5;
export async function picture(file) {
  const b = await readFile(file), parts = []; let at = 8, w, h, c; while (at < b.length) { const n = b.readUInt32BE(at), type = b.toString('latin1', at + 4, at + 8), d = b.subarray(at + 8, at + 8 + n); if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); if (d[8] !== 8 || d[12]) throw new Error('not a picture of this kind'); c = { 2: 3, 6: 4 }[d[9]]; } if (type === 'IDAT') parts.push(d); at += n + 12; }
  const raw = inflateSync(Buffer.concat(parts)), line = w * c, out = new Uint8Array(line * h);
  for (let y = 0; y < h; y++) { const f = raw[y * (line + 1)]; for (let x = 0; x < line; x++) { const i = y * line + x, a = x >= c ? out[i - c] : 0, u = y ? out[i - line] : 0, d = x >= c && y ? out[i - line - c] : 0, v = raw[y * (line + 1) + 1 + x], p = a + u - d, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - d); out[i] = v + [0, a, u, (a + u) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? u : d][f]; } }
  return { w, h, c, data: out };
}
const small = ({ w, h, c, data }) => { const W = Math.floor(w / SHRINK), H = Math.floor(h / SHRINK), out = new Float32Array(W * H * 3); for (let y = 0; y < H * SHRINK; y++) for (let x = 0; x < W * SHRINK; x++) for (let k = 0; k < 3; k++) out[((y >> 2) * W + (x >> 2)) * 3 + k] += data[(y * w + x) * c + k] / SHRINK ** 2; return { W, H, out }; };
export async function compare(one, two) {
  const [a, b] = (await Promise.all([picture(one), picture(two)])).map(small); if (a.W !== b.W || a.H !== b.H) throw new Error('not of one size');
  let sum = 0; const { W, H } = a, regions = Array.from({ length: NX * NY }, () => ({ n: 0, d: [0, 0, 0] })); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const r = regions[Math.floor((y * NY) / H) * NX + Math.floor((x * NX) / W)]; r.n++; for (let k = 0; k < 3; k++) { const d = b.out[(y * W + x) * 3 + k] - a.out[(y * W + x) * 3 + k]; sum += d * d; r.d[k] += d; } }
  // Patches of 24 by 24 pixels: something small that is missing shows here, and nowhere else.
  let patch = 0, spot = [0, 0]; for (let y = 0; y + 6 <= H; y += 3) for (let x = 0; x + 6 <= W; x += 3) { const d = [0, 0, 0]; for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) d[k] += b.out[((y + j) * W + x + i) * 3 + k] - a.out[((y + j) * W + x + i) * 3 + k]; const v = Math.max(...d.map(Math.abs)) / 36; if (v > patch) { patch = v; spot = [x * SHRINK, y * SHRINK]; } }
  const far = regions.map(({ n, d }) => Math.max(...d.map((v) => Math.abs(v / n)))), worst = Math.max(...far), psnr = 10 * Math.log10(65025 / (sum / a.out.length)); return { psnr, patch, spot, mean: far.reduce((x, y) => x + y) / far.length, worst, at: [far.indexOf(worst) % NX, Math.floor(far.indexOf(worst) / NX)], tone: regions[far.indexOf(worst)].d.map((v) => Math.round(v / regions[far.indexOf(worst)].n)) };
}
export const within = (r) => r.psnr >= LIMITS.psnr && r.mean <= LIMITS.mean && r.worst <= LIMITS.worst && r.patch <= LIMITS.patch;
export const tell = (r) => `${r.psnr.toFixed(1)} dB, regions ${r.mean.toFixed(1)}, worst ${r.worst.toFixed(1)} at ${r.at} by ${r.tone}, patch ${r.patch.toFixed(0)} at ${r.spot}`;
if (process.argv[1] === import.meta.filename) {
  let bad = process.argv.length > 2 ? 0 : 1; if (bad) console.log('nothing to compare'); for (const name of process.argv.slice(2)) try { const [x, y] = name.includes(':') ? name.split(':') : [`${name}-three`, `${name}-babylon`], r = await compare(`${import.meta.dirname}/out/${x}.png`, `${import.meta.dirname}/out/${y}.png`), ok = within(r); if (!ok) bad++; console.log(ok ? 'same ' : 'DIFFERS', name.padEnd(24), tell(r)); } catch (e) { bad++; console.log('DIFFERS', name, e.message); }
  process.exit(bad ? 1 : 0);
}
