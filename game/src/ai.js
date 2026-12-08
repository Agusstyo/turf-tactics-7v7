// Teammate and opponent behaviour: where every AI player runs, when a
// carrier passes or shoots, and the autopilot that drives the human's
// team in screenshot staging and in the seeded-replay test.

import { PITCH, SPEEDS, AI_TUNING } from './config.js';

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function distance(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

export function attackGoalX(team) {
  return team === 'teal' ? PITCH.width / 2 : -PITCH.width / 2;
}

export function defendGoalX(team) {
  return team === 'teal' ? -PITCH.width / 2 : PITCH.width / 2;
}

function nearestOpponentDistance(state, player) {
  let best = Infinity;
  for (const other of state.players) {
    if (other.team === player.team) continue;
    best = Math.min(best, distance(player.x, player.y, other.x, other.y));
  }
  return best;
}

// The best-placed teammate for a pass: forward, open, and not too far.
// When the player clicked a point, teammates near that line score higher.
export function choosePassTarget(state, passer, aimX, aimY, hasAim) {
  const dir = passer.team === 'teal' ? 1 : -1;
  let best = null;
  let bestScore = -Infinity;
  for (const mate of state.players) {
    if (mate.team !== passer.team || mate.id === passer.id || mate.role === 'GK') continue;
    const dist = distance(passer.x, passer.y, mate.x, mate.y);
    const forward = (mate.x - passer.x) * dir;
    const openness = nearestOpponentDistance(state, mate);
    let score = forward * 1.6 + openness * 2.2 - dist * 0.55;
    if (mate.role === 'FW') score += 3;
    if (hasAim) {
      const toMate = Math.atan2(mate.y - passer.y, mate.x - passer.x);
      const toAim = Math.atan2(aimY - passer.y, aimX - passer.x);
      let diff = Math.abs(toMate - toAim);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      score += (1.2 - diff) * 9;
    }
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

// Aim at the far corner of the attacked goal, away from the keeper.
export function shotAimPoint(state, shooter) {
  const goalX = attackGoalX(shooter.team);
  const keeper = state.players.find((p) => p.team !== shooter.team && p.role === 'GK');
  const keeperY = keeper ? keeper.y : 0;
  const cornerY = keeperY > 0 ? -PITCH.goalHalfWidth + 1.6 : PITCH.goalHalfWidth - 1.6;
  return { x: goalX, y: cornerY };
}

// Where a player holds his place in the team formation: his home
// spot slid with the ball, pushed up in attack (forwards staying
// ahead of the ball so a through pass is on) and dropped in defence.
function formationShapeTarget(state, player, teamHasBall) {
  const dir = player.team === 'teal' ? 1 : -1;
  const shift = clamp(state.ball.x * AI_TUNING.shapeShiftWithBall, -14, 14);
  let tx = player.homeX + shift;
  let ty = player.homeY;
  if (teamHasBall) {
    if (player.role === 'FW') tx += dir * AI_TUNING.attackPush;
    if (player.role === 'MF') tx += dir * AI_TUNING.attackPush * 0.55;
    // Offer a passing lane: drift away from the ball's lane a little.
    ty += (player.homeY >= 0 ? 1 : -1) * 2.2;
    if (player.role === 'FW') {
      // Forwards stay ahead of the ball so a through pass is on.
      tx = dir > 0 ? Math.max(tx, state.ball.x + 5) : Math.min(tx, state.ball.x - 5);
    }
  } else {
    if (player.role !== 'GK') tx -= dir * AI_TUNING.defendDrop;
  }
  tx = clamp(tx, -PITCH.width / 2 + 2, PITCH.width / 2 - 2);
  ty = clamp(ty, -PITCH.height / 2 + 2.5, PITCH.height / 2 - 2.5);
  return { x: tx, y: ty };
}

// The ball carrier's decision: dribble at goal sidestepping the
// nearest presser, and on each decision tick shoot in range, pass
// when pressured, or find a forward teammate standing in space.
function carrierDecision(state, player) {
  const goalX = attackGoalX(player.team);
  const distToGoal = distance(player.x, player.y, goalX, 0);
  const intent = { tx: goalX, ty: clamp(player.y * 0.35, -3, 3), speed: SPEEDS.carrier, action: null };

  // Sidestep the nearest presser instead of running straight into them.
  let nearest = null;
  let nearestDist = Infinity;
  for (const other of state.players) {
    if (other.team === player.team) continue;
    const d = distance(player.x, player.y, other.x, other.y);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = other;
    }
  }
  if (nearest && nearestDist < 5.5) {
    const away = player.y >= nearest.y ? 1 : -1;
    intent.ty = clamp(player.y + away * 6, -PITCH.height / 2 + 3, PITCH.height / 2 - 3);
  }

  if (player.decisionTimer <= 0) {
    player.decisionTimer = AI_TUNING.decisionSeconds;
    const angleToGoal = Math.abs(Math.atan2(0 - player.y, goalX - player.x));
    const facingGoal = player.team === 'teal' ? angleToGoal < 0.85 : Math.abs(Math.PI - angleToGoal) < 0.85;
    const wideAngle = Math.abs(player.y) > 19 && distToGoal > 17;
    if (((distToGoal < AI_TUNING.shootRange && facingGoal) || distToGoal < 13) && !wideAngle) {
      const aim = shotAimPoint(state, player);
      intent.action = 'shoot';
      intent.aimX = aim.x;
      intent.aimY = aim.y;
      intent.charge = clamp(distToGoal / 34, 0.35, 1);
      return intent;
    }
    if (nearestDist < AI_TUNING.pressuredRadius) {
      intent.action = 'pass';
      return intent;
    }
    // A forward teammate standing in space is worth a pass.
    const target = choosePassTarget(state, player, 0, 0, false);
    if (target) {
      const dir = player.team === 'teal' ? 1 : -1;
      const ahead = (target.x - player.x) * dir > 6;
      if (ahead && nearestOpponentDistance(state, target) > 7 && state.rng.chance(0.55)) {
        intent.action = 'pass';
        return intent;
      }
    }
  }
  return intent;
}

// Where the keeper guards his goal: on his line, stepping out a
// little when the ball is near his box, tracking the ball's height
// inside a narrow band. A keeper holding the ball is flagged as
// distributing so the caller can have him pass it out promptly.
function keeperGuardTarget(state, keeper) {
  const ball = state.ball;
  const owner = ball.ownerId ? state.players.find((p) => p.id === ball.ownerId) : null;
  const lineX = defendGoalX(keeper.team) + (keeper.team === 'teal' ? 2.6 : -2.6);
  const ballNear = Math.abs(ball.x - defendGoalX(keeper.team)) < 20;
  const comeOut = ballNear ? (keeper.team === 'teal' ? 1.6 : -1.6) : 0;
  const distributing = Boolean(owner && owner.id === keeper.id && keeper.decisionTimer <= 0);
  return {
    tx: lineX + comeOut,
    ty: clamp(ball.y * 0.5, -AI_TUNING.keeperTrackClamp, AI_TUNING.keeperTrackClamp),
    distributing,
  };
}

// How the defending team presses the ball carrier: the nearest
// defender closes the carrier down while the second-nearest covers
// the lane between carrier and goal, part-way along it. Returns
// both defenders' ids and the cover point.
function pressingTargetForCarrier(state, owner) {
  const defenders = state.players
    .filter((p) => p.team !== owner.team && p.role !== 'GK')
    .sort((a, b) => distance(a.x, a.y, owner.x, owner.y) - distance(b.x, b.y, owner.x, owner.y));
  const goalX = defendGoalX(defenders[0].team);
  return {
    presserId: defenders[0].id,
    coverId: defenders[1] ? defenders[1].id : null,
    coverX: owner.x + (goalX - owner.x) * 0.38,
    coverY: owner.y + (0 - owner.y) * 0.38,
  };
}

// One intent per AI player: run to (tx, ty) at `speed`, optionally pass
// or shoot. The match module turns intents into movement and kicks.
export function computeAiIntents(state, dt) {
  const intents = {};
  const ball = state.ball;
  const owner = ball.ownerId ? state.players.find((p) => p.id === ball.ownerId) : null;

  for (const player of state.players) {
    if (player.id === state.controlledId && state.phase === 'play') continue;
    player.decisionTimer -= dt;
    player.stealCooldown -= dt;
    player.pickupCooldown -= dt;

    if (player.role === 'GK') {
      const guard = keeperGuardTarget(state, player);
      // A keeper holding the ball distributes it to a defender promptly.
      if (guard.distributing) player.decisionTimer = 0.9;
      intents[player.id] = {
        tx: guard.tx,
        ty: guard.ty,
        speed: SPEEDS.goalkeeper,
        action: guard.distributing ? 'pass' : null,
      };
      continue;
    }

    if (owner && owner.id === player.id) {
      intents[player.id] = carrierDecision(state, player);
      continue;
    }

    const teamHasBall = owner && owner.team === player.team;
    const opponentsHaveBall = owner && owner.team !== player.team;

    if (!owner) {
      // Loose ball: the intended receiver and each side's nearest chase it.
      const predictedX = ball.x + ball.vx * 0.25;
      const predictedY = ball.y + ball.vy * 0.25;
      const mates = state.players.filter((p) => p.team === player.team && p.role !== 'GK');
      const nearestMate = mates.reduce((a, b) =>
        distance(a.x, a.y, ball.x, ball.y) < distance(b.x, b.y, ball.x, ball.y) ? a : b);
      if (player.id === nearestMate.id || player.id === ball.intendedReceiverId) {
        intents[player.id] = { tx: predictedX, ty: predictedY, speed: SPEEDS.chase, action: null };
      } else {
        const shape = formationShapeTarget(state, player, false);
        intents[player.id] = { tx: shape.x, ty: shape.y, speed: SPEEDS.supportRun, action: null };
      }
      continue;
    }

    if (teamHasBall) {
      const shape = formationShapeTarget(state, player, true);
      intents[player.id] = { tx: shape.x, ty: shape.y, speed: SPEEDS.supportRun, action: null };
      continue;
    }

    if (opponentsHaveBall) {
      const pressing = pressingTargetForCarrier(state, owner);
      if (player.id === pressing.presserId) {
        // Press the carrier.
        intents[player.id] = { tx: owner.x, ty: owner.y, speed: SPEEDS.press, action: null };
      } else if (pressing.coverId && player.id === pressing.coverId) {
        // Cover the lane between carrier and goal.
        intents[player.id] = {
          tx: pressing.coverX,
          ty: pressing.coverY,
          speed: SPEEDS.press,
          action: null,
        };
      } else {
        const shape = formationShapeTarget(state, player, false);
        intents[player.id] = { tx: shape.x, ty: shape.y, speed: SPEEDS.supportRun, action: null };
      }
    }
  }
  return intents;
}

// Drives the human's team with the same input shape a keyboard produces.
// Used to stage screenshots in genuine game states and to replay seeded
// matches in the verification script.
export function autopilotInput(state, dt) {
  if (!state._auto) state._auto = { chargeTicks: 0, passCooldown: 0 };
  const auto = state._auto;
  auto.passCooldown -= dt;
  const input = {
    moveX: 0, moveY: 0, sprint: false,
    passPressed: false, charging: false, chargeAmount: 0,
    shootReleased: false, aimX: 0, aimY: 0, hasAim: false,
  };
  const me = state.players.find((p) => p.id === state.controlledId);
  if (!me || state.phase !== 'play') return input;
  const ball = state.ball;
  const owner = ball.ownerId ? state.players.find((p) => p.id === ball.ownerId) : null;
  const goalX = attackGoalX('teal');

  function steerTo(tx, ty) {
    const dx = tx - me.x;
    const dy = ty - me.y;
    const len = Math.hypot(dx, dy) || 1;
    input.moveX = dx / len;
    input.moveY = dy / len;
    return len;
  }

  if (owner && owner.id === me.id) {
    const distToGoal = distance(me.x, me.y, goalX, 0);
    const aim = shotAimPoint(state, me);
    input.aimX = aim.x;
    input.aimY = aim.y;
    input.hasAim = true;

    let nearestOpp = Infinity;
    let oppAhead = false;
    for (const other of state.players) {
      if (other.team === 'teal') continue;
      const d = distance(me.x, me.y, other.x, other.y);
      nearestOpp = Math.min(nearestOpp, d);
      if (d < 4.5 && other.x > me.x) oppAhead = true;
    }

    if (auto.chargeTicks > 0) {
      auto.chargeTicks -= 1;
      input.charging = true;
      input.chargeAmount = clamp(1 - auto.chargeTicks / 26, 0, 1);
      steerTo(goalX, me.y * 0.4);
      if (auto.chargeTicks === 0) {
        input.shootReleased = true;
        input.charging = false;
        input.chargeAmount = clamp(distToGoal / 32, 0.4, 1);
      }
      return input;
    }

    const wideAngle = Math.abs(me.y) > 19 && distToGoal > 17;
    if (distToGoal < 33 && !wideAngle) {
      auto.chargeTicks = 18;
      input.charging = true;
      input.chargeAmount = 0.1;
      return input;
    }
    if (nearestOpp < 3.1 && auto.passCooldown <= 0) {
      input.passPressed = true;
      auto.passCooldown = 1.2;
      return input;
    }
    // Dribble: head for goal, veering away from a defender in front.
    let ty = clamp(me.y * 0.45, -4, 4);
    if (oppAhead) ty = clamp(me.y + (me.y >= 0 ? -7 : 7), -30, 30);
    steerTo(goalX, ty);
    input.sprint = nearestOpp > 6;
    return input;
  }

  // Defending or chasing a loose ball: run at the ball or its carrier.
  const target = owner && owner.team === 'ember' ? owner : ball;
  const dist = steerTo(target.x + (ball.vx || 0) * 0.15, target.y + (ball.vy || 0) * 0.15);
  input.sprint = dist > 7;
  return input;
}
