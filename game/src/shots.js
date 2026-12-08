// Screenshot staging. Each scene runs the real simulation forward with
// the autopilot driving Tidewater, then freezes a genuine game frame —
// nothing is posed that the game itself cannot produce.

import { MATCH, PITCH } from './config.js';
import { createMatch, startMatch, stepMatch, NEUTRAL_INPUT } from './match.js';
import { autopilotInput, distance } from './ai.js';

const STEP = MATCH.fixedStep;
const MAX_STEPS = Math.ceil((MATCH.durationSeconds + 20) / STEP);

// What the multi-seed searches picked, recorded for the build
// report: winning seed, frame type and score for the cover, and
// the full-time seed choice. Read via getStageReports().
const stageReports = { cover: null, goal: null, fulltime: null };

export function getStageReports() {
  return stageReports;
}

// Whether a shot frame's cluster is clean enough for the cover
// early-exit: the ball at least 5m from every outfield body
// (keeper and shooter exempt) and the shooter at least 4.5m
// from his nearest marker. A capped score with the ball or the
// shooter glued to a defender is not a near-perfect frame,
// however deep it is.
function shotClusterClean(state) {
  let nearest = Infinity;
  for (const p of state.players) {
    if (p.role === 'GK' || p.id === state.ball.lastKickerId) continue;
    nearest = Math.min(nearest, distance(p.x, p.y, state.ball.x, state.ball.y));
  }
  if (nearest < 5) return false;
  const keeper = state.players.find((p) => p.team === 'ember' && p.role === 'GK');
  if (keeper && keeper.diveTimer <= 0
    && distance(keeper.x, keeper.y, state.ball.x, state.ball.y) < 4.5) return false;
  const shooter = state.players.find((p) => p.id === state.ball.lastKickerId);
  if (!shooter) return true;
  let shooterOpp = Infinity;
  for (const p of state.players) {
    if (p.team !== 'ember' || p.role === 'GK') continue;
    shooterOpp = Math.min(shooterOpp, distance(p.x, p.y, shooter.x, shooter.y));
  }
  return shooterOpp >= 4.5;
}

function frameType(state) {
  const ballSpeed = Math.hypot(state.ball.vx, state.ball.vy);
  if (!state.ball.ownerId && !state.ball.intendedReceiverId && ballSpeed >= 40) return 'shot';
  if (state.charge.active) return 'charging';
  if (!state.ball.ownerId && state.ball.intendedReceiverId) return 'pass';
  return 'dribble';
}

// A cover frame must never show a dead stamina bar: below 25 the
// bar reads as broken at contact size, so those frames are
// penalised; a healthy mid-range bar is rewarded.
function staminaShaping(state) {
  if (state.stamina < 25) return -30;
  if (state.stamina >= 40 && state.stamina <= 90) return 10;
  return 0;
}

function runSteps(state, count) {
  for (let i = 0; i < count; i += 1) {
    stepMatch(state, autopilotInput(state, STEP), STEP);
  }
}

function ownerOf(state) {
  return state.players.find((p) => p.id === state.ball.ownerId) || null;
}

