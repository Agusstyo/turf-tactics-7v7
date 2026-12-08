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
const stageReports = { cover: null, goal: null, tactical: null, fulltime: null };

export function getStageReports() {
  return stageReports;
}

// Whether a shot frame meets the v5 cover target class, clean
// enough for the search early-exit: a late clock (>=100s), the
// ball deep (x 30..42) and at least 4m from every outfield body
// and from its own shooter, the shooter at least 3.8m from his
// nearest marker, the keeper in the drama band (6..16m out or
// already diving), stamina healthy and a developed trail. A
// high score with the ball glued to a body is not a
// near-perfect frame, however deep it is.
function shotClusterClean(state) {
  if (state.clock < 100) return false;
  if (state.ball.x < 30 || state.ball.x > 42) return false;
  if (state.stamina < 40 || state.trail.length < 20) return false;
  let nearest = Infinity;
  for (const p of state.players) {
    if (p.role === 'GK' || p.id === state.ball.lastKickerId) continue;
    nearest = Math.min(nearest, distance(p.x, p.y, state.ball.x, state.ball.y));
  }
  if (nearest < 4) return false;
  const keeper = state.players.find((p) => p.team === 'ember' && p.role === 'GK');
  if (keeper && keeper.diveTimer <= 0) {
    const keeperDist = distance(keeper.x, keeper.y, state.ball.x, state.ball.y);
    if (keeperDist < 6 || keeperDist > 16) return false;
  }
  const shooter = state.players.find((p) => p.id === state.ball.lastKickerId);
  if (!shooter) return false;
  if (distance(shooter.x, shooter.y, state.ball.x, state.ball.y) < 4) return false;
  let shooterOpp = Infinity;
  for (const p of state.players) {
    if (p.team !== 'ember' || p.role === 'GK') continue;
    shooterOpp = Math.min(shooterOpp, distance(p.x, p.y, shooter.x, shooter.y));
  }
  return shooterOpp >= 3.8;
}

// v6 cover class for the search early-exit: the ball at
// least 4.5m from every sprite (no drawn overlap), inside
// the central 70% of the pitch width, late clock, Tidewater
// not losing. Only a frame in this class may end the search
// early; anything else keeps scanning.
function v6CoverClean(state) {
  if (!state || state.clock < 100) return false;
  if (Math.abs(state.ball.x) > 36.75) return false;
  if (state.score.teal < state.score.ember) return false;
  for (const p of state.players) {
    if (distance(p.x, p.y, state.ball.x, state.ball.y) < 4.5) return false;
  }
  return true;
}

