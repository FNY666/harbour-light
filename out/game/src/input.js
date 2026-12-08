// The keyboard and the mouse. The human plays with the arrow keys or WASD, sprints with Shift,
// shoots with Space, passes with J, clears with K, switches player with Tab and restarts with R.
// The action keys are kept clear of the movement keys: A moves left and S moves down, so neither
// can also be the pass and the clear, or neither action would ever fire.

export const KEYMAP = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  shoot: ['Space'],
  pass: ['KeyJ'],
  clear: ['KeyK'],
  switch: ['Tab'],
  pause: ['KeyP', 'Escape'],
  restart: ['KeyR'],
};

export function createInput(target = window) {
  const down = new Set();
  const pressed = new Set();
  const state = {
    down,
    pressed,
    // The mouse aims the shot: where the pointer is on the pitch.
    aim: { x: 0, y: 0 },
    hasAim: false,
  };

  const onKeyDown = (event) => {
    if (event.repeat) return;
    down.add(event.code);
    pressed.add(event.code);
    // The keys the game uses are not the browser's: no scrolling, no tabbing away.
    if (isGameKey(event.code)) event.preventDefault();
  };
  const onKeyUp = (event) => {
    down.delete(event.code);
  };
  const onBlur = () => {
    down.clear();
  };

  target.addEventListener('keydown', onKeyDown, { passive: false });
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('blur', onBlur);

  return {
    state,
    /** Read the held keys into a movement vector. */
    move() {
      let x = 0;
      let y = 0;
      if (isDown(state, KEYMAP.left)) x -= 1;
      if (isDown(state, KEYMAP.right)) x += 1;
      if (isDown(state, KEYMAP.up)) y -= 1;
      if (isDown(state, KEYMAP.down)) y += 1;
      return { x, y };
    },
    sprint() {
      return isDown(state, KEYMAP.sprint);
    },
    /** True once, when a key goes down. */
    tapped(codes) {
      for (const code of codes) {
        if (pressed.has(code)) {
          pressed.delete(code);
          return true;
        }
      }
      return false;
    },
    /** Called at the end of every frame: the tap set is emptied. */
    endFrame() {
      pressed.clear();
    },
    destroy() {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('blur', onBlur);
    },
  };
}

function isDown(state, codes) {
  for (const code of codes) if (state.down.has(code)) return true;
  return false;
}

function isGameKey(code) {
  for (const list of Object.values(KEYMAP)) {
    if (list.includes(code)) return true;
  }
  return false;
}
