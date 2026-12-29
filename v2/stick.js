// A thumb-stick for touch screens. It presses the keys that the walker listens to, and runs when pushed to its edge.
const KEYS = { KeyW: (x, y) => y < -0.38, KeyS: (x, y) => y > 0.38, KeyA: (x) => x < -0.38, KeyD: (x) => x > 0.38, ShiftLeft: (x, y) => Math.hypot(x, y) > 0.96 };

export function createStick(element, press) {
  const knob = element.firstElementChild, down = new Set(); let finger = null;
  function push(x, y) {
    const long = Math.max(1, Math.hypot(x, y)); x /= long; y /= long; knob.style.translate = `${x * 34}px ${y * 34}px`;
    for (const [code, on] of Object.entries(KEYS)) if (on(x, y) !== down.has(code)) { press(code, on(x, y)); if (on(x, y)) down.add(code); else down.delete(code); }
  }
  const move = (e) => { if (e.pointerId !== finger) return; const { left, top, width, height } = element.getBoundingClientRect(); push((e.clientX - left - width / 2) / (width * 0.42), (e.clientY - top - height / 2) / (height * 0.42)); };
  const release = (e) => { if (e.pointerId === finger) { finger = null; push(0, 0); } };
  element.addEventListener('pointerdown', (e) => { if (finger !== null) return; finger = e.pointerId; element.setPointerCapture(finger); move(e); });
  element.addEventListener('pointermove', move); element.addEventListener('pointerup', release); element.addEventListener('pointercancel', release);
}
