// Screenshot staging. Each scene runs the real simulation forward with
// the autopilot driving Tidewater, then freezes a genuine game frame —
// nothing is posed that the game itself cannot produce.

import { MATCH } from './config.js';
import { createMatch, startMatch, stepMatch, NEUTRAL_INPUT } from './match.js';
import { autopilotInput, distance } from './ai.js';

const STEP = MATCH.fixedStep;
const MAX_STEPS = Math.ceil((MATCH.durationSeconds + 20) / STEP);

function runSteps(state, count) {
  for (let i = 0; i < count; i += 1) {
    stepMatch(state, autopilotInput(state, STEP), STEP);
  }
}

function ownerOf(state) {
  return state.players.find((p) => p.id === state.ball.ownerId) || null;
}

// Score a frame as cover material: a Tidewater carrier breaking forward
// at pace deep in Emberfield territory, ball trail streaming, defenders
// converging, and a live scoreline. Frames right after a kickoff reset
// are rejected — they read as a formation, not an attack.
function coverScore(state) {
  const owner = ownerOf(state);
  if (!owner || owner.team !== 'teal') return -Infinity;
  if (state.phase !== 'play') return -Infinity;
  if (owner.x < 22 || owner.speedNow < 10.5 || owner.vx < 4) return -Infinity;
  if (state.trail.length < 12) return -Infinity;
  if (state.clock < 25) return -Infinity;
  const messageActive = state.time < state.message.until;
  if (messageActive && (state.message.text.startsWith('Kickoff') || state.message.text.startsWith('Saved by'))) {
    return -Infinity;
  }
  // The trail must stream behind the carrier, not sit in a puddle.
  const trailHead = state.trail[0];
  const trailSpread = distance(trailHead.x, trailHead.y, state.ball.x, state.ball.y);
  if (trailSpread < 4) return -Infinity;
  // Breaking toward goal reads best just outside the box, at full pace.
  let score = 60 - Math.abs(owner.x - 34) * 2.2 + owner.speedNow * 5 + trailSpread * 2;
  if (owner.role === 'FW') score += 8;
  if (owner.role === 'MF') score += 4;
  if (state.score.teal + state.score.ember > 0) score += 20;
  if (state.clock > 35 && state.clock < 150) score += 12;
  const nearby = state.players.filter((p) => distance(p.x, p.y, owner.x, owner.y) < 24).length;
  score += nearby * 2.5;
  const pressure = state.players.some((p) => p.team === 'ember' && p.role !== 'GK'
    && p.x > owner.x && distance(p.x, p.y, owner.x, owner.y) < 11);
  if (pressure) score += 10;
  return score;
}

function stageCover(seed) {
  const state = createMatch(seed);
  startMatch(state);
  let bestScore = -Infinity;
  let bestSnapshot = null;
  for (let i = 0; i < MAX_STEPS; i += 1) {
    stepMatch(state, autopilotInput(state, STEP), STEP);
    const score = coverScore(state);
    if (score > bestScore) {
      bestScore = score;
      bestSnapshot = snapshot(state);
    }
    if (bestScore > 210) return restore(bestSnapshot);
    if (state.phase === 'fulltime') break;
  }
  return bestSnapshot ? restore(bestSnapshot) : state;
}

function stageGoal(seed) {
  const state = createMatch(seed);
  startMatch(state);
  let firstGoalSnapshot = null;
  let earlyTealSnapshot = null;
  for (let i = 0; i < MAX_STEPS; i += 1) {
    stepMatch(state, autopilotInput(state, STEP), STEP);
    if (state.phase === 'goal') {
      // Let the confetti burst and the banner settle, then freeze.
      runSteps(state, Math.round(0.35 / STEP));
      const goal = state.lastGoal;
      if (goal && goal.team === 'teal' && goal.time >= 25) return state;
      if (goal && goal.team === 'teal' && !earlyTealSnapshot) earlyTealSnapshot = snapshot(state);
      if (!firstGoalSnapshot) firstGoalSnapshot = snapshot(state);
      // Keep hunting for a developed-match Tidewater goal.
      while (state.phase === 'goal') stepMatch(state, autopilotInput(state, STEP), STEP);
    }
    if (state.phase === 'fulltime') break;
  }
  if (earlyTealSnapshot) return restore(earlyTealSnapshot);
  return firstGoalSnapshot ? restore(firstGoalSnapshot) : state;
}

function stageKickoff(seed) {
  const state = createMatch(seed);
  // A few idle steps so the title pulse and ring animation are mid-cycle.
  for (let i = 0; i < 40; i += 1) stepMatch(state, NEUTRAL_INPUT, STEP);
  return state;
}

function stageFullTime(seed) {
  const state = createMatch(seed);
  startMatch(state);
  for (let i = 0; i < MAX_STEPS && state.phase !== 'fulltime'; i += 1) {
    stepMatch(state, autopilotInput(state, STEP), STEP);
  }
  for (let i = 0; i < 30; i += 1) stepMatch(state, NEUTRAL_INPUT, STEP);
  return state;
}

// Deep-copy the renderable parts of a state so the cover search can keep
// the best frame it saw even if a stronger one never arrives.
function snapshot(state) {
  return JSON.parse(JSON.stringify({
    phase: state.phase,
    phaseTimer: state.phaseTimer,
    clock: state.clock,
    time: state.time,
    score: state.score,
    stats: state.stats,
    scorers: state.scorers,
    players: state.players,
    ball: state.ball,
    controlledId: state.controlledId,
    stamina: state.stamina,
    charge: state.charge,
    message: state.message,
    lastGoal: state.lastGoal,
    confetti: state.confetti,
    trail: state.trail,
    shake: state.shake,
  }));
}

function restore(snap) {
  const state = createMatch(1);
  Object.assign(state, snap);
  state.events = [];
  return state;
}

export function stageShot(name, seed) {
  switch (name) {
    case 'cover': return stageCover(seed);
    case 'goal': return stageGoal(seed);
    case 'kickoff': return stageKickoff(seed);
    case 'fulltime': return stageFullTime(seed);
    default: return stageKickoff(seed);
  }
}
