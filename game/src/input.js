// Keyboard and mouse input, translated into the neutral input shape the
// match simulation consumes. A quick tap of Space (or a click) passes; a
// hold charges a shot that fires on release.

import { KICKS } from './config.js';

export function createInput(canvas, screenToWorld) {
  const keys = new Set();
  const state = {
    mouseX: 0,
    mouseY: 0,
    mouseInCanvas: false,
    pressStartedAt: 0,
    pressKind: null, // 'key' | 'mouse'
    queuedPass: false,
    queuedShot: null, // { charge, aimX, aimY, hasAim }
    startPressed: false,
    restartPressed: false,
    pausePressed: false,
    mutePressed: false,
  };

  function nowSeconds() {
    return performance.now() / 1000;
  }

  function beginPress(kind) {
    if (state.pressKind) return;
    state.pressKind = kind;
    state.pressStartedAt = nowSeconds();
  }

  function endPress() {
    if (!state.pressKind) return;
    const held = nowSeconds() - state.pressStartedAt;
    const kind = state.pressKind;
    state.pressKind = null;
    if (held < KICKS.tapSeconds) {
      state.queuedPass = true;
    } else {
      const aim = screenToWorld(state.mouseX, state.mouseY);
      state.queuedShot = {
        charge: Math.min(1, held / KICKS.shotChargeSeconds),
        aimX: aim.x,
        aimY: aim.y,
        hasAim: kind === 'mouse' && state.mouseInCanvas,
      };
    }
  }

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
    keys.add(key);
    if (key === ' ' && !event.repeat) beginPress('key');
    if (key === 'enter') state.startPressed = true;
    if (key === 'r') state.restartPressed = true;
    if (key === 'p') state.pausePressed = true;
    if (key === 'm') state.mutePressed = true;
  });

  window.addEventListener('keyup', (event) => {
    const key = event.key.toLowerCase();
    keys.delete(key);
    if (key === ' ') endPress();
  });

  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    state.mouseX = ((event.clientX - rect.left) / rect.width) * canvas.width;
    state.mouseY = ((event.clientY - rect.top) / rect.height) * canvas.height;
    state.mouseInCanvas = true;
  });
  canvas.addEventListener('mouseleave', () => {
    state.mouseInCanvas = false;
  });
  canvas.addEventListener('mousedown', (event) => {
    state.startPressed = true;
    state.restartPressed = true;
    beginPress('mouse');
    event.preventDefault();
  });
  window.addEventListener('mouseup', () => {
    if (state.pressKind === 'mouse') endPress();
  });
  canvas.addEventListener('touchstart', (event) => {
    state.startPressed = true;
    state.restartPressed = true;
    event.preventDefault();
  }, { passive: false });

  // Build one frame of neutral input. Pass/shoot edges are consumed here.
  function poll() {
    let moveX = 0;
    let moveY = 0;
    if (keys.has('a') || keys.has('arrowleft')) moveX -= 1;
    if (keys.has('d') || keys.has('arrowright')) moveX += 1;
    if (keys.has('w') || keys.has('arrowup')) moveY -= 1;
    if (keys.has('s') || keys.has('arrowdown')) moveY += 1;
    const len = Math.hypot(moveX, moveY);
    if (len > 0) {
      moveX /= len;
      moveY /= len;
    }
    const aim = screenToWorld(state.mouseX, state.mouseY);
    const charging = state.pressKind !== null;
    const held = charging ? nowSeconds() - state.pressStartedAt : 0;
    const input = {
      moveX,
      moveY,
      sprint: keys.has('shift'),
      passPressed: state.queuedPass,
      charging,
      chargeAmount: charging ? Math.min(1, held / KICKS.shotChargeSeconds) : 0,
      shootReleased: state.queuedShot !== null,
      aimX: state.queuedShot ? state.queuedShot.aimX : aim.x,
      aimY: state.queuedShot ? state.queuedShot.aimY : aim.y,
      hasAim: state.queuedShot ? state.queuedShot.hasAim : state.mouseInCanvas,
    };
    if (state.queuedShot) input.chargeAmount = state.queuedShot.charge;
    state.queuedPass = false;
    state.queuedShot = null;
    return input;
  }

  function consumeStart() {
    const value = state.startPressed;
    state.startPressed = false;
    return value;
  }

  function consumeRestart() {
    const value = state.restartPressed;
    state.restartPressed = false;
    return value;
  }

  function consumePause() {
    const value = state.pausePressed;
    state.pausePressed = false;
    return value;
  }

  function consumeMute() {
    const value = state.mutePressed;
    state.mutePressed = false;
    return value;
  }

  return { poll, consumeStart, consumeRestart, consumePause, consumeMute };
}
