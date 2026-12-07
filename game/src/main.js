// Boot and game loop: builds the match, wires input, rendering, HUD and
// audio together, and runs the fixed-timestep simulation. With a
// ?shot=<name> parameter it stages one screenshot scene instead.

import { MATCH, VIEW } from './config.js';
import { parseSeedFromUrl } from './rng.js';
import { createMatch, startMatch, restartMatch, stepMatch } from './match.js';
import { createRenderer } from './render.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW.canvasWidth;
canvas.height = VIEW.canvasHeight;

const renderer = createRenderer(canvas);
const hud = createHud(canvas);
const audio = createAudio();
const input = createInput(canvas, renderer.screenToWorld);

const params = new URLSearchParams(window.location.search);
const seed = parseSeedFromUrl(window.location.search);
const shotName = params.get('shot');

function drawFrame(state) {
  renderer.draw(state);
  hud.draw(state);
}

if (shotName) {
  const staged = stageShot(shotName, seed);
  drawFrame(staged);
  window.__shotReady = shotName;
} else {
  const state = createMatch(seed);
  let lastTimestamp = performance.now();
  let accumulator = 0;
  let paused = false;

  function frame(timestamp) {
    const elapsed = Math.min(0.1, (timestamp - lastTimestamp) / 1000);
    lastTimestamp = timestamp;
    accumulator += elapsed;

    if (input.consumePause() && state.phase === 'play') paused = !paused;
    if (input.consumeMute()) audio.toggleMute();

    if (state.phase === 'title' && input.consumeStart()) {
      audio.unlock();
      startMatch(state);
    } else if (state.phase === 'fulltime' && input.consumeRestart()) {
      audio.unlock();
      restartMatch(state);
    } else {
      input.consumeStart();
      input.consumeRestart();
    }

    if (paused) accumulator = 0;
    while (accumulator >= MATCH.fixedStep) {
      const frameInput = input.poll();
      stepMatch(state, frameInput, MATCH.fixedStep);
      audio.playEvents(state.events);
      accumulator -= MATCH.fixedStep;
    }
    drawFrame(state);
    if (paused) drawPausedOverlay();
    requestAnimationFrame(frame);
  }

  function drawPausedOverlay() {
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(7,22,36,0.55)';
    ctx.fillRect(0, 0, VIEW.canvasWidth, VIEW.canvasHeight);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px system-ui, sans-serif';
    ctx.fillText('PAUSED', VIEW.canvasWidth / 2, VIEW.canvasHeight / 2);
    ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillText('press P to resume · M to mute', VIEW.canvasWidth / 2, VIEW.canvasHeight / 2 + 38);
  }

  drawFrame(state);
  requestAnimationFrame(frame);
}
