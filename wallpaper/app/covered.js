/**
 * How much of a rectangle { x, y, width, height } the windows hide, from 0 to 1. macOS says that a window is covered only when not one pixel
 * of it is left, and beside an ordinary large window the menu bar and the Dock always leave some. So this looks at the space for windows alone.
 */
export function hiddenShare(rect, windows, across = 32, down = 20) {
  const over = windows.filter((w) => w.layer === 0); let hidden = 0;
  for (let i = 0; i < across; i++) for (let j = 0; j < down; j++) {
    const x = rect.x + ((i + 0.5) / across) * rect.width, y = rect.y + ((j + 0.5) / down) * rect.height;
    if (over.some((w) => x >= w.x && x < w.x + w.width && y >= w.y && y < w.y + w.height)) hidden++;
  }
  return hidden / (across * down);
}
