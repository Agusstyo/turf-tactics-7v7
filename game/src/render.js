// Canvas rendering of the pitch, players, ball, and match effects.
// The whole pitch is always on screen; the transform helpers convert
// between world units (metres) and canvas pixels.

import { PITCH, TEAMS, GK_KIT, VIEW } from './config.js';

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
    const radius = 1.05 * scale;
    const isControlled = player.id === state.controlledId && state.phase !== 'title';
    const isOwner = state.ball.ownerId === player.id;

    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(pos.x + 2, pos.y + radius * 0.72, radius * 0.95, radius * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Selection ring under the controlled player.
    if (isControlled) {
      ctx.strokeStyle = '#ffe94d';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, radius + 5 + Math.sin(state.time * 6) * 1.2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Diving keeper stretches sideways.
    const diveStretch = player.diveTimer > 0 ? 1.45 : 1;
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(player.facing);
    ctx.scale(diveStretch, 1 / Math.sqrt(diveStretch));
    // Body in kit colours with a trim stripe and a pale outline so
    // players stay readable against the grass at screenshot size.
    ctx.fillStyle = player.role === 'GK' ? GK_KIT : team.kit;
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = player.role === 'GK' ? '#3a2f05' : team.kitDark;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = player.role === 'GK' ? GK_KIT : team.trim;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.3, 0, Math.PI * 2);
    ctx.fill();
    // Facing tick.
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(radius * 0.55, 0);
    ctx.lineTo(radius * 1.05, 0);
    ctx.stroke();
    ctx.restore();

    // Name label for the controlled player and the ball carrier.
    if (isControlled || isOwner) {
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const label = isControlled ? `${player.name} · YOU` : player.name;
      const w = ctx.measureText(label).width + 10;
      ctx.fillStyle = 'rgba(8,20,32,0.78)';
      ctx.beginPath();
      ctx.roundRect(pos.x - w / 2, pos.y - radius - 24, w, 17, 5);
      ctx.fill();
      ctx.fillStyle = isControlled ? '#ffe94d' : '#ffffff';
      ctx.fillText(label, pos.x, pos.y - radius - 11.5);
    }
  }

  function drawBall(state) {
    // Trail: a fading ribbon behind the ball so pace reads in stills.
    const trail = state.trail;
    if (trail.length > 1) {
      ctx.lineCap = 'round';
      for (let i = 1; i < trail.length; i += 1) {
        const from = worldToScreen(trail[i - 1].x, trail[i - 1].y);
        const to = worldToScreen(trail[i].x, trail[i].y);
        const fraction = i / trail.length;
        ctx.strokeStyle = `rgba(255,255,255,${(fraction * 0.5).toFixed(3)})`;
        ctx.lineWidth = 1.5 + fraction * 4;
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
      }
    }
    const pos = worldToScreen(state.ball.x, state.ball.y);
    const speed = Math.hypot(state.ball.vx, state.ball.vy);
    if (speed > 14) {
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(pos.x + 1.5, pos.y + 5, 5.6, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 6.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#17202a';
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(pos.x - 3.5, pos.y - 3, 1.25, 0, Math.PI * 2);
    ctx.arc(pos.x + 3.6, pos.y + 2.8, 1.25, 0, Math.PI * 2);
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
    drawBall(state);
    drawConfetti(state);
    ctx.restore();
  }

  return { draw, worldToScreen, screenToWorld, scale };
}
