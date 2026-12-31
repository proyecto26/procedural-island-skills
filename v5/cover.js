// The first picture of an island is made like the cover of a magazine: its name stands in the sea behind it, and peaks and towers pass in front of the letters.
import * as THREE from 'three/webgpu';
import { createLetters } from './letters.js';

const SIZE = 360, LINE = 0.86, CAPITAL = 0.63; // pixels of the lettering, and by its size the next line below and the height of a capital
/**
 * By the height of the picture where the letters stand: how wide the name may be, and how far it may move aside if there is room.
 * In a narrow window it takes a share of the width instead. So a name always stands where it does in the photo of the same shape.
 */
const WIDE = 1.28, ASIDE = 0.1;
/** How high over the sea the line is on which the letters stand, by their size: enough for the tail of a g. */
const RAISED = 0.25;
const { clamp, degToRad, lerp } = THREE.MathUtils;

/** `family` is a font that has been loaded. Call `update` before every picture. */
export function createCover({ stage, camera, controls, atmosphere }, family) {
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d'), letters = createLetters(stage, { canvas, atmosphere }), day = new THREE.Color('#fffdf6'), night = new THREE.Color('#6f86b8'), tint = new THREE.Color();
  let world = null, lines = [], box = { w: 1, h: 1, low: 0 }, first = 0, metres = 1, beside = 0;

  /** One line, or two in a tall window. */
  function write(name, number, tall) {
    const next = tall ? [name, `${number}`] : [`${name} ${number}`]; if (`${next}` === `${lines}`) return; lines = next; const font = `700 ${SIZE}px ${family}`, edge = SIZE * 0.22; pen.font = font; first = pen.measureText(`${name} `).width / SIZE;
    const long = Math.max(...lines.map((l) => pen.measureText(l).width)); canvas.width = Math.ceil(long + edge * 2); canvas.height = Math.ceil(SIZE * (0.76 + LINE * (lines.length - 1)) + edge * 2);
    pen.fillStyle = '#000'; pen.fillRect(0, 0, canvas.width, canvas.height); Object.assign(pen, { font, textAlign: 'center', globalCompositeOperation: 'lighter' });
    // Red holds the letters and green the air around them.
    for (const [color, blur] of [['#0f0', edge * 0.9], ['#0f0', edge * 0.5], ['#f00', 0]]) { Object.assign(pen, { fillStyle: color, shadowColor: color, shadowBlur: blur }); lines.forEach((l, i) => pen.fillText(l, canvas.width / 2, edge + SIZE * (0.6 + LINE * i))); }
    pen.globalCompositeOperation = 'source-over'; pen.shadowBlur = 0; letters.renew();
    box = { w: canvas.width / SIZE, h: canvas.height / SIZE, long: long / SIZE, low: (canvas.height - edge) / SIZE - 0.6 - LINE * (lines.length - 1) };
  }

  /** Where the letters stand when one looks from (x, z) along (dx, dz): on a circle around the island, out at sea. */
  function behind(x, z, dx, dz) { const far = world.radius * 1.42, b = x * dx + z * dz, t = -b + Math.sqrt(Math.max(0, b * b - x * x - z * z + far * far)); return { x: x + dx * t, z: z + dz * t }; }

  /** Looks for the side from which the island, its village and its name can all be seen, with light that shows their shapes. */
  function compose(next) {
    world = next; const { field, center: c, radius } = world, away = radius * 1.46, up = 0.41 * radius, look = 0.15 * radius, sun = Math.atan2(atmosphere.sunDirection.x, atmosphere.sunDirection.z);
    const high = Math.tan(degToRad(camera.fov / 2)) * 2, two = lines.length > 1, share = two ? 0.88 * camera.aspect : Math.min(WIDE, 0.9 * camera.aspect), room = Math.min(ASIDE, (camera.aspect - share) / 2 - 0.03), columns = 18; let best = null;
    // Trees stand on the lower land.
    const ground = (x, z) => { const y = field.heightAt(x, z); return y + (y > 1.5 && y < 30 ? 7 : 1); };
    for (let turn = -2.1; turn <= 2.11; turn += 0.14) {
      const a = sun + turn, dx = -Math.sin(a), dz = -Math.cos(a), eye = { x: c.x - dx * away, y: c.y + up, z: c.z - dz * away }, at = behind(c.x, c.z, dx, dz), tall = high * Math.hypot(at.x - eye.x, at.z - eye.z);
      const width = Math.min(tall * share, box.long * 74), size = width / box.long, blocked = (x, y, z) => { for (let t = 0.12; t < 0.98; t += 0.02) if (ground(lerp(eye.x, x, t), lerp(eye.z, z, t)) > lerp(eye.y, y, t)) return 1; return 0; };
      let before = 0; for (const s of [-26, 0, 26]) before += blocked(c.x - dz * s, c.y + 5, c.z + dx * s) / 3;
      for (const side of camera.aspect < 1.25 || room < 0.02 ? [0] : [0, -1, 1]) {
        const aside = side * tall * room; let hidden = 0, worst = 0, row = 0;
        // Letters that are half covered can be read. Two in a row that are gone cannot, nor can the number without its digits.
        for (let i = 0; i < columns; i++) { const s = ((i + 0.5) / columns - 0.5) * width + aside, x = at.x - dz * s, z = at.z + dx * s, digit = two || i / columns > first / box.long; let gone = 0; for (const k of [0.25, 0.55, 0.85]) gone += blocked(x, size * (RAISED + CAPITAL * k), z) / 3; hidden += gone * (digit ? 2.4 : 1) / columns; row = gone > 0.45 ? row + (digit ? 2 : 1) : 0; worst = Math.max(worst, row); }
        const score = hidden * 3 + Math.max(0, worst - 2) * 0.3 + before * 1.5 + Math.abs(Math.abs(turn) - 1) * 0.55 + Math.abs(side) * 0.12; if (!best || score < best.score) best = { score, eye, size, hidden, worst, turn, aside };
      }
    }
    metres = best.size; beside = best.aside; camera.position.set(best.eye.x, Math.max(best.eye.y, field.heightAt(best.eye.x, best.eye.z) + 4), best.eye.z); controls.target.set(c.x, c.y + look, c.z); controls.update(); return best;
  }

  /** `shown` goes from 0 to 1. */
  function update(shown) {
    if (shown <= 0.01 || world === null) { letters.hide(); return; }
    const { target } = controls, x = target.x - camera.position.x, z = target.z - camera.position.z, l = Math.hypot(x, z) || 1, at = behind(target.x, target.z, x / l, z / l);
    letters.place({ x: at.x - (z / l) * beside, y: metres * (RAISED - box.low), z: at.z + (x / l) * beside, turn: Math.atan2(-x, -z), width: box.w * metres, height: box.h * metres, shown: clamp(shown, 0, 1), tint: tint.copy(day).lerp(night, atmosphere.night) });
  }
  return { write, compose, update };
}
