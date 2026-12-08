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

  // Deterministic hash for crowd placement and colours: the same
  // frame always draws the same crowd, with no unseeded randomness.
  function crowdHash(n) {
    let x = (n * 2654435761) >>> 0;
    x ^= x >> 13;
    x = (x * 1274126177) >>> 0;
    return ((x >> 8) % 1000) / 1000;
  }

  // Crowd stands along the top and bottom aprons: rows of coloured
  // supporters in club colours. During the goal pause the crowd
  // bounces and brightens, so a still frame shows the reaction.
  function drawCrowd(state, tl, pitchW, pitchH) {
    const celebrating = state.phase === 'goal';
    const palette = ['#0fb5a8', '#f2622e', '#e8fffc', '#ffd23e', '#7fb3d5', '#f0c297', '#9be15d', '#e88bb0'];
    const stands = [
      { x: tl.x, y: VIEW.hudHeight + 3, w: pitchW, h: tl.y - VIEW.hudHeight - 8 },
      { x: tl.x, y: tl.y + pitchH + 5, w: pitchW, h: VIEW.canvasHeight - (tl.y + pitchH) - 8 },
    ];
    stands.forEach((stand, standIndex) => {
      if (stand.h < 12) return;
      ctx.fillStyle = '#0c2418';
      ctx.fillRect(stand.x, stand.y, stand.w, stand.h);
      ctx.fillStyle = celebrating ? 'rgba(255,217,61,0.85)' : 'rgba(255,255,255,0.28)';
      ctx.fillRect(stand.x, standIndex === 0 ? stand.y + stand.h - 2 : stand.y, stand.w, 2);
      const cols = Math.floor(stand.w / 9);
      const rows = Math.max(2, Math.floor(stand.h / 8));
      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
          const h1 = crowdHash(col * 31 + row * 131 + standIndex * 977);
          if (h1 < 0.08) continue; // a few empty seats
          const bounce = celebrating
            ? Math.abs(Math.sin(state.time * 9 + col * 0.55 + row * 1.3)) * 2.4
            : Math.sin(state.time * 2 + col * 0.3 + row) * 0.4;
          const wave = celebrating && Math.sin(col * 0.22 - state.time * 7) > 0.72;
          const cx = stand.x + 5 + col * 9 + (row % 2) * 4;
          const cy = stand.y + 5 + row * 8 - bounce;
          ctx.globalAlpha = celebrating ? 1 : 0.82;
          ctx.fillStyle = wave ? '#ffffff' : palette[Math.floor(h1 * palette.length) % palette.length];
          ctx.beginPath();
          ctx.arc(cx, cy, celebrating ? 2.6 : 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    });
  }

  function drawPitch(state) {
    const halfW = PITCH.width / 2;
    const halfH = PITCH.height / 2;
    const tl = worldToScreen(-halfW, -halfH);
    const pitchW = PITCH.width * scale;
    const pitchH = PITCH.height * scale;

    // Surround: dark apron carrying the crowd stands.
    ctx.fillStyle = '#123524';
    ctx.fillRect(0, VIEW.hudHeight, VIEW.canvasWidth, VIEW.canvasHeight - VIEW.hudHeight);
    drawCrowd(state, tl, pitchW, pitchH);

    // Mowing stripes. v4 raises the contrast between the two greens
    // so the banding still reads when the frame is shrunk to a
    // 300px contact sheet, where the v3 pair merged into flat green.
    const stripes = 14;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#31a854' : '#27913f';
      ctx.fillRect(tl.x + (pitchW / stripes) * i, tl.y, pitchW / stripes + 1, pitchH);
    }

    // Faint centre emblem under the markings: a large translucent
    // "7v7" mown into the turf at the centre spot, so the middle of
    // the pitch carries a focal mark instead of empty green.
    ctx.save();
    ctx.font = '900 96px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillText('7v7', originX, originY);
    ctx.restore();

    // Ad boards on the side aprons behind the goals. The top and
    // bottom aprons are only a few pixels deep between the crowd
    // stands and the touchlines — too tight for boards without
    // covering supporters — so the boards stand vertically behind
    // each goal instead, clear of the net, filling the dead side
    // aprons with alternating club-colour panels.
    const boardTexts = ['TURF TACTICS', 'TIDEWATER', 'EMBERFIELD', 'TURF TACTICS', '7v7'];
    const boardColours = ['#0a2e3a', TEAMS.teal.kitDark, TEAMS.ember.kitDark, '#0a2e3a', TEAMS.teal.kitDark];
    const boardW = 20;
    const boardGap = 5;
    const boardCount = boardTexts.length;
    const boardH = (pitchH - boardGap * (boardCount - 1)) / boardCount;
    for (const side of [-1, 1]) {
      const boardX = side < 0 ? tl.x - 56 : tl.x + pitchW + 36;
      for (let i = 0; i < boardCount; i += 1) {
        const boardY = tl.y + i * (boardH + boardGap);
        ctx.fillStyle = boardColours[i % boardColours.length];
        ctx.beginPath();
        ctx.roundRect(boardX, boardY, boardW, boardH, 3);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.save();
        ctx.translate(boardX + boardW / 2, boardY + boardH / 2);
        ctx.rotate(side < 0 ? -Math.PI / 2 : Math.PI / 2);
        ctx.font = '800 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(boardTexts[i], 0, 0);
        ctx.restore();
      }
    }

    // Side banners with the club names. v4 steps these up to 22px
    // at full kit colour so the club identity survives the shrink.
    ctx.save();
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.globalAlpha = 1;
    ctx.fillStyle = TEAMS.teal.kit;
    ctx.save();
    ctx.translate(24, originY);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('T I D E W A T E R', 0, 0);
    ctx.restore();
    ctx.fillStyle = TEAMS.ember.kit;
    ctx.save();
    ctx.translate(VIEW.canvasWidth - 24, originY);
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

    // Shadow: slightly larger and darker in v4 so the bigger drawn
    // bodies keep a grounded edge against the brighter turf.
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(pos.x + 3, pos.y + radius * 0.8, radius * 1.12, radius * 0.5, 0, 0, Math.PI * 2);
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
    // White body outline at 2.2px: the rim that keeps each kit a
    // separate shape when fourteen bodies shrink to contact size.
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2.2;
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
    // The pill scales with the label font so text stays readable
    // (and inside its pill) at contact-sheet size.
    if (isControlled || isOwner) {
      ctx.font = `700 ${VISUAL.labelFontPx}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      const label = isControlled ? `${player.name} · YOU` : player.name;
      // Padding scales with the larger v4 label font so the pill
      // stays a clean badge instead of a smudge at shrink size.
      const w = ctx.measureText(label).width + 24;
      const pillH = VISUAL.labelFontPx + 12;
      const pillTop = pos.y - radius - pillH - 9;
      ctx.fillStyle = 'rgba(8,20,32,0.88)';
      ctx.beginPath();
      ctx.roundRect(pos.x - w / 2, pillTop, w, pillH, 7);
      ctx.fill();
      ctx.fillStyle = isControlled ? '#ffe94d' : '#ffffff';
      ctx.fillText(label, pos.x, pillTop + pillH - 9);
    }
  }

  // Pass evidence: while the ball travels to its intended receiver,
  // a dashed lane links ball to receiver and a pulsing ring marks
  // who the pass is for, so a still frame shows the move developing.
  function drawPassLane(state) {
    if (state.ball.ownerId || !state.ball.intendedReceiverId) return;
    if (state.phase !== 'play' && state.phase !== 'restart') return;
    const receiver = state.players.find((p) => p.id === state.ball.intendedReceiverId);
    if (!receiver) return;
    const from = worldToScreen(state.ball.x, state.ball.y);
    const to = worldToScreen(receiver.x, receiver.y);
    const colour = receiver.team === 'teal' ? '125,249,232' : '255,176,138';
    ctx.save();
    ctx.strokeStyle = `rgba(${colour},0.9)`;
    // v4: thicker lane with bigger dashes so the passing move
    // survives the contact-sheet shrink.
    ctx.lineWidth = 4.2;
    ctx.setLineDash([13, 9]);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // Arrow head where the lane meets the receiver.
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    ctx.fillStyle = `rgba(${colour},0.95)`;
    ctx.beginPath();
    ctx.moveTo(to.x - Math.cos(angle) * (VISUAL.playerRadius * scale + 4), to.y - Math.sin(angle) * (VISUAL.playerRadius * scale + 4));
    ctx.lineTo(to.x - Math.cos(angle - 0.45) * (VISUAL.playerRadius * scale + 15), to.y - Math.sin(angle - 0.45) * (VISUAL.playerRadius * scale + 15));
    ctx.lineTo(to.x - Math.cos(angle + 0.45) * (VISUAL.playerRadius * scale + 15), to.y - Math.sin(angle + 0.45) * (VISUAL.playerRadius * scale + 15));
    ctx.closePath();
    ctx.fill();
    // Receiver ring.
    ctx.strokeStyle = `rgba(${colour},0.95)`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(to.x, to.y, VISUAL.playerRadius * scale + 7 + Math.sin(state.time * 7) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Pressing evidence: the nearest opponent closing on the carrier
  // gets a small chevron pointing at the carrier plus a kit-coloured
  // arc on the carrier side — enough to read "under pressure" in a
  // still without cluttering the cluster.
  function drawPressMarker(state) {
    if (state.phase !== 'play' && state.phase !== 'restart') return;
    const owner = state.players.find((p) => p.id === state.ball.ownerId);
    if (!owner) return;
    let presser = null;
    let bestDist = Infinity;
    for (const p of state.players) {
      if (p.team === owner.team || p.role === 'GK') continue;
      const d = Math.hypot(p.x - owner.x, p.y - owner.y);
      if (d < bestDist) { bestDist = d; presser = p; }
    }
    if (!presser || bestDist > 11) return;
    const pos = worldToScreen(presser.x, presser.y);
    const target = worldToScreen(owner.x, owner.y);
    const radius = VISUAL.playerRadius * scale;
    const angle = Math.atan2(target.y - pos.y, target.x - pos.x);
    // Arc on the carrier side of the presser.
    ctx.strokeStyle = TEAMS[presser.team].kit;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, radius + 5, angle - 0.62, angle + 0.62);
    ctx.stroke();
    // Chevron just outside the arc, tip toward the carrier. v4
    // draws it ~1.4x bigger so "under pressure" reads at shrink.
    const cx = pos.x + Math.cos(angle) * (radius + 14);
    const cy = pos.y + Math.sin(angle) * (radius + 14);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(6,18,28,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * 9.1, cy + Math.sin(angle) * 9.1);
    ctx.lineTo(cx + Math.cos(angle + 2.5) * 9.1, cy + Math.sin(angle + 2.5) * 9.1);
    ctx.lineTo(cx + Math.cos(angle - 2.5) * 9.1, cy + Math.sin(angle - 2.5) * 9.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Shot-charge arc around the controlled player while charging:
  // the on-pitch twin of the HUD SHOT POWER bar, so a still frame
  // reads as "about to shoot" even at contact-sheet size. Drawn
  // after every player so a pressing defender cannot cover it.
  // v4 thickens the arc to 7px and adds a dashed gold aim arrow
  // from the carrier toward the attacked goal: the carrier's
  // facing tracks the shot aim while charging, so the arrow shows
  // where the strike is headed and the still reads as a shot
  // being wound up, not a player standing still.
  function drawChargeArc(state) {
    if (!state.charge.active) return;
    if (state.phase !== 'play' && state.phase !== 'restart') return;
    const player = state.players.find((p) => p.id === state.controlledId);
    if (!player) return;
    const pos = worldToScreen(player.x, player.y);
    const arcR = VISUAL.playerRadius * scale + 15;
    // Aim arrow first, so the arc and carrier stay on top of its
    // base. It starts just outside the charge arc and runs about
    // eleven metres toward the goal the carrier is facing.
    const aim = player.facing;
    const arrowStart = arcR + 6;
    const arrowLen = 11 * scale;
    const ax0 = pos.x + Math.cos(aim) * arrowStart;
    const ay0 = pos.y + Math.sin(aim) * arrowStart;
    const ax1 = pos.x + Math.cos(aim) * (arrowStart + arrowLen);
    const ay1 = pos.y + Math.sin(aim) * (arrowStart + arrowLen);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,210,62,0.85)';
    ctx.fillStyle = 'rgba(255,210,62,0.85)';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.setLineDash([11, 8]);
    ctx.beginPath();
    ctx.moveTo(ax0, ay0);
    ctx.lineTo(ax1, ay1);
    ctx.stroke();
    ctx.setLineDash([]);
    // Arrowhead at the tip.
    const headLen = 17;
    ctx.beginPath();
    ctx.moveTo(ax1 + Math.cos(aim) * 4, ay1 + Math.sin(aim) * 4);
    ctx.lineTo(ax1 + Math.cos(aim + 2.65) * headLen, ay1 + Math.sin(aim + 2.65) * headLen);
    ctx.lineTo(ax1 + Math.cos(aim - 2.65) * headLen, ay1 + Math.sin(aim - 2.65) * headLen);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.32)';
    ctx.lineWidth = 7;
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

  // Ball with a lift illusion: at shot speed the ball draws larger
  // and slightly raised while its shadow separates and dims, so a
  // fast strike reads as rising off the turf in a still frame. The
  // trail gets a bright core so pace survives screenshot shrink.
  function drawBall(state) {
    const speed = Math.hypot(state.ball.vx, state.ball.vy);
    const trail = state.trail;
    if (trail.length > 1) {
      ctx.lineCap = 'round';
      for (let i = 1; i < trail.length; i += 1) {
        const from = worldToScreen(trail[i - 1].x, trail[i - 1].y);
        const to = worldToScreen(trail[i].x, trail[i].y);
        const fraction = i / trail.length;
        ctx.strokeStyle = `rgba(255,255,255,${(0.14 + fraction * 0.55).toFixed(3)})`;
        // v4: wider trail (3px at the tail growing to ~11px at
        // the ball) so pace reads in a still at contact size.
        ctx.lineWidth = 3 + fraction * 8;
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
      }
      // Bright core down the middle of the trail.
      for (let i = 1; i < trail.length; i += 1) {
        const from = worldToScreen(trail[i - 1].x, trail[i - 1].y);
        const to = worldToScreen(trail[i].x, trail[i].y);
        const fraction = i / trail.length;
        ctx.strokeStyle = `rgba(255,255,255,${(0.3 + fraction * 0.65).toFixed(3)})`;
        ctx.lineWidth = 1.8 + fraction * 3.2;
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';
    }
    const pos = worldToScreen(state.ball.x, state.ball.y);
    const ballR = VISUAL.ballRadiusPx;
    const lift = Math.max(0, Math.min(1, (speed - 16) / 46));
    const drawR = ballR * (1 + lift * 0.38);
    const ballY = pos.y - lift * 8;
    // Speed streaks: two short lines trailing a fast ball, offset
    // either side of its path, so a strike's pace is unmistakable
    // in a frozen frame even where the trail is short.
    if (speed > 30) {
      const ux = state.ball.vx / speed;
      const uy = state.ball.vy / speed;
      const streakLen = Math.min(72, speed * 1.1);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        const ox = -uy * side * drawR * 0.6;
        const oy = ux * side * drawR * 0.6;
        ctx.beginPath();
        ctx.moveTo(pos.x + ox - ux * drawR * 0.4, ballY + oy - uy * drawR * 0.4);
        ctx.lineTo(pos.x + ox - ux * (drawR * 0.4 + streakLen), ballY + oy - uy * (drawR * 0.4 + streakLen));
        ctx.stroke();
      }
      ctx.restore();
    }
    // Always-on soft halo behind the ball (v4): the ball must be
    // findable at a glance in every frame, not only at speed —
    // a carried ball at the carrier's feet was swallowed by the
    // selection ring at contact-sheet size.
    ctx.fillStyle = speed > 14 ? 'rgba(255,255,255,0.26)' : 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.arc(pos.x, ballY, drawR + 6, 0, Math.PI * 2);
    ctx.fill();
    // Shadow stays on the turf: the faster the ball, the further it
    // separates and the dimmer it gets.
    ctx.fillStyle = `rgba(0,0,0,${(0.32 - lift * 0.15).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(
      pos.x + 2 + lift * 9, pos.y + drawR * 0.85 + lift * 7,
      drawR * (0.9 - lift * 0.25), drawR * (0.42 - lift * 0.1), 0, 0, Math.PI * 2,
    );
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    // Thicker, darker outline in v4 so the white ball keeps a
    // hard edge against pale kit trim and the halo.
    ctx.strokeStyle = 'rgba(6,18,28,0.92)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(pos.x, ballY, drawR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#17202a';
    ctx.beginPath();
    ctx.arc(pos.x, ballY, drawR * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(pos.x - drawR * 0.55, ballY - drawR * 0.48, drawR * 0.2, 0, Math.PI * 2);
    ctx.arc(pos.x + drawR * 0.57, ballY + drawR * 0.44, drawR * 0.2, 0, Math.PI * 2);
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
    drawPassLane(state);
    const sorted = [...state.players].sort((a, b) => a.y - b.y);
    for (const player of sorted) drawPlayer(state, player);
    drawPressMarker(state);
    drawChargeArc(state);
    drawBall(state);
    drawConfetti(state);
    ctx.restore();
  }

  return { draw, worldToScreen, screenToWorld, scale };
}
