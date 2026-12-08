// Match simulation: state, fixed-timestep stepping, ball physics,
// possession, goals, restarts, and the match clock. No DOM in here —
// the browser and the Node replay test drive the same code.

import { PITCH, MATCH, TEAMS, PHYSICS, SPEEDS, STAMINA, KICKS, AI_TUNING } from './config.js';
import { createRng } from './rng.js';
import { clamp, distance, computeAiIntents, choosePassTarget, shotAimPoint, attackGoalX } from './ai.js';

export function formatClock(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function createMatch(seed) {
  const players = [];
  for (const teamId of ['teal', 'ember']) {
    TEAMS[teamId].players.forEach((spec, index) => {
      players.push({
        id: `${teamId}-${index}`,
        team: teamId,
        role: spec.role,
        name: spec.name,
        homeX: spec.home[0],
        homeY: spec.home[1],
        x: spec.home[0],
        y: spec.home[1],
        vx: 0,
        vy: 0,
        facing: teamId === 'teal' ? 0 : Math.PI,
        speedNow: 0,
        decisionTimer: 0,
        stealCooldown: 0,
        pickupCooldown: 0,
        diveTimer: 0,
        diveDirY: 0,
      });
    });
  }
  const state = {
    seed,
    rng: createRng(seed),
    phase: 'title', // title | play | goal | restart | fulltime
    phaseTimer: 0,
    clock: 0,
    time: 0,
    score: { teal: 0, ember: 0 },
    stats: {
      shots: { teal: 0, ember: 0 },
      saves: { teal: 0, ember: 0 },
    },
    scorers: [],
    players,
    ball: {
      x: 0, y: 0, vx: 0, vy: 0,
      ownerId: null, lastTouchTeam: 'teal', lastKickerId: null, intendedReceiverId: null,
    },
    controlledId: 'teal-5',
    stamina: STAMINA.max,
    staminaIdle: 0,
    charge: { active: false, amount: 0 },
    message: { text: '', until: 0 },
    lastGoal: null,
    confetti: [],
    trail: [],
    shake: 0,
    events: [],
    switchTimer: 0,
    kickoffTeam: 'teal',
    _auto: null,
  };
  setKickoffFormation(state, 'teal');
  return state;
}

export function startMatch(state) {
  if (state.phase !== 'title') return;
  state.phase = 'play';
  state.events.push({ type: 'whistle', count: 1 });
  setMessage(state, `Kickoff — ${TEAMS[state.kickoffTeam].name} to play`);
}

export function restartMatch(state) {
  const fresh = createMatch(state.seed + state.scorers.length + Math.floor(state.time));
  Object.assign(state, fresh);
  startMatch(state);
}

function setMessage(state, text, seconds = 2.8) {
  state.message = { text, until: state.time + seconds };
}

function playerById(state, id) {
  return state.players.find((p) => p.id === id) || null;
}

function setKickoffFormation(state, kickoffTeam) {
  state.kickoffTeam = kickoffTeam;
  for (const player of state.players) {
    player.x = player.homeX;
    player.y = player.homeY;
    player.vx = 0;
    player.vy = 0;
    player.facing = player.team === 'teal' ? 0 : Math.PI;
    player.decisionTimer = 0;
  }
  const dir = kickoffTeam === 'teal' ? 1 : -1;
  const taker = state.players.find((p) => p.team === kickoffTeam && p.role === 'FW');
  const partner = state.players.filter((p) => p.team === kickoffTeam && p.role === 'FW')[1];
  taker.x = -dir * 1.2;
  taker.y = 0;
  partner.x = -dir * 3.2;
  partner.y = 5.5;
  state.ball.x = 0;
  state.ball.y = 0;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.ownerId = taker.id;
  state.ball.lastTouchTeam = kickoffTeam;
  state.ball.intendedReceiverId = null;
  state.trail = [];
  updateControlled(state, true);
}

function registerGoal(state, scoringTeam) {
  state.score[scoringTeam] += 1;
  const scorer = playerById(state, state.ball.lastKickerId);
  const scorerName = scorer ? scorer.name : 'Unknown';
  const ownGoal = scorer && scorer.team !== scoringTeam;
  const entry = {
    name: ownGoal ? `${scorerName} (OG)` : scorerName,
    team: scoringTeam,
    time: state.clock,
  };
  state.scorers.push(entry);
  state.lastGoal = { ...entry, score: { ...state.score } };
  state.phase = 'goal';
  state.phaseTimer = MATCH.goalPauseSeconds;
  state.shake = 0.45;
  state.events.push({ type: 'goal' }, { type: 'whistle', count: 1 });
  setMessage(state, `GOAL — ${entry.name} ${formatClock(state.clock)}`, MATCH.goalPauseSeconds);
  spawnConfetti(state, scoringTeam);
  state.ball.ownerId = null;
}

function spawnConfetti(state, team) {
  const goalX = attackGoalX(team);
  const colors = [TEAMS[team].kit, TEAMS[team].trim, '#ffd23e', '#ffffff'];
  for (let i = 0; i < 130; i += 1) {
    state.confetti.push({
      x: goalX,
      y: state.rng.range(-4, 4),
      vx: state.rng.range(-8, 8) - Math.sign(goalX) * 3,
      vy: state.rng.range(-10, 3),
      life: 0,
      maxLife: state.rng.range(1.2, 2.3),
      color: state.rng.pick(colors),
      size: state.rng.range(0.45, 0.95),
      rot: state.rng.range(0, Math.PI),
      vr: state.rng.range(-6, 6),
    });
  }
}

function updateConfetti(state, dt) {
  for (const piece of state.confetti) {
    piece.life += dt;
    piece.vy += 14 * dt;
    piece.vx *= Math.exp(-1.1 * dt);
    piece.x += piece.vx * dt;
    piece.y += piece.vy * dt;
    piece.rot += piece.vr * dt;
  }
  state.confetti = state.confetti.filter((piece) => piece.life < piece.maxLife);
}

function beginRestart(state, kind, team, ballX, ballY) {
  const taker = state.players
    .filter((p) => p.team === team && (kind === 'goalkick' ? p.role === 'GK' : p.role !== 'GK'))
    .sort((a, b) => distance(a.x, a.y, ballX, ballY) - distance(b.x, b.y, ballX, ballY))[0];
  taker.x = ballX;
  taker.y = ballY;
  taker.vx = 0;
  taker.vy = 0;
  state.ball.x = ballX + (team === 'teal' ? 0.8 : -0.8);
  state.ball.y = ballY;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.ownerId = taker.id;
  state.ball.lastTouchTeam = team;
  state.ball.intendedReceiverId = null;
  state.phase = 'restart';
  state.phaseTimer = MATCH.restartPauseSeconds;
  const label = kind === 'throwin' ? 'Throw-in' : kind === 'corner' ? 'Corner' : 'Goal kick';
  setMessage(state, `${label} to ${TEAMS[team].name}`);
  state.events.push({ type: 'whistle', count: 1 });
  updateControlled(state, true);
}

function executePass(state, passer, aimX, aimY, hasAim) {
  const target = choosePassTarget(state, passer, aimX, aimY, hasAim);
  if (!target) return;
  const lead = 0.32;
  const tx = target.x + target.vx * lead;
  const ty = target.y + target.vy * lead;
  const dx = tx - state.ball.x;
  const dy = ty - state.ball.y;
  const dist = Math.hypot(dx, dy) || 1;
  const speed = clamp(dist * KICKS.passSpeedPerUnit, KICKS.passMinSpeed, KICKS.passMaxSpeed);
  state.ball.vx = (dx / dist) * speed;
  state.ball.vy = (dy / dist) * speed;
  state.ball.ownerId = null;
  state.ball.intendedReceiverId = target.id;
  state.ball.lastTouchTeam = passer.team;
  state.ball.lastKickerId = passer.id;
  passer.facing = Math.atan2(dy, dx);
  state.events.push({ type: 'pass' });
}

function executeShot(state, shooter, aimX, aimY, charge) {
  const dx = aimX - state.ball.x;
  const dy = aimY - state.ball.y;
  const baseAngle = Math.atan2(dy, dx);
  const spread = state.rng.range(-KICKS.shotSpreadRadians, KICKS.shotSpreadRadians) * (0.5 + charge);
  const angle = baseAngle + spread;
  const speed = KICKS.shotBaseSpeed + charge * KICKS.shotChargeSpeed;
  state.ball.vx = Math.cos(angle) * speed;
  state.ball.vy = Math.sin(angle) * speed;
  state.ball.ownerId = null;
  state.ball.intendedReceiverId = null;
  state.ball.lastTouchTeam = shooter.team;
  state.ball.lastKickerId = shooter.id;
  state.stats.shots[shooter.team] += 1;
  shooter.facing = angle;
  state.events.push({ type: 'kick' });
}

function updateControlled(state, force = false) {
  const owner = playerById(state, state.ball.ownerId);
  if (owner && owner.team === 'teal') {
    state.controlledId = owner.id;
    return;
  }
  if (!force && state.switchTimer > 0) return;
  state.switchTimer = 0.12;
  let best = null;
  let bestDist = Infinity;
  for (const player of state.players) {
    if (player.team !== 'teal' || player.role === 'GK') continue;
    const d = distance(player.x, player.y, state.ball.x, state.ball.y);
    if (d < bestDist) {
      bestDist = d;
      best = player;
    }
  }
  if (best) state.controlledId = best.id;
}

function movePlayer(state, player, tx, ty, speed, dt) {
  const dx = tx - player.x;
  const dy = ty - player.y;
  const dist = Math.hypot(dx, dy);
  const arrive = clamp(dist / 1.6, 0, 1);
  const desiredVx = dist > 0.05 ? (dx / dist) * speed * arrive : 0;
  const desiredVy = dist > 0.05 ? (dy / dist) * speed * arrive : 0;
  const blend = 1 - Math.exp(-9 * dt);
  player.vx += (desiredVx - player.vx) * blend;
  player.vy += (desiredVy - player.vy) * blend;
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.x = clamp(player.x, -PITCH.width / 2 - 1.5, PITCH.width / 2 + 1.5);
  player.y = clamp(player.y, -PITCH.height / 2 - 1.5, PITCH.height / 2 + 1.5);
  player.speedNow = Math.hypot(player.vx, player.vy);
  if (player.speedNow > 1.2) player.facing = Math.atan2(player.vy, player.vx);
}

function separatePlayers(state) {
  for (let i = 0; i < state.players.length; i += 1) {
    for (let j = i + 1; j < state.players.length; j += 1) {
      const a = state.players[i];
      const b = state.players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = PHYSICS.playerRadius * 1.35;
      if (dist > 0.01 && dist < minDist) {
        const push = ((minDist - dist) / dist) * 0.5;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
      }
    }
  }
}

// Resolve every contact between the ball and a body: tackles on
// the carrier, keeper saves and pickups, receiver pickups, and
// fast balls deflecting off a body they strike.
function resolveBallContactsAndSaves(state, dt) {
  const ball = state.ball;
  const ballSpeed = Math.hypot(ball.vx, ball.vy);

  if (ball.ownerId) {
    const owner = playerById(state, ball.ownerId);
    if (!owner) {
      ball.ownerId = null;
      return;
    }
    // Tackles: a close opponent can poke the ball loose.
    for (const opponent of state.players) {
      if (opponent.team === owner.team || opponent.role === 'GK') continue;
      const d = distance(opponent.x, opponent.y, owner.x, owner.y);
      if (d < AI_TUNING.stealRadius && opponent.stealCooldown <= 0) {
        if (state.rng.perSecond(AI_TUNING.stealRatePerSecond, dt)) {
          opponent.stealCooldown = AI_TUNING.stealCooldownSeconds;
          owner.pickupCooldown = 0.4;
          const angle = Math.atan2(ball.y - owner.y, ball.x - owner.x) + state.rng.range(-0.7, 0.7);
          ball.vx = Math.cos(angle) * 7;
          ball.vy = Math.sin(angle) * 7;
          ball.ownerId = null;
          ball.intendedReceiverId = null;
          state.events.push({ type: 'tackle' });
          return;
        }
      }
    }
    return;
  }

  // Free ball: goalkeepers first — a save is a deflection, not a pickup.
  for (const player of state.players) {
    const d = distance(player.x, player.y, ball.x, ball.y);
    if (player.role === 'GK') {
      const towardGoal = player.team === 'teal' ? ball.vx < -4 : ball.vx > 4;
      if (towardGoal && d < AI_TUNING.keeperSaveRadius) {
        const saveChance = clamp(0.82 - Math.max(0, ballSpeed - 34) * 0.016 - d * 0.12, 0.12, 0.85);
        if (state.rng.chance(saveChance)) {
          player.diveTimer = 0.55;
          player.diveDirY = ball.y >= player.y ? 1 : -1;
          const awayX = player.team === 'teal' ? 1 : -1;
          ball.vx = awayX * state.rng.range(9, 15);
          ball.vy = player.diveDirY * state.rng.range(6, 13);
          ball.lastTouchTeam = player.team;
          ball.intendedReceiverId = null;
          state.stats.saves[player.team] += 1;
          state.events.push({ type: 'save' });
          setMessage(state, `Saved by ${player.name}!`, 1.8);
          return;
        }
      }
      if (d < PHYSICS.pickupRadius && ballSpeed < 12) {
        gainPossession(state, player);
        return;
      }
      continue;
    }
    if (d < PHYSICS.pickupRadius && player.pickupCooldown <= 0) {
      const isReceiver = ball.intendedReceiverId === player.id;
      const limit = isReceiver ? PHYSICS.receiverMaxBallSpeed : PHYSICS.pickupMaxBallSpeed;
      if (ballSpeed < limit) {
        gainPossession(state, player);
        return;
      }
    }
    // A fast ball striking a body deflects.
    if (d < PHYSICS.playerRadius * 0.72 + PHYSICS.ballRadius && ballSpeed >= PHYSICS.pickupMaxBallSpeed) {
      const nx = (ball.x - player.x) / (d || 1);
      const ny = (ball.y - player.y) / (d || 1);
      const dot = ball.vx * nx + ball.vy * ny;
      ball.vx = (ball.vx - 2 * dot * nx) * 0.42;
      ball.vy = (ball.vy - 2 * dot * ny) * 0.42;
      ball.lastTouchTeam = player.team;
      ball.intendedReceiverId = null;
      return;
    }
  }
}

function gainPossession(state, player) {
  state.ball.ownerId = player.id;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.lastTouchTeam = player.team;
  state.ball.intendedReceiverId = null;
  if (player.team === 'teal') state.controlledId = player.id;
  state.events.push({ type: 'touch' });
}

function handleBoundsAndGoals(state) {
  const ball = state.ball;
  const halfW = PITCH.width / 2;
  const halfH = PITCH.height / 2;

  // Post bounces.
  for (const postX of [-halfW, halfW]) {
    for (const postY of [-PITCH.goalHalfWidth, PITCH.goalHalfWidth]) {
      const d = distance(ball.x, ball.y, postX, postY);
      if (d < PHYSICS.postRadius + PHYSICS.ballRadius && Math.abs(ball.vx) > 2) {
        ball.vx = -ball.vx * 0.55;
        ball.vy += (ball.y >= postY ? 1 : -1) * 3;
        ball.x += Math.sign(ball.vx) * 0.3;
        state.events.push({ type: 'post' });
        setMessage(state, 'Off the post!', 1.6);
        return;
      }
    }
  }

  if (Math.abs(ball.x) >= halfW) {
    if (Math.abs(ball.y) < PITCH.goalHalfWidth - 0.15) {
      registerGoal(state, ball.x > 0 ? 'teal' : 'ember');
      return;
    }
    if (Math.abs(ball.x) > halfW + 0.8) {
      const attackingTeam = ball.x > 0 ? 'teal' : 'ember';
      const defendingTeam = attackingTeam === 'teal' ? 'ember' : 'teal';
      if (ball.lastTouchTeam === defendingTeam) {
        const cornerY = ball.y >= 0 ? halfH - 1.2 : -halfH + 1.2;
        beginRestart(state, 'corner', attackingTeam, Math.sign(ball.x) * (halfW - 1.2), cornerY);
      } else {
        beginRestart(state, 'goalkick', defendingTeam, Math.sign(ball.x) * (halfW - 5.5), 0);
      }
      return;
    }
  }

  if (Math.abs(ball.y) > halfH + 0.4) {
    const team = ball.lastTouchTeam === 'teal' ? 'ember' : 'teal';
    beginRestart(state, 'throwin', team, clamp(ball.x, -halfW + 3, halfW - 3), Math.sign(ball.y) * (halfH - 1.4));
  }
}

function stepPlay(state, input, dt) {
  state.clock += dt;
  if (state.clock >= MATCH.durationSeconds) {
    state.clock = MATCH.durationSeconds;
    state.phase = 'fulltime';
    state.events.push({ type: 'whistle', count: 3 });
    return;
  }

  state.switchTimer -= dt;
  updateControlled(state);
  const controlled = playerById(state, state.controlledId);
  const owner = playerById(state, state.ball.ownerId);

  // Charge state mirrors the input so the HUD can draw the bar.
  state.charge.active = Boolean(input.charging && owner && owner.id === controlled.id);
  state.charge.amount = state.charge.active ? clamp(input.chargeAmount || 0, 0, 1) : 0;

  // Controlled player's actions.
  if (owner && controlled && owner.id === controlled.id) {
    if (input.passPressed) {
      executePass(state, controlled, input.aimX, input.aimY, input.hasAim);
    } else if (input.shootReleased) {
      const aim = input.hasAim
        ? { x: input.aimX, y: input.aimY }
        : shotAimPoint(state, controlled);
      executeShot(state, controlled, aim.x, aim.y, clamp(input.chargeAmount || 0.5, 0.08, 1));
    }
  }

  // AI intents and actions.
  const intents = computeAiIntents(state, dt);
  const freshOwner = playerById(state, state.ball.ownerId);
  if (freshOwner && freshOwner.id !== state.controlledId) {
    const intent = intents[freshOwner.id];
    if (intent && intent.action === 'pass') {
      executePass(state, freshOwner, 0, 0, false);
    } else if (intent && intent.action === 'shoot') {
      executeShot(state, freshOwner, intent.aimX, intent.aimY, intent.charge || 0.6);
    }
  }

  // Movement: controlled player first.
  if (controlled) {
    const moving = Math.hypot(input.moveX, input.moveY) > 0.05;
    const wantSprint = input.sprint && moving && state.stamina > 1;
    if (wantSprint) {
      state.stamina = Math.max(0, state.stamina - STAMINA.drainPerSecond * dt);
      state.staminaIdle = 0;
    } else {
      state.staminaIdle += dt;
      if (state.staminaIdle > STAMINA.refillDelaySeconds) {
        state.stamina = Math.min(STAMINA.max, state.stamina + STAMINA.refillPerSecond * dt);
      }
    }
    const hasBall = owner && owner.id === controlled.id;
    let speed = wantSprint ? SPEEDS.playerSprint : SPEEDS.playerBase;
    if (hasBall && !wantSprint) speed = SPEEDS.carrier + 1.2;
    if (state.charge.active) speed *= 0.45;
    const tx = controlled.x + input.moveX * 4;
    const ty = controlled.y + input.moveY * 4;
    movePlayer(state, controlled, tx, ty, moving ? speed : 0, dt);
    if (state.charge.active) {
      const aim = input.hasAim ? { x: input.aimX, y: input.aimY } : shotAimPoint(state, controlled);
      controlled.facing = Math.atan2(aim.y - controlled.y, aim.x - controlled.x);
    }
  }
  for (const player of state.players) {
    if (player.id === state.controlledId) continue;
    const intent = intents[player.id];
    if (intent) movePlayer(state, player, intent.tx, intent.ty, intent.speed, dt);
    if (player.diveTimer > 0) player.diveTimer -= dt;
  }
  separatePlayers(state);

  // Ball movement.
  const currentOwner = playerById(state, state.ball.ownerId);
  if (currentOwner) {
    const dribbleX = currentOwner.x + Math.cos(currentOwner.facing) * PHYSICS.dribbleOffset;
    const dribbleY = currentOwner.y + Math.sin(currentOwner.facing) * PHYSICS.dribbleOffset;
    state.ball.x += (dribbleX - state.ball.x) * Math.min(1, 18 * dt);
    state.ball.y += (dribbleY - state.ball.y) * Math.min(1, 18 * dt);
    state.ball.vx = currentOwner.vx;
    state.ball.vy = currentOwner.vy;
  } else {
    state.ball.x += state.ball.vx * dt;
    state.ball.y += state.ball.vy * dt;
    const decay = Math.exp(-PHYSICS.ballFrictionPerSecond * dt);
    state.ball.vx *= decay;
    state.ball.vy *= decay;
    if (Math.hypot(state.ball.vx, state.ball.vy) < 0.4) {
      state.ball.vx = 0;
      state.ball.vy = 0;
    }
  }

  resolveBallContactsAndSaves(state, dt);
  if (state.phase === 'play') handleBoundsAndGoals(state);

  // Trail for the renderer.
  const ballSpeed = Math.hypot(state.ball.vx, state.ball.vy);
  if (ballSpeed > 5) {
    state.trail.push({ x: state.ball.x, y: state.ball.y, t: state.time });
    if (state.trail.length > 30) state.trail.shift();
  } else if (state.trail.length > 0) {
    state.trail.shift();
  }
}

function stepGoalPause(state, dt) {
  state.phaseTimer -= dt;
  // Ball settles into the net.
  state.ball.x += state.ball.vx * dt;
  state.ball.y += state.ball.vy * dt;
  const decay = Math.exp(-3.2 * dt);
  state.ball.vx *= decay;
  state.ball.vy *= decay;
  state.ball.x = clamp(state.ball.x, -PITCH.width / 2 - 2.6, PITCH.width / 2 + 2.6);
  state.ball.y = clamp(state.ball.y, -PITCH.goalHalfWidth, PITCH.goalHalfWidth);
  if (state.phaseTimer <= 0) {
    const conceding = state.lastGoal && state.lastGoal.team === 'teal' ? 'ember' : 'teal';
    setKickoffFormation(state, conceding);
    state.phase = 'play';
    state.events.push({ type: 'whistle', count: 1 });
    setMessage(state, `Kickoff — ${TEAMS[conceding].name} to play`);
  }
}

function stepRestart(state, dt) {
  state.phaseTimer -= dt;
  const intents = computeAiIntents(state, dt);
  for (const player of state.players) {
    const intent = intents[player.id];
    if (intent && player.id !== state.ball.ownerId) {
      movePlayer(state, player, intent.tx, intent.ty, intent.speed * 0.8, dt);
    }
  }
  const owner = playerById(state, state.ball.ownerId);
  if (owner) {
    state.ball.x = owner.x + Math.cos(owner.facing) * PHYSICS.dribbleOffset;
    state.ball.y = owner.y + Math.sin(owner.facing) * PHYSICS.dribbleOffset;
  }
  if (state.phaseTimer <= 0) state.phase = 'play';
}

export function stepMatch(state, input, dt) {
  state.events = [];
  state.time += dt;
  state.shake = Math.max(0, state.shake - dt * 1.4);
  updateConfetti(state, dt);
  if (state.phase === 'play') stepPlay(state, input, dt);
  else if (state.phase === 'goal') stepGoalPause(state, dt);
  else if (state.phase === 'restart') stepRestart(state, dt);
  return state;
}

export const NEUTRAL_INPUT = {
  moveX: 0, moveY: 0, sprint: false,
  passPressed: false, charging: false, chargeAmount: 0,
  shootReleased: false, aimX: 0, aimY: 0, hasAim: false,
};
