// TUMBLEFORGE — pointer and keyboard input.
// One clear job: turn mouse/touch/keyboard into tool actions on the game state.
// The game logic lives in main.js; this file only translates events into calls.

export function attachInput(canvas, handlers) {
  let dragging = false;
  let downPos = null;
  let downBody = null;

  function toWorld(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    handlers.audioUnlock();
    const p = toWorld(e);
    dragging = true;
    downPos = p;
    downBody = handlers.pointerDown(p, e);
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) {
      handlers.hover(toWorld(e));
      return;
    }
    handlers.pointerMove(toWorld(e), downPos, downBody);
  });

  function end(e) {
    if (!dragging) return;
    dragging = false;
    handlers.pointerUp(toWorld(e), downPos, downBody);
    downPos = null;
    downBody = null;
  }
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    handlers.key(e.key.toLowerCase(), e);
  });
}