// The cover frame's headline metrics, recorded in the stage
// report so the build report can name exactly what won.
function coverMetrics(state) {
  const keeper = state.players.find((p) => p.team === 'ember' && p.role === 'GK');
  const shooter = state.players.find((p) => p.id === state.ball.lastKickerId);
  let ballSep = Infinity;
  for (const p of state.players) {
    if (p.role === 'GK' || p.id === state.ball.lastKickerId) continue;
    ballSep = Math.min(ballSep, distance(p.x, p.y, state.ball.x, state.ball.y));
  }
  let shooterOpp = Infinity;
  if (shooter) {
    for (const p of state.players) {
      if (p.team !== 'ember' || p.role === 'GK') continue;
      shooterOpp = Math.min(shooterOpp, distance(p.x, p.y, shooter.x, shooter.y));
    }
  }
  let sepAll = Infinity;
  for (const p of state.players) {
    sepAll = Math.min(sepAll, distance(p.x, p.y, state.ball.x, state.ball.y));
  }
  const round1 = (value) => Math.round(value * 10) / 10;
  return {
    clock: round1(state.clock),
    scoreline: `${state.score.teal}-${state.score.ember}`,
    ball: [round1(state.ball.x), round1(state.ball.y)],
    ballSpeed: round1(Math.hypot(state.ball.vx, state.ball.vy)),
    trail: state.trail.length,
    keeperDist: keeper ? round1(distance(keeper.x, keeper.y, state.ball.x, state.ball.y)) : null,
    keeperDiving: Boolean(keeper && keeper.diveTimer > 0),
    ballSep: round1(ballSep),
    sepAll: round1(sepAll),
    shooter: shooter ? shooter.name : null,
    shooterDist: shooter ? round1(distance(shooter.x, shooter.y, state.ball.x, state.ball.y)) : null,
    shooterOpp: round1(shooterOpp),
    stamina: Math.round(state.stamina),
  };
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

// Score a frame as cover material. v5 keeps a shot in flight at
// the top and rewards the late, clean strike inside it: a
// struck ball streaking toward the Emberfield goal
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
      // v5 rejects a ball glued to its shooter: under 4m the
      // strike has not separated from the boot and the two read
      // as one shape, however fast the ball is travelling.
      const shooterDist = shooter
        ? distance(shooter.x, shooter.y, state.ball.x, state.ball.y) : Infinity;
      if (shooterDist < 3) separationPenalty += 50;
      else if (shooterDist < 4) separationPenalty += 35;
      // The keeper is exempt from the outfield separation rule,
      // but a ball already on top of him merges ball and keeper
      // into one blob at contact size. A strike still a few
      // metres out — ball distinct, keeper set, trail between —
      // reads cleanest, so very close arrivals are penalised.
      const keeperDist = keeper
        ? distance(keeper.x, keeper.y, state.ball.x, state.ball.y) : Infinity;
      if (keeper && !keeperDiving) {
        if (keeperDist < 4.5) separationPenalty += 16;
        else if (keeperDist < 6) separationPenalty += 7;
      }
      // The shooter himself must be a separate shape: a defender
      // glued to him merges shooter, marker, name pill and ball
      // into one blob at contact size, however clear the ball is.
      let shooterOpp = Infinity;
      if (shooter) {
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
      // v5 bonuses apply after the cap, like the separation
      // penalties: the cap has headroom to absorb them otherwise,
      // and a late, clean strike must actually beat an early
      // capped one. The target frame is a late-match strike
      // (>=100s) in a live scoreline Tidewater is not losing
      // heavily, ball deep (x 30..42) and cleanly separated from
      // shooter, bodies and marker, keeper in the drama band
      // (6..16m out, or already diving), stamina healthy and a
      // developed trail behind the ball.
      let v5Bonus = 0;
      if (state.clock >= 100) v5Bonus += 35;
      if (state.clock >= 140) v5Bonus += 10;
      if (state.clock < 60) v5Bonus -= 15;
      const totalGoals = state.score.teal + state.score.ember;
      if (totalGoals > 0 && state.score.teal >= state.score.ember - 1) v5Bonus += 15;
      if (state.score.ember - state.score.teal >= 2) v5Bonus -= 25;
      if (state.ball.x >= 30 && state.ball.x <= 42) v5Bonus += 20;
      else if (state.ball.x >= 24 && state.ball.x < 30) v5Bonus += 8;
      if (shooterDist >= 4) v5Bonus += 15;
      if (shooterDist >= 7) v5Bonus += 5;
      if (nearestBody >= 4) v5Bonus += 10;
      if (nearestBody >= 6) v5Bonus += 5;
      if (shooterOpp >= 3.8) v5Bonus += 12;
      if (shooterOpp >= 5) v5Bonus += 5;
      if (keeperDiving || (keeperDist >= 6 && keeperDist <= 16)) v5Bonus += 15;
      if (state.stamina >= 40) v5Bonus += 10;
      else v5Bonus -= 20;
      if (state.trail.length >= 20) v5Bonus += 12;
      if (state.trail.length >= 28) v5Bonus += 5;
      // A "Saved by" message over a ball still overlapping its
      // shooter tells the wrong story twice: the rebound reads
      // as the shot itself, glued to the boot.
      if (messageActive && state.message.text.startsWith('Saved by') && shooterDist < 5) {
        v5Bonus -= 40;
      }
      // v6 audit terms: the v5 cover's ball still read as
      // touching a defender at the box edge with the action
      // pinned to the right edge. Measure separation against
      // EVERY sprite (keeper and shooter included — the drawn
      // ball plus a drawn body span ~4.2m, so under that they
      // visually merge), reward a ball inside the central 70%
      // of the pitch width, and reward a keeper beaten out of
      // position (ball well off his line) when he is not
      // already diving.
      let sepAll = Infinity;
      for (const p of state.players) {
        sepAll = Math.min(sepAll, distance(p.x, p.y, state.ball.x, state.ball.y));
      }
      let v6Bonus = 0;
      if (sepAll >= 4.5) v6Bonus += 30;
      else if (sepAll >= 3.5) v6Bonus += 14;
      else if (sepAll < 3) v6Bonus -= 50;
      if (Math.abs(state.ball.x) <= 36.75) v6Bonus += 42;
      else v6Bonus -= (Math.abs(state.ball.x) - 36.75) * 3.5;
      if (!keeperDiving && keeper && Math.abs(state.ball.y - keeper.y) > 6 && keeperDist >= 8) v6Bonus += 12;
      if (sepAll >= 7) v6Bonus += 18;
      if (state.score.teal < state.score.ember) v6Bonus -= 14;
      return Math.min(score, 380) - separationPenalty + tieBreak + v5Bonus + v6Bonus;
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

// v5 searches seeds 1..40 for the cover and keeps the global
// best frame: the late, clean strike the v5 scoring rewards is
// rare in any single seed, while another seed produces exactly
// the shot in flight that reads best at contact size. The
// winning seed and its metrics are recorded in the stage
// report (shots.json names the seed), and the search itself is
// deterministic, so any seed parameter returns the same
// winning frame. The only early exit is a shot-tier frame that
// meets the whole v5 target class and scores above 550 — near
// the tier's ceiling — where scanning further seeds cannot
// meaningfully improve the still.
function stageCover(seed) {
  let bestScore = -Infinity;
  let bestSnapshot = null;
  let bestSeed = seed;
  let bestType = null;
  // v6 widens the search to seeds 1..120: the audit-clean
  // strike (ball separated from every sprite, action inside
  // the central 70%, keeper beaten) is rarer than the v5
  // class, and the deep scan found it beyond seed 40.
  for (let searchSeed = 1; searchSeed <= 120; searchSeed += 1) {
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
      if (bestType === 'shot' && bestScore > 580 && shotClusterClean(bestSnapshot) && v6CoverClean(bestSnapshot)) break;
      if (state.phase === 'fulltime') break;
    }
    if (bestType === 'shot' && bestScore > 580 && shotClusterClean(bestSnapshot) && v6CoverClean(bestSnapshot)) break;
  }
  stageReports.cover = {
    seed: bestSeed,
    score: Math.round(bestScore * 10) / 10,
    type: bestType,
    ...(bestSnapshot ? coverMetrics(bestSnapshot) : {}),
  };
  if (bestSnapshot) return restore(bestSnapshot);
  const fallback = createMatch(seed);
  startMatch(fallback);
  return fallback;
}

// v5 searches seeds 1..48 for the goal frame: a Tidewater goal
// frozen 0.35s after it crosses the line with the Emberfield
// keeper still mid-dive (diveTimer running) — a beaten keeper
// stretched across the goalmouth under the banner is the drama
// the banner alone cannot show, and no single seed reliably
// produces one. Among dive frames, a late goal in a
// high-scoring match wins (a 5-2 at 2:47 beats a 2-0 at 0:34):
// the scoreline itself proves a real contest. If no seed
// produces a dive frame, the v4 preference order is the
// fallback: a banner-clear developed Tidewater goal, then the
// first developed one, then an early Tidewater goal, then the
// first goal of any kind.
function stageGoal(seed) {
  // The GOAL banner occupies roughly x -29..29, y -26..-8 in
  // world units (560x168px centred at 640,268); a frame with no
  // player centre under it (expanded by a body radius) keeps
  // the banner's edges clean.
  // v6 banner is 440x134px centred at (640,238): roughly
  // x -23..23, y -27..-13 in world units.
  const bannerClear = (s) => s.players.every(
    (p) => p.x < -25.5 || p.x > 25.5 || p.y < -29.5 || p.y > -11,
  );
  const diveCandidates = [];
  let firstGoal = null;
  let earlyTeal = null;
  let developedTeal = null;
  let bannerClearGoal = null;
  // v6 widens the search to seeds 1..220 and ranks dive
  // frames by how far inside the pitch edge the scorer and
  // keeper sit: the v5 goal squeezed its action against the
  // ad boards, so the cluster furthest from the line wins.
  for (let searchSeed = 1; searchSeed <= 220; searchSeed += 1) {
    const state = createMatch(searchSeed);
    startMatch(state);
    for (let i = 0; i < MAX_STEPS; i += 1) {
      stepMatch(state, autopilotInput(state, STEP), STEP);
      if (state.phase === 'goal') {
        // Let the confetti burst and the banner settle, then freeze.
        runSteps(state, Math.round(0.35 / STEP));
        const goal = state.lastGoal;
        const keeper = state.players.find((p) => p.team === 'ember' && p.role === 'GK');
        const keeperDiving = Boolean(keeper && keeper.diveTimer > 0);
        const scorerPlayer = goal
          ? state.players.find((p) => p.name === goal.name.replace(' (OG)', '')) : null;
        const entry = {
          seed: searchSeed,
          snap: snapshot(state),
          scorer: goal ? goal.name : null,
          time: goal ? goal.time : 0,
          team: goal ? goal.team : null,
          total: state.score.teal + state.score.ember,
          score: `${state.score.teal}-${state.score.ember}`,
          keeperDiving,
          diveTimer: keeper ? Math.round(keeper.diveTimer * 1000) / 1000 : 0,
          bannerClear: bannerClear(state),
          keeperFromLine: keeper ? Math.round((52.5 - keeper.x) * 10) / 10 : 0,
          scorerFromLine: scorerPlayer ? Math.round((52.5 - scorerPlayer.x) * 10) / 10 : 0,
        };
        if (entry.team === 'teal' && keeperDiving) diveCandidates.push(entry);
        if (entry.team === 'teal' && entry.time >= 25) {
          if (!developedTeal) developedTeal = entry;
          if (!bannerClearGoal && entry.bannerClear) bannerClearGoal = entry;
        }
        if (entry.team === 'teal' && !earlyTeal) earlyTeal = entry;
        if (!firstGoal) firstGoal = entry;
        // Keep hunting: a later goal in this match may dive.
        while (state.phase === 'goal') stepMatch(state, autopilotInput(state, STEP), STEP);
      }
      if (state.phase === 'fulltime') break;
    }
  }
  let chosen = null;
  if (diveCandidates.length > 0) {
    // v6 ranking: the scorer/keeper cluster furthest inside
    // the pitch edge leads (the v5 action hid behind the ad
    // boards), then a developed dive, a high-scoring match
    // and a late clock; banner-clear breaks near-ties.
    const rank = (e) => e.scorerFromLine + e.keeperFromLine
      + e.diveTimer * 8 + e.total * 1.5 + e.time * 0.04 + (e.bannerClear ? 2 : 0);
    diveCandidates.sort((a, b) => (rank(b) - rank(a)) || (a.seed - b.seed));
    chosen = diveCandidates[0];
  } else {
    chosen = bannerClearGoal || developedTeal || earlyTeal || firstGoal;
  }
  if (chosen) {
    stageReports.goal = {
      seed: chosen.seed,
      scorer: chosen.scorer,
      time: Math.round(chosen.time * 10) / 10,
      score: chosen.score,
      keeperDiving: chosen.keeperDiving,
      diveTimer: chosen.diveTimer,
      bannerClear: chosen.bannerClear,
      keeperFromLine: chosen.keeperFromLine,
      scorerFromLine: chosen.scorerFromLine,
      diveCandidates: diveCandidates.length,
    };
    return restore(chosen.snap);
  }
  const fallback = createMatch(seed);
  startMatch(fallback);
  return fallback;
}

// Score a frame as tactical material: a midfield switch of
// play — a Tidewater pass in flight across the middle third,
// ball already separated from its passer, the receiver ringed
// in space with opponents converging on him. This still carries
// the evidence the cover cannot: the pass lane, the receiver
// ring and the press chevrons all read at once, showing a move
// being shaped rather than chased. Gates keep the frame clean:
// lane 8..30m, ball-passer separation at least 5m, receiver
// 4..16m from his nearest opponent, at least three opponents
// within 24m of the ball, healthy stamina, a developed clock.
function tacticalScore(state) {
  if (state.phase !== 'play') return -Infinity;
  if (state.clock < 60) return -Infinity;
  if (state.ball.ownerId || !state.ball.intendedReceiverId) return -Infinity;
  if (!state.ball.intendedReceiverId.startsWith('teal')) return -Infinity;
  if (state.ball.x < -12 || state.ball.x > 30) return -Infinity;
  if (state.stamina < 40) return -Infinity;
  const receiver = state.players.find((p) => p.id === state.ball.intendedReceiverId);
  const passer = state.players.find((p) => p.id === state.ball.lastKickerId);
  if (!receiver || !passer) return -Infinity;
  const lane = distance(state.ball.x, state.ball.y, receiver.x, receiver.y);
  // v6 gates: the v5 lane (13.7m) read as a short pass, its
  // ball overlapped a tackler, and only one press chevron
  // showed. Require a true switch lane (>=19m), an open
  // receiver (>=8m from his nearest opponent), the ball
  // clear of every sprite, and both press convergers close
  // enough that their chevrons read as pressure.
  if (lane < 19 || lane > 38) return -Infinity;
  const passerSep = distance(passer.x, passer.y, state.ball.x, state.ball.y);
  if (passerSep < 5) return -Infinity;
  let receiverOpp = Infinity;
  let oppNearBall = 0;
  let ballSepAll = Infinity;
  const oppDists = [];
  for (const p of state.players) {
    ballSepAll = Math.min(ballSepAll, distance(p.x, p.y, state.ball.x, state.ball.y));
    if (p.team !== 'ember') continue;
    const d = distance(p.x, p.y, receiver.x, receiver.y);
    receiverOpp = Math.min(receiverOpp, d);
    if (p.role !== 'GK') oppDists.push(d);
    if (distance(p.x, p.y, state.ball.x, state.ball.y) <= 24) oppNearBall += 1;
  }
  oppDists.sort((a, b) => a - b);
  if (receiverOpp < 8 || receiverOpp > 20) return -Infinity;
  if (ballSepAll < 4) return -Infinity;
  if (oppDists.length < 2 || oppDists[1] > 30) return -Infinity;
  if (oppNearBall < 2) return -Infinity;
  const ballSpeed = Math.hypot(state.ball.vx, state.ball.vy);
  if (ballSpeed < 12) return -Infinity;
  // Shaping: a switch of play crosses the pitch laterally, so a
  // big sideways component (best across the centre line) and
  // forward progress outrank a straight ball to feet.
  const lateral = Math.abs(receiver.y - state.ball.y);
  const switchesSide = Math.sign(receiver.y) !== Math.sign(state.ball.y) && lateral >= 5;
  let score = 100
    + Math.min(lateral, 25) * 2.2
    + (switchesSide ? 26 : 0)
    + Math.max(0, receiver.x - state.ball.x) * 1.1
    + Math.min(lane, 30) * 1.6
    + Math.min(receiverOpp, 16) * 1.4
    + (30 - oppDists[1]) * 0.9
    + ballSepAll * 1.6
    + oppNearBall * 4
    + Math.min(passerSep, 14) * 1.2
    + ballSpeed * 0.7
    + Math.min(state.trail.length, 24) * 0.7
    + (state.clock >= 100 ? 14 : 0)
    + (state.score.teal + state.score.ember > 0 ? 10 : 0);
  // The still should show a contest, not a rout: a live
  // scoreline Tidewater is not losing heavily outranks the
  // same pass at 0-3, where the scoreboard undercuts the move.
  if (state.score.teal + state.score.ember > 0 && state.score.teal >= state.score.ember - 1) score += 12;
  if (state.score.ember - state.score.teal >= 2) score -= 28;
  // The lane and ring only read if the ball is its own shape:
  // penalise a body glued to the ball (passer and receiver
  // exempt — the lane links them by design).
  let ballSep = Infinity;
  for (const p of state.players) {
    if (p.id === passer.id || p.id === receiver.id || p.role === 'GK') continue;
    ballSep = Math.min(ballSep, distance(p.x, p.y, state.ball.x, state.ball.y));
  }
  if (ballSep < 3) score -= 35;
  else if (ballSep < 4.2) score -= 16;
  else if (ballSep >= 5.5) score += 8;
  // The passer's name pill floats above him on screen, so a
  // ball travelling up-screen within a few metres of the passer
  // crosses the pill and the two merge. Prefer the ball clear
  // of that zone: further from the boot, or travelling across
  // or down-screen where no pill sits.
  if (passerSep >= 7) score += 10;
  const upScreenGap = passer.y - state.ball.y;
  if (upScreenGap > 2 && upScreenGap < 9 && Math.abs(state.ball.x - passer.x) < 6.5) score -= 30;
  return score;
}

function tacticalMetrics(state) {
  const receiver = state.players.find((p) => p.id === state.ball.intendedReceiverId);
  const passer = state.players.find((p) => p.id === state.ball.lastKickerId);
  let receiverOpp = Infinity;
  let oppNearBall = 0;
  for (const p of state.players) {
    if (p.team !== 'ember') continue;
    if (receiver) receiverOpp = Math.min(receiverOpp, distance(p.x, p.y, receiver.x, receiver.y));
    if (distance(p.x, p.y, state.ball.x, state.ball.y) <= 24) oppNearBall += 1;
  }
  const round1 = (value) => Math.round(value * 10) / 10;
  return {
    clock: round1(state.clock),
    scoreline: `${state.score.teal}-${state.score.ember}`,
    passer: passer ? passer.name : null,
    receiver: receiver ? receiver.name : null,
    ball: [round1(state.ball.x), round1(state.ball.y)],
    lane: receiver ? round1(distance(state.ball.x, state.ball.y, receiver.x, receiver.y)) : null,
    passerSep: passer ? round1(distance(passer.x, passer.y, state.ball.x, state.ball.y)) : null,
    receiverOpp: round1(receiverOpp),
    oppNearBall,
    stamina: Math.round(state.stamina),
  };
}

// v5 searches seeds 1..40 for the tactical frame and keeps the
// global best switch of play. Deterministic, so any seed
// parameter returns the same frame; shots.json names the
// winning seed.
function stageTactical(seed) {
  let bestScore = -Infinity;
  let bestSnapshot = null;
  let bestSeed = seed;
  // v6 widens the search to seeds 1..220: a >=19m switch
  // lane with an open receiver and two close convergers is
  // rare, and the deep scan found it beyond seed 40.
  for (let searchSeed = 1; searchSeed <= 220; searchSeed += 1) {
    const state = createMatch(searchSeed);
    startMatch(state);
    for (let i = 0; i < MAX_STEPS; i += 1) {
      stepMatch(state, autopilotInput(state, STEP), STEP);
      const score = tacticalScore(state);
      if (score > bestScore) {
        bestScore = score;
        bestSnapshot = snapshot(state);
        bestSeed = searchSeed;
      }
      if (state.phase === 'fulltime') break;
    }
  }
  stageReports.tactical = {
    seed: bestSeed,
    score: Math.round(bestScore * 10) / 10,
    ...(bestSnapshot ? tacticalMetrics(bestSnapshot) : {}),
  };
  if (bestSnapshot) return restore(bestSnapshot);
  return stageKickoff(seed);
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
  // v6 widens the search to seeds 1..300 and ranks qualified
  // frames by the winner's clock: a last-second winner with
  // a clean freeze outranks the same 3-2 settled earlier.
  for (let searchSeed = 1; searchSeed <= 300; searchSeed += 1) {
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
    const tideScorers = state.scorers.filter((s) => s.team === 'teal');
    const heroTime = tideScorers.length > 0 ? tideScorers[tideScorers.length - 1].time : 0;
    let minCorner = Infinity;
    for (const p of state.players) {
      for (const [cx, cy] of corners) minCorner = Math.min(minCorner, distance(p.x, p.y, cx, cy));
    }
    candidates.push({
      seed: searchSeed,
      state,
      margin,
      total,
      cornerClear,
      heroTime,
      minCorner,
      qualifies: margin === 1 && total >= 5 && cornerClear,
    });
  }
  const qualified = candidates.filter((c) => c.qualifies);
  let chosen;
  if (qualified.length > 0) {
    qualified.sort((a, b) => (b.heroTime - a.heroTime)
      || (b.total - a.total)
      || (b.minCorner - a.minCorner)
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
    case 'tactical': return stageTactical(seed);
    case 'kickoff': return stageKickoff(seed);
    case 'fulltime': return stageFullTime(seed);
    default: return stageKickoff(seed);
  }
}
