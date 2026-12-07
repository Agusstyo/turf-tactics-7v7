// Canvas rendering of the pitch, players, ball, and match effects.
// The whole pitch is always on screen; the transform helpers convert
// between world units (metres) and canvas pixels.

import { PITCH, TEAMS, GK_KIT, VIEW, VISUAL } from './config.js';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const areaW = VIEW.canvasWidth - VIEW.pitchMarginX * 2;
  const areaH = VIEW.canvasHeight - VIEW.pitchTop - VIEW.pitchBottomPad;
  const scale = Math.min(areaW / (PITCH.width + 7), areaH / (PITCH.height + 5));
  const originX = VIEW.canvasWidth / 2;
  const originY = VIEW.pitchTop + areaH / 2;

  function worldToScreen(x, y) {
    return { x: originX + x * scale, y: originY + y * scale };
  }
  function screenToWorld(px, py) {
    return { x: (px - originX) / scale, y: (py - originY) / scale };
  }

  function drawPitch(state) {
    const halfW = PITCH.width / 2;
    const halfH = PITCH.height / 2;
    const tl = worldToScreen(-halfW, -halfH);
    const pitchW = PITCH.width * scale;
    const pitchH = PITCH.height * scale;

    // Surround: dark apron with a hint of crowd dots.
    ctx.fillStyle = '#123524';
    ctx.fillRect(0, VIEW.hudHeight, VIEW.canvasWidth, VIEW.canvasHeight - VIEW.hudHeight);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 260; i += 1) {
      const x = ((i * 137.5) % VIEW.canvasWidth);
      const y = VIEW.hudHeight + 6 + ((i * 89.3) % (VIEW.canvasHeight - VIEW.hudHeight - 12));
      if (x > tl.x - 10 && x < tl.x + pitchW + 10 && y > tl.y - 10 && y < tl.y + pitchH + 10) continue;
      ctx.fillRect(x, y, 2.4, 2.4);
    }

    // Mowing stripes.
    const stripes = 14;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#2f9e4f' : '#2a9348';
      ctx.fillRect(tl.x + (pitchW / stripes) * i, tl.y, pitchW / stripes + 1, pitchH);
    }

    // Side banners with the club names.
    ctx.save();
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = TEAMS.teal.kit;
    ctx.save();
    ctx.translate(26, originY);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('T I D E W A T E R', 0, 0);
    ctx.restore();
    ctx.fillStyle = TEAMS.ember.kit;
    ctx.save();
    ctx.translate(VIEW.canvasWidth - 26, originY);
    ctx.rotate(Math.PI / 2);
    ctx.fillText('E M B E R F I E L D', 0, 0);
    ctx.restore();
    ctx.restore();

    // Markings.
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(tl.x, tl.y, pitchW, pitchH);
    const mid = worldToScreen(0, 0);
    ctx.beginPath();
    ctx.moveTo(mid.x, tl.y);
    ctx.lineTo(mid.x, tl.y + pitchH);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mid.x, mid.y, PITCH.centreRadius * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.arc(mid.x, mid.y, 3, 0, Math.PI * 2);
    ctx.fill();

    for (const side of [-1, 1]) {
      const goalLineX = side * halfW;
      const boxTL = worldToScreen(goalLineX, -PITCH.boxHalfWidth);
      const boxBR = worldToScreen(goalLineX - side * PITCH.boxDepth, PITCH.boxHalfWidth);
      ctx.strokeRect(
        Math.min(boxTL.x, boxBR.x), boxTL.y,
        Math.abs(boxBR.x - boxTL.x), boxBR.y - boxTL.y,
      );
      const spot = worldToScreen(goalLineX - side * PITCH.penaltySpot, 0);
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
      // Penalty arc: only the part outside the box.
      const arcRadius = 7;
      const halfAngle = Math.acos((PITCH.boxDepth - PITCH.penaltySpot) / arcRadius);
      const centreAngle = side > 0 ? Math.PI : 0;
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, arcRadius * scale, centreAngle - halfAngle, centreAngle + halfAngle);
      ctx.stroke();
      // Corner arcs: quarter circles inside the pitch.
      for (const cy of [-halfH, halfH]) {
        const corner = worldToScreen(goalLineX, cy);
        const sy = Math.sign(cy);
        const quadrant = side < 0 && sy < 0 ? [0, Math.PI / 2]
          : side > 0 && sy < 0 ? [Math.PI / 2, Math.PI]
            : side > 0 && sy > 0 ? [Math.PI, Math.PI * 1.5]
              : [Math.PI * 1.5, Math.PI * 2];
        ctx.beginPath();
        ctx.arc(corner.x, corner.y, 1.6 * scale, quadrant[0], quadrant[1]);
        ctx.stroke();
      }
      drawGoal(side);
    }
    void state;
  }

  function drawGoal(side) {
    const halfW = PITCH.width / 2;
    const mouthTop = worldToScreen(side * halfW, -PITCH.goalHalfWidth);
    const mouthBottom = worldToScreen(side * halfW, PITCH.goalHalfWidth);
    const depth = 2.6 * scale;
    const backX = mouthTop.x + side * depth;
    // Net.
    ctx.fillStyle = 'rgba(240,248,255,0.16)';
    ctx.fillRect(Math.min(mouthTop.x, backX), mouthTop.y, depth, mouthBottom.y - mouthTop.y);
    ctx.strokeStyle = 'rgba(240,248,255,0.4)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i += 1) {
      const x = mouthTop.x + (side * depth * i) / 4;
      ctx.beginPath();
      ctx.moveTo(x, mouthTop.y);
      ctx.lineTo(x, mouthBottom.y);
      ctx.stroke();
    }
    for (let i = 1; i < 5; i += 1) {
      const y = mouthTop.y + ((mouthBottom.y - mouthTop.y) * i) / 5;
      ctx.beginPath();
      ctx.moveTo(mouthTop.x, y);
      ctx.lineTo(backX, y);
      ctx.stroke();
    }
    // Frame and posts.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(mouthTop.x, mouthTop.y);
    ctx.lineTo(backX, mouthTop.y);
    ctx.lineTo(backX, mouthBottom.y);
    ctx.lineTo(mouthBottom.x, mouthBottom.y);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    for (const post of [mouthTop, mouthBottom]) {
      ctx.beginPath();
      ctx.arc(post.x, post.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPlayer(state, player) {
    const pos = worldToScreen(player.x, player.y);
    const team = TEAMS[player.team];
    // Drawn larger than the physics body (VISUAL.playerRadius vs
    // PHYSICS.playerRadius) so kit detail survives screenshot shrink.
    const radius = VISUAL.playerRadius * scale;
    // Name labels and the selection ring belong to live play only:
    // on the title and full-time screens they would cluster over the
    // panels and distract from the result.
    const livePlay = state.phase === 'play' || state.phase === 'goal' || state.phase === 'restart';
    const isControlled = player.id === state.controlledId && livePlay;
    const isOwner = state.ball.ownerId === player.id && livePlay;
    const kit = player.role === 'GK' ? GK_KIT : team.kit;
    const kitDark = player.role === 'GK' ? '#b8912a' : team.kitDark;
    const trim = player.role === 'GK' ? '#3a2f05' : team.trim;

    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(pos.x + 2.5, pos.y + radius * 0.78, radius * 1.02, radius * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();

    // Selection ring under the controlled player.
    if (isControlled) {
      ctx.strokeStyle = '#ffe94d';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, radius + 6 + Math.sin(state.time * 6) * 1.2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Diving keeper stretches sideways.
    const diveStretch = player.diveTimer > 0 ? 1.45 : 1;
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(player.facing);
    ctx.scale(diveStretch, 1 / Math.sqrt(diveStretch));

    // Direction wedge first, so the body overlaps its base: a pale
    // nose pointing where the player faces (and is moving).
    ctx.fillStyle = player.role === 'GK' ? '#fff7d6' : trim;
    ctx.strokeStyle = 'rgba(6,18,28,0.85)';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(radius * 0.5, -radius * 0.47);
    ctx.lineTo(radius * 1.5, 0);
    ctx.lineTo(radius * 0.5, radius * 0.47);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Boots behind the body.
    ctx.fillStyle = 'rgba(10,16,24,0.9)';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(-radius * 0.88, side * radius * 0.42, radius * 0.2, radius * 0.15, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Body: dark outline disc, kit disc, then clipped kit detail —
    // a dark shoulder band across the back, a pale chest stripe, and
    // shoulder pads either side of the head.
    ctx.fillStyle = 'rgba(6,18,28,0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, radius + 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = kit;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = kitDark;
    ctx.fillRect(-radius, -radius, radius * 0.72, radius * 2);
    ctx.fillStyle = trim;
    ctx.fillRect(-radius * 0.28, -radius, radius * 0.24, radius * 2);
    ctx.fillStyle = kitDark;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(radius * 0.3, side * radius * 0.68, radius * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Head: skin disc with a dark hair cap toward the back.
    ctx.fillStyle = '#f0c297';
    ctx.strokeStyle = 'rgba(6,18,28,0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(radius * 0.34, 0, radius * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#3a2a1c';
    ctx.beginPath();
    ctx.arc(radius * 0.34, 0, radius * 0.36, Math.PI * 0.55, Math.PI * 1.45);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Name label for the controlled player and the ball carrier.
    if (isControlled || isOwner) {
      ctx.font = `700 ${VISUAL.labelFontPx}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      const label = isControlled ? `${player.name} · YOU` : player.name;
      const w = ctx.measureText(label).width + 12;
      ctx.fillStyle = 'rgba(8,20,32,0.8)';
      ctx.beginPath();
      ctx.roundRect(pos.x - w / 2, pos.y - radius - 27, w, 18, 5);
      ctx.fill();
      ctx.fillStyle = isControlled ? '#ffe94d' : '#ffffff';
      ctx.fillText(label, pos.x, pos.y - radius - 14);
    }
  }

  // Shot-charge arc around the controlled player while charging:
  // the on-pitch twin of the HUD SHOT POWER bar, so a still frame
  // reads as "about to shoot" even at contact-sheet size. Drawn
  // after every player so a pressing defender cannot cover it.
  function drawChargeArc(state) {
    if (!state.charge.active) return;
    if (state.phase !== 'play' && state.phase !== 'restart') return;
    const player = state.players.find((p) => p.id === state.controlledId);
    if (!player) return;
    const pos = worldToScreen(player.x, player.y);
    const arcR = VISUAL.playerRadius * scale + 14;
    ctx.strokeStyle = 'rgba(255,255,255,0.32)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, arcR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = state.charge.amount > 0.8 ? '#ff8a3e' : '#ffd23e';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, arcR, -Math.PI / 2, -Math.PI / 2 + state.charge.amount * Math.PI * 2);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  function drawBall(state) {
    // Trail: a fading ribbon behind the ball so pace reads in stills.
    // Drawn wide and bright enough to survive screenshot shrink.
    const trail = state.trail;
    if (trail.length > 1) {
      ctx.lineCap = 'round';
      for (let i = 1; i < trail.length; i += 1) {
        const from = worldToScreen(trail[i - 1].x, trail[i - 1].y);
        const to = worldToScreen(trail[i].x, trail[i].y);
        const fraction = i / trail.length;
        ctx.strokeStyle = `rgba(255,255,255,${(0.12 + fraction * 0.55).toFixed(3)})`;
        ctx.lineWidth = 2.2 + fraction * 6.4;
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';
    }
    const pos = worldToScreen(state.ball.x, state.ball.y);
    const ballR = VISUAL.ballRadiusPx;
    const speed = Math.hypot(state.ball.vx, state.ball.vy);
    if (speed > 14) {
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, ballR + 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(pos.x + 2, pos.y + ballR * 0.8, ballR * 0.9, ballR * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(6,18,28,0.6)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, ballR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#17202a';
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, ballR * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(pos.x - ballR * 0.55, pos.y - ballR * 0.48, ballR * 0.2, 0, Math.PI * 2);
    ctx.arc(pos.x + ballR * 0.57, pos.y + ballR * 0.44, ballR * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawConfetti(state) {
    for (const piece of state.confetti) {
      const pos = worldToScreen(piece.x, piece.y);
      const fade = 1 - piece.life / piece.maxLife;
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(piece.rot);
      ctx.globalAlpha = Math.max(0, fade);
      ctx.fillStyle = piece.color;
      const s = piece.size * scale * 0.55;
      ctx.fillRect(-s / 2, -s / 4, s, s / 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function draw(state) {
    ctx.save();
    if (state.shake > 0) {
      const magnitude = state.shake * 9;
      ctx.translate(Math.sin(state.time * 71) * magnitude, Math.cos(state.time * 63) * magnitude * 0.7);
    }
    drawPitch(state);
    const sorted = [...state.players].sort((a, b) => a.y - b.y);
    for (const player of sorted) drawPlayer(state, player);
    drawChargeArc(state);
    drawBall(state);
    drawConfetti(state);
    ctx.restore();
  }

  return { draw, worldToScreen, screenToWorld, scale };
}