// Score a frame as cover material. v4 puts a shot in flight at
// the top: a struck ball streaking toward the Emberfield goal
// with its trail and speed streaks behind it is the one still
// that reads as pure action at 300px, where a charging carrier
// can still look like a standing dot. Below it, a Tidewater
// carrier charging a shot (HUD SHOT POWER bar, charge arc and
// the v4 aim arrow), then a fast pass in flight toward a
// Tidewater receiver — its dashed lane is itself shrink-proof
// evidence of a move developing — and a full-pace dribble break
// as the fallback. Frames right after a kickoff reset are
// rejected: they read as a formation, not an attack. Tier bases
// keep the order strict: shot (~320-380) beats charging (~300)
// beats pass-in-flight (capped at 210) beats dribble (150).
function coverScore(state) {
  if (state.phase !== 'play') return -Infinity;
  if (state.clock < 25) return -Infinity;
  const messageActive = state.time < state.message.until;
  // Kickoff frames read as a formation, not an attack. A "Saved by"
  // message no longer rejects the frame: the shot/charging/pass
  // gates below already require live attacking action, and the
  // rebound shot after a save is strong cover material — the
  // message pill adds the story without covering play.
  if (messageActive && state.message.text.startsWith('Kickoff')) {
    return -Infinity;
  }
  const owner = ownerOf(state);
  const liveScore = state.score.teal + state.score.ember > 0 ? 20 : 0;

  // Tier 0: a Tidewater shot in flight toward the Emberfield
  // goal. Shot speed (40+) separates a strike from any pass
  // (passes cap at 36), and a shot carries no intended receiver.
  // The ball must be in the attacking half with a developed
  // trail, still short of the goal line — a ball already in the
  // net belongs to the goal scene — and not flying so wide of
  // the goal mouth that the still reads as a miss.
  if (!owner && !state.ball.intendedReceiverId) {
    const ballSpeed = Math.hypot(state.ball.vx, state.ball.vy);
    if (ballSpeed >= 40 && state.ball.vx > 15 && state.ball.x > 12
      && state.trail.length >= 12 && state.ball.x < PITCH.width / 2) {
      const wideBy = Math.abs(state.ball.y) - PITCH.goalHalfWidth;
      if (wideBy > 12) return -Infinity;
      let score = 320
        + ballSpeed * 0.8
        + Math.min(state.trail.length, 30) * 0.5
        + liveScore
        + staminaShaping(state);
      // A keeper caught mid-dive in the same frame is pure drama.
      const keeper = state.players.find((p) => p.team === 'ember' && p.role === 'GK');
      const keeperDiving = Boolean(keeper && keeper.diveTimer > 0);
      if (keeperDiving) score += 25;
      // The shooter still in frame behind the ball ties the strike
      // to the player who hit it.
      const shooter = state.players.find((p) => p.id === state.ball.lastKickerId)
        || state.players.filter((p) => p.team === 'teal' && p.role === 'FW')
          .sort((a, b) => distance(a.x, a.y, state.ball.x, state.ball.y)
            - distance(b.x, b.y, state.ball.x, state.ball.y))[0];
      if (shooter && shooter.x < state.ball.x
        && distance(shooter.x, shooter.y, state.ball.x, state.ball.y) < 20) score += 10;
      // Shaping inside the cap: central, deep balls with bodies
      // around the goalmouth outrank a hopeful strike from range.
      score += Math.max(0, 16 - Math.abs(state.ball.y) * 1.1);
      score += Math.min(12, Math.max(0, state.ball.x - 20) * 0.3);
      const goalmouthBodies = state.players.filter((p) => p.x > 34).length;
      score += Math.min(10, goalmouthBodies * 2);
      if (wideBy > 8) score -= 15;
      // Ball separation: drawn bodies are ~4.3m across and a
      // lifted ball draws ~4.6m across, so a ball within ~3m of
      // an outfield body merges with it at contact size and the
      // strike stops reading. The keeper is exempt — a ball
      // arriving at a diving keeper is the drama, and the ball
      // draws on top with its halo. The shooter gets a gentler
      // rule: just-struck balls start at his feet, but a frame a
      // stride later separates cleanly.
      let nearestBody = Infinity;
      for (const p of state.players) {
        if (p.role === 'GK' || p.id === state.ball.lastKickerId) continue;
        nearestBody = Math.min(nearestBody, distance(p.x, p.y, state.ball.x, state.ball.y));
      }
      // Separation penalties apply after the 380 cap below: the
      // cap has enough headroom to absorb them otherwise, and a
      // glued cluster must actually lose to a clean strike.
      let separationPenalty = 0;
      if (nearestBody < 3) separationPenalty += 45;
      else if (nearestBody < 4.2) separationPenalty += 25;
      else if (nearestBody < 5) separationPenalty += 8;
      else if (nearestBody >= 5.5) score += 6;
      if (shooter && distance(shooter.x, shooter.y, state.ball.x, state.ball.y) < 3) {
        separationPenalty += 15;
      }
      // The keeper is exempt from the outfield separation rule,
      // but a ball already on top of him merges ball and keeper
      // into one blob at contact size. A strike still a few
      // metres out — ball distinct, keeper set, trail between —
      // reads cleanest, so very close arrivals are penalised.
      if (keeper && !keeperDiving) {
        const keeperDist = distance(keeper.x, keeper.y, state.ball.x, state.ball.y);
        if (keeperDist < 4.5) separationPenalty += 16;
        else if (keeperDist < 6) separationPenalty += 7;
      }
      // The shooter himself must be a separate shape: a defender
      // glued to him merges shooter, marker, name pill and ball
      // into one blob at contact size, however clear the ball is.
      if (shooter) {
        let shooterOpp = Infinity;
        for (const p of state.players) {
          if (p.team !== 'ember' || p.role === 'GK') continue;
          shooterOpp = Math.min(shooterOpp, distance(p.x, p.y, shooter.x, shooter.y));
        }
        if (shooterOpp < 3.5) separationPenalty += 40;
        else if (shooterOpp < 4.5) separationPenalty += 18;
      }
      // The 380 cap keeps the tier ordering honest, but many
      // strikes reach it; a sub-point tie-break (keeper diving,
      // then a live scoreline, then depth and centrality) lets
      // the most dramatic capped frame win instead of the first.
      const tieBreak = (keeperDiving ? 0.4 : 0)
        + (liveScore > 0 ? 0.25 : 0)
        + Math.min(0.2, state.ball.x * 0.004)
        + Math.max(0, 0.1 - Math.abs(state.ball.y) * 0.005);
      return Math.min(score, 380) - separationPenalty + tieBreak;
    }
  }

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
      + staminaShaping(state)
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
    let score = 120 + ballSpeed * 1.2 + state.ball.x * 0.5 + liveScore + staminaShaping(state);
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
    // v4 raises the pass cap 195 -> 210: a pass-in-flight cover
    // puts the dashed pass lane itself in the still, which is
    // strong shrink-proof evidence. The shot tier still outranks it.
    return Math.min(score, 210);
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
  let score = 60 - Math.abs(owner.x - 34) * 2.2 + owner.speedNow * 5 + trailSpread * 2
    + staminaShaping(state);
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

// v4 searches seeds 1..12 for the cover and keeps the global
// best frame: a single seed's strongest attack is often a
// charging carrier, while another seed produces the shot in
// flight that reads best at contact size. The winning seed is
// recorded in the stage report (shots.json names it), and the
// search itself is deterministic, so any seed parameter returns
// the same winning frame. The only early exit is a near-perfect
// shot-tier frame — deep, central, scored above 370 — where
// scanning further seeds cannot meaningfully improve the still.
function stageCover(seed) {
  let bestScore = -Infinity;
  let bestSnapshot = null;
  let bestSeed = seed;
  let bestType = null;
  for (let searchSeed = 1; searchSeed <= 12; searchSeed += 1) {
    const state = createMatch(searchSeed);
    startMatch(state);
    for (let i = 0; i < MAX_STEPS; i += 1) {
      stepMatch(state, autopilotInput(state, STEP), STEP);
      const score = coverScore(state);
      if (score > bestScore) {
        bestScore = score;
        bestSnapshot = snapshot(state);
        bestSeed = searchSeed;
        bestType = frameType(state);
      }
      if (bestType === 'shot' && bestScore > 370 && bestSnapshot.ball.x > 30
        && shotClusterClean(bestSnapshot)) break;
      if (state.phase === 'fulltime') break;
    }
    if (bestType === 'shot' && bestScore > 370 && bestSnapshot.ball.x > 30
      && shotClusterClean(bestSnapshot)) break;
  }
  stageReports.cover = {
    seed: bestSeed,
    score: Math.round(bestScore * 10) / 10,
    type: bestType,
    clock: bestSnapshot ? bestSnapshot.clock : null,
    stamina: bestSnapshot ? Math.round(bestSnapshot.stamina) : null,
  };
  if (bestSnapshot) return restore(bestSnapshot);
  const fallback = createMatch(seed);
  startMatch(fallback);
  return fallback;
}

function stageGoal(seed) {
  const state = createMatch(seed);
  startMatch(state);
  let firstGoalSnapshot = null;
  let earlyTealSnapshot = null;
  let developedTealSnapshot = null;
  let bannerClearSnapshot = null;
  // The GOAL banner occupies roughly x -29..29, y -26..-8 in
  // world units (560x168px centred at 640,268); a frame with no
  // player centre under it (expanded by a body radius) keeps
  // the banner's edges clean.
  const bannerClear = (s) => s.players.every(
    (p) => p.x < -31.5 || p.x > 31.5 || p.y < -28.2 || p.y > -6,
  );
  for (let i = 0; i < MAX_STEPS; i += 1) {
    stepMatch(state, autopilotInput(state, STEP), STEP);
    if (state.phase === 'goal') {
      // Let the confetti burst and the banner settle, then freeze.
      runSteps(state, Math.round(0.35 / STEP));
      const goal = state.lastGoal;
      if (goal && goal.team === 'teal' && goal.time >= 25) {
        // v4 prefers a developed-match Tidewater goal whose
        // frozen frame catches the Emberfield keeper mid-dive
        // (diveTimer still running): a beaten keeper stretched
        // across the goalmouth is the drama the banner alone
        // cannot show. The first such frame wins outright;
        // otherwise the first developed teal goal is kept as
        // the fallback while the search continues.
        const keeper = state.players.find((p) => p.team === 'ember' && p.role === 'GK');
        if (keeper && keeper.diveTimer > 0) {
          stageReports.goal = { seed, scorer: goal.name, time: goal.time, keeperDiving: true };
          return state;
        }
        if (!developedTealSnapshot) developedTealSnapshot = snapshot(state);
        if (!bannerClearSnapshot && bannerClear(state)) bannerClearSnapshot = snapshot(state);
      }
      if (goal && goal.team === 'teal' && !earlyTealSnapshot) earlyTealSnapshot = snapshot(state);
      if (!firstGoalSnapshot) firstGoalSnapshot = snapshot(state);
      // Keep hunting for a developed-match Tidewater goal.
      while (state.phase === 'goal') stepMatch(state, autopilotInput(state, STEP), STEP);
    }
    if (state.phase === 'fulltime') break;
  }
  // Preference order: keeper mid-dive (returned above), then a
  // banner-clear frame, then the first developed teal goal.
  const chosenGoal = bannerClearSnapshot || developedTealSnapshot;
  if (chosenGoal) {
    const goal = chosenGoal.lastGoal;
    stageReports.goal = {
      seed,
      scorer: goal ? goal.name : null,
      time: goal ? goal.time : null,
      keeperDiving: false,
      bannerClear: Boolean(bannerClearSnapshot),
    };
    return restore(chosenGoal);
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

// v4 scans seeds 1..12 for the full-time frame and prefers a
// Tidewater win by exactly one goal with at least four total
// goals — a close, high-scoring result reads as a real contest —
// and a clean freeze: no player within 3.5m of a corner, and
// the ball neither near a corner nor stranded on a pitch edge
// with its carrier, where a frozen body-plus-ball cluster reads
// as a glitch at contact size. Seed 3 (the 3-2) is the fallback
// and wins ties among equally clean frames. The search is
// deterministic, so any seed parameter returns the same chosen
// frame; shots.json names the winning seed.
function stageFullTime(seed) {
  const halfW = PITCH.width / 2;
  const halfH = PITCH.height / 2;
  const corners = [[-halfW, -halfH], [-halfW, halfH], [halfW, -halfH], [halfW, halfH]];
  const candidates = [];
  for (let searchSeed = 1; searchSeed <= 12; searchSeed += 1) {
    const state = createMatch(searchSeed);
    startMatch(state);
    for (let i = 0; i < MAX_STEPS && state.phase !== 'fulltime'; i += 1) {
      stepMatch(state, autopilotInput(state, STEP), STEP);
    }
    for (let i = 0; i < 30; i += 1) stepMatch(state, NEUTRAL_INPUT, STEP);
    const margin = state.score.teal - state.score.ember;
    const total = state.score.teal + state.score.ember;
    const playersClear = state.players.every((p) => corners.every(
      ([cx, cy]) => distance(p.x, p.y, cx, cy) >= 3.5,
    ));
    const ballClear = corners.every(
      ([cx, cy]) => distance(state.ball.x, state.ball.y, cx, cy) >= 7,
    ) && Math.abs(state.ball.x) <= halfW - 4 && Math.abs(state.ball.y) <= halfH - 4;
    const cornerClear = playersClear && ballClear;
    candidates.push({
      seed: searchSeed,
      state,
      margin,
      total,
      cornerClear,
      qualifies: margin === 1 && total >= 4 && cornerClear,
    });
  }
  const qualified = candidates.filter((c) => c.qualifies);
  let chosen;
  if (qualified.length > 0) {
    qualified.sort((a, b) => (b.total - a.total)
      || ((b.seed === 3) - (a.seed === 3))
      || (a.seed - b.seed));
    chosen = qualified[0];
  } else {
    chosen = candidates.find((c) => c.seed === 3) || candidates[0];
  }
  stageReports.fulltime = {
    seed: chosen.seed,
    score: `${chosen.state.score.teal}-${chosen.state.score.ember}`,
    cornerClear: chosen.cornerClear,
    qualifies: chosen.qualifies,
  };
  return chosen.state;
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
