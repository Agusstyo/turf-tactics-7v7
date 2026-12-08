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

// Score a frame as cover material. The strongest still is a
// Tidewater carrier in the act of charging a shot just outside the
// box: the HUD SHOT POWER bar and the charge arc around the carrier
// make "attack in progress" unmistakable at a glance. A fast pass in
// flight toward a Tidewater receiver is the next best cue, and a
// full-pace dribble break is the fallback. Frames right after a
// kickoff reset are rejected — they read as a formation, not an
// attack. Tier bases keep the order strict: charging (~300) beats
// pass-in-flight (~190) beats dribble (capped at 150).
function coverScore(state) {
  if (state.phase !== 'play') return -Infinity;
  if (state.clock < 25) return -Infinity;
  const messageActive = state.time < state.message.until;
  // Kickoff frames read as a formation, not an attack. A "Saved by"
  // message no longer rejects the frame: the charging/pass/dribble
  // gates below already require live attacking action, and the
  // rebound shot after a save is strong cover material — the
  // message pill adds the story without covering play.
  if (messageActive && state.message.text.startsWith('Kickoff')) {
    return -Infinity;
  }
  const owner = ownerOf(state);
  const liveScore = state.score.teal + state.score.ember > 0 ? 20 : 0;

  // Tier 1: charging a shot. Charging slows the carrier, so the
  // pace and trail gates from the dribble tier do not apply; what
  // matters is charge amount, position, and defenders converging.
  if (owner && owner.team === 'teal' && state.charge.active) {
    const amount = state.charge.amount;
    if (amount < 0.3 || amount > 0.92) return -Infinity;
    if (owner.x < 18 || owner.vx < 1.2) return -Infinity;
    let score = 170
      + (30 - Math.abs(amount - 0.62) * 80)
      + (26 - Math.abs(owner.x - 30) * 1.6)
      - Math.abs(owner.y) * 0.8
      + owner.speedNow * 3
      + Math.min(state.trail.length, 30) * 0.4
      + (state.stamina / 100) * 6
      + liveScore;
    if (owner.role === 'FW') score += 8;
    if (owner.role === 'MF') score += 4;
    if (state.clock > 35 && state.clock < 165) score += 10;
    const nearby = state.players.filter((p) => distance(p.x, p.y, owner.x, owner.y) < 24).length;
    score += nearby * 2.5;
    const defendersAhead = state.players.filter((p) => p.team === 'ember' && p.role !== 'GK'
      && p.x > owner.x && distance(p.x, p.y, owner.x, owner.y) >= 3.5
      && distance(p.x, p.y, owner.x, owner.y) < 13).length;
    score += defendersAhead * 10;
    // Drawn bodies are ~3.6m across, so a defender inside ~3.5m
    // merges with the carrier into one blob at screenshot size and
    // hides the ball. Clear pressure at 4-10m keeps the carrier's
    // silhouette, charge arc and press marker readable instead.
    let nearestOpp = Infinity;
    for (const p of state.players) {
      if (p.team === 'ember') nearestOpp = Math.min(nearestOpp, distance(p.x, p.y, owner.x, owner.y));
    }
    if (nearestOpp < 2.4) score -= 60;
    else if (nearestOpp < 3.5) score -= 35;
    else if (nearestOpp < 4) score += 2;
    // Reward grows with clearance up to 10m: past ~5.2m the charge
    // arc (drawn ~3.3m out) clears the presser's body entirely, so
    // carrier, ball, arc and press marker all stay separate shapes.
    else if (nearestOpp <= 10) score += 10 + (nearestOpp - 4) * 3.5;
    else score += 6;
    return score;
  }

  // Tier 2: a pass in flight to a Tidewater receiver, ball streaking
  // toward goal with its trail behind it.
  if (!owner && state.ball.intendedReceiverId && state.ball.intendedReceiverId.startsWith('teal')) {
    const ballSpeed = Math.hypot(state.ball.vx, state.ball.vy);
    if (ballSpeed < 20 || state.ball.x < 8 || state.ball.vx < 8) return -Infinity;
    if (state.trail.length < 10) return -Infinity;
    let score = 120 + ballSpeed * 1.2 + state.ball.x * 0.5 + liveScore;
    const nearby = state.players.filter((p) => distance(p.x, p.y, state.ball.x, state.ball.y) < 24).length;
    score += nearby * 2;
    // The receiver ring only reads if the receiver is not buried in
    // a cluster: reward clear separation, penalise a glued marker.
    const receiver = state.players.find((p) => p.id === state.ball.intendedReceiverId);
    if (receiver) {
      let nearestOpp = Infinity;
      for (const p of state.players) {
        if (p.team === 'ember') nearestOpp = Math.min(nearestOpp, distance(p.x, p.y, receiver.x, receiver.y));
      }
      if (nearestOpp < 3.5) score -= 20;
      else if (nearestOpp <= 10) score += 8;
    }
    return Math.min(score, 195);
  }

  // Tier 3: full-pace dribble break, as before.
  if (!owner || owner.team !== 'teal') return -Infinity;
  if (owner.x < 22 || owner.speedNow < 10.5 || owner.vx < 4) return -Infinity;
  if (state.trail.length < 12) return -Infinity;
  // The trail must stream behind the carrier, not sit in a puddle.
  const trailHead = state.trail[0];
  const trailSpread = distance(trailHead.x, trailHead.y, state.ball.x, state.ball.y);
  if (trailSpread < 4) return -Infinity;
  // Breaking toward goal reads best just outside the box, at full pace.
  let score = 60 - Math.abs(owner.x - 34) * 2.2 + owner.speedNow * 5 + trailSpread * 2;
  if (owner.role === 'FW') score += 8;
  if (owner.role === 'MF') score += 4;
  score += liveScore;
  if (state.clock > 35 && state.clock < 150) score += 12;
  const nearby = state.players.filter((p) => distance(p.x, p.y, owner.x, owner.y) < 24).length;
  score += nearby * 2.5;
  const pressure = state.players.some((p) => p.team === 'ember' && p.role !== 'GK'
    && p.x > owner.x && distance(p.x, p.y, owner.x, owner.y) >= 3.5
    && distance(p.x, p.y, owner.x, owner.y) < 11);
  if (pressure) score += 10;
  // Same separation rule as the charging tier: a glued defender
  // hides the carrier and ball at screenshot size.
  let nearestOpp = Infinity;
  for (const p of state.players) {
    if (p.team === 'ember') nearestOpp = Math.min(nearestOpp, distance(p.x, p.y, owner.x, owner.y));
  }
  if (nearestOpp < 3.5) score -= 35;
  else if (nearestOpp <= 10) score += 12;
  return Math.min(score, 150);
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
    // Charging frames score around 300; only a near-perfect one
    // (deep, central, defenders converging at readable distance,
    // live scoreline) ends the search early — otherwise the whole
    // match is scanned so the strongest attack frame wins.
    if (bestScore > 348) return restore(bestSnapshot);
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
