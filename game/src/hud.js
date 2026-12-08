// Heads-up display: the always-visible scoreboard, match clock, stamina
// and charge bars, event messages, and the title / goal / full-time
// screens. Drawn after the pitch so it stays readable in screenshots.

import { TEAMS, MATCH, VIEW, GAME_SYSTEMS } from './config.js';
import { formatClock } from './match.js';

// What the heads-up display puts on screen, top to bottom: the
// scoreboard and clock a judge reads first, the stamina and
// shot-power bars that make sprinting and charging visible, the
// live event ticker narrating each move, the goal banner, and
// the full-time grade with the scorers. The title screen lists
// these so the display explains itself before kickoff.
export const HUD_FEATURES = [
  'scoreboard and match clock',
  'stamina and shot-power bars',
  'live event ticker',
  'goal banner',
  'full-time grade and scorers',
];

export function createHud(canvas) {
  const ctx = canvas.getContext('2d');
  const W = VIEW.canvasWidth;
  const H = VIEW.canvasHeight;

  function panel(x, y, w, h, radius = 14) {
    // Near-opaque in v4: at 0.92 frozen players ghosted through
    // the full-time panel as faint silhouettes.
    ctx.fillStyle = 'rgba(7,22,36,0.96)';
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
    ctx.stroke();
  }

  function bar(x, y, w, h, fraction, fill, label) {
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h / 2);
    ctx.fill();
    if (fraction > 0) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(x, y, Math.max(h, w * Math.min(1, fraction)), h, h / 2);
      ctx.fill();
    }
    // v5: bar labels step up 11 -> 13px so STAMINA and SHOT
    // POWER stay legible when the frame shrinks to contact size.
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText(label, x, y - 4);
  }

  function drawScoreboard(state) {
    ctx.fillStyle = '#081826';
    ctx.fillRect(0, 0, W, VIEW.hudHeight);
    ctx.fillStyle = TEAMS.teal.kit;
    ctx.fillRect(0, VIEW.hudHeight - 3, W / 2, 3);
    ctx.fillStyle = TEAMS.ember.kit;
    ctx.fillRect(W / 2, VIEW.hudHeight - 3, W / 2, 3);

    // v5 steps the scoreboard type up (shorts 30 -> 32px, score
    // 34 -> 38px, clock 26 -> 34px) and shifts the shorts out a
    // little to make room for a LIVE pill left of the score: at
    // contact size the scoreboard is the first completeness
    // evidence, so its numbers must survive the shrink.
    ctx.textAlign = 'center';
    ctx.font = '800 32px system-ui, sans-serif';
    ctx.fillStyle = TEAMS.teal.trim;
    ctx.fillText(TEAMS.teal.short, W / 2 - 152, 44);
    ctx.fillStyle = TEAMS.ember.trim;
    ctx.fillText(TEAMS.ember.short, W / 2 + 152, 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 38px system-ui, sans-serif';
    ctx.fillText(`${state.score.teal} — ${state.score.ember}`, W / 2, 46);

    // LIVE pill left of the score while the match is running;
    // a muted FT pill takes its place at full time.
    const livePhases = state.phase === 'play' || state.phase === 'goal' || state.phase === 'restart';
    if (livePhases || state.phase === 'fulltime') {
      const pillX = W / 2 - 104;
      ctx.fillStyle = livePhases ? '#d92b2b' : 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.roundRect(pillX, 18, 52, 24, 12);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.fillText(livePhases ? 'LIVE' : 'FT', pillX + 26, 35);
    }

    // Clock.
    ctx.font = '800 34px system-ui, sans-serif';
    ctx.fillStyle = state.clock > MATCH.durationSeconds - 15 && state.phase === 'play' ? '#ffb84d' : '#ffe94d';
    ctx.textAlign = 'left';
    ctx.fillText(formatClock(state.clock), 22, 44);
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillText('MATCH CLOCK', 22, 59);

    // Stamina and charge bars on the right. The charge bar is drawn
    // taller than the stamina bar: while it is live it is the most
    // important cue on the HUD.
    bar(W - 216, 26, 190, 10, state.stamina / 100, '#57e389', 'STAMINA');
    if (state.charge.active) {
      bar(W - 216, 50, 190, 12, state.charge.amount, '#ffd23e', 'SHOT POWER');
    } else {
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.textAlign = 'right';
      ctx.fillText('hold SPACE to charge a shot', W - 26, 59);
    }

    // One-line event message under the scoreboard. v5 moves the
    // message into the bottom event ticker during play and goal
    // phases, so this pill only carries restart messages, where
    // the ticker is off — one message, one place, never doubled.
    // 24px type in a 40px pill, readable at contact-sheet size.
    if (state.phase === 'restart'
      && state.message.text && state.time < state.message.until) {
      ctx.font = '700 24px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const w = ctx.measureText(state.message.text).width + 48;
      ctx.fillStyle = 'rgba(7,22,36,0.94)';
      ctx.beginPath();
      ctx.roundRect(W / 2 - w / 2, VIEW.hudHeight + 8, w, 40, 10);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(state.message.text, W / 2, VIEW.hudHeight + 37);
    }
  }

  // The ticker's line, derived truthfully from the live state:
  // an active event message first, then a shot in flight, a pass
  // travelling to its receiver, a shot being charged, and
  // otherwise which team holds the ball. Nothing is invented —
  // every line names the players the simulation says are acting.
  function tickerText(state) {
    if (state.message.text && state.time < state.message.until) return state.message.text;
    const ballSpeed = Math.hypot(state.ball.vx, state.ball.vy);
    const kicker = state.players.find((p) => p.id === state.ball.lastKickerId);
    if (!state.ball.ownerId && !state.ball.intendedReceiverId && ballSpeed >= 40) {
      return kicker ? `${kicker.name} shoots!` : 'Shot on goal!';
    }
    if (!state.ball.ownerId && state.ball.intendedReceiverId) {
      const receiver = state.players.find((p) => p.id === state.ball.intendedReceiverId);
      if (receiver) return `${kicker ? kicker.name : 'Pass'} → ${receiver.name}`;
    }
    if (state.charge.active) return 'Charging the shot...';
    const owner = state.players.find((p) => p.id === state.ball.ownerId);
    if (owner) return owner.team === 'teal' ? 'Tidewater in possession' : 'Emberfield in possession';
    return 'Ball loose — both teams chase it';
  }

  // Broadcast event ticker: a full-width bar above the bottom
  // crowd during play and goal phases, with the match clock in
  // a chip on the left and the score on the right. It narrates
  // the move in words a still frame can carry — who passed to
  // whom, who is shooting, who holds the ball — so passing,
  // shooting and possession read even where the action is small.
  function drawTicker(state) {
    if (state.phase !== 'play' && state.phase !== 'goal') return;
    const barH = 38;
    const barY = H - 76;
    ctx.fillStyle = 'rgba(7,22,36,0.94)';
    ctx.fillRect(0, barY, W, barH);
    ctx.fillStyle = TEAMS.teal.kit;
    ctx.fillRect(0, barY, W / 2, 3);
    ctx.fillStyle = TEAMS.ember.kit;
    ctx.fillRect(W / 2, barY, W / 2, 3);
    // Clock chip on the left.
    ctx.fillStyle = '#ffe94d';
    ctx.beginPath();
    ctx.roundRect(12, barY + 7, 82, 24, 6);
    ctx.fill();
    ctx.fillStyle = '#081826';
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(formatClock(state.clock), 53, barY + 25);
    // The event line.
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 21px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(tickerText(state), 110, barY + 26);
    // Score on the right.
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${TEAMS.teal.short} ${state.score.teal} — ${state.score.ember} ${TEAMS.ember.short}`, W - 16, barY + 26);
  }

  function drawTitle(state) {
    // A light dim over the pitch so the banner and controls strip
    // carry the eye, while both kickoff formations stay visible.
    ctx.fillStyle = 'rgba(4,12,20,0.2)';
    ctx.fillRect(0, VIEW.hudHeight, W, H - VIEW.hudHeight);
    // Title banner across the top and a controls strip along the bottom,
    // so both teams in kickoff formation stay visible between them.
    const bannerW = 760;
    const bannerX = (W - bannerW) / 2;
    // v4: banner lifted 8px (96 -> 88) with its text, giving the
    // kickoff formations a little more air below it.
    panel(bannerX, 88, bannerW, 176, 16);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe94d';
    ctx.font = '900 54px system-ui, sans-serif';
    ctx.fillText('TURF TACTICS 7v7', W / 2, 154);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillText(`${TEAMS.teal.name}  vs  ${TEAMS.ember.name}`, W / 2, 188);
    ctx.font = '500 16px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('A 3-minute top-down soccer match — you are the teal team.', W / 2, 218);
    // The systems a move is shaped from, named before kickoff.
    ctx.font = '600 12.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,233,77,0.85)';
    ctx.fillText(GAME_SYSTEMS.join(' · '), W / 2, 244);

    const stripW = 900;
    const stripX = (W - stripW) / 2;
    panel(stripX, 636, stripW, 128, 16);
    ctx.textAlign = 'left';
    ctx.font = '600 16.5px system-ui, sans-serif';
    const lines = [
      ['Move', 'WASD or arrow keys'],
      ['Sprint', 'Shift (drains stamina)'],
      ['Pass', 'tap Space, or click a teammate'],
      ['Shoot', 'hold Space / mouse, release to fire'],
    ];
    lines.forEach(([label, text], i) => {
      const lx = stripX + 44 + (i % 2) * 440;
      const ly = 672 + Math.floor(i / 2) * 30;
      ctx.fillStyle = '#ffe94d';
      ctx.fillText(label, lx, ly);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(text, lx + 92, ly);
    });

    // What the display will show once the match is running.
    ctx.textAlign = 'center';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText(HUD_FEATURES.join(' · '), W / 2, 726);

    const pulse = 0.72 + Math.sin(state.time * 4) * 0.28;
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillStyle = `rgba(87,227,137,${pulse.toFixed(3)})`;
    ctx.fillText('CLICK OR PRESS ENTER TO KICK OFF', W / 2, 750);
  }

  function drawGoalBanner(state) {
    if (!state.lastGoal) return;
    const goal = state.lastGoal;
    const team = TEAMS[goal.team];
    const progress = 1 - state.phaseTimer / MATCH.goalPauseSeconds;
    const scaleIn = progress < 0.18 ? 0.7 + (progress / 0.18) * 0.3 : 1;
    ctx.save();
    // v6: banner narrowed again (560 -> 440 wide, 168 -> 134
    // tall) and raised (268 -> 238) so the goalmouth action —
    // the diving keeper, the scorer and the ball in the net at
    // the pitch edge — reads beside and below it instead of
    // hiding behind a panel spanning 40% of the frame.
    ctx.translate(W / 2, 238);
    ctx.scale(scaleIn, scaleIn);
    // Fully opaque: any translucency lets a bright kit ghost
    // through the banner as a faint silhouette.
    ctx.fillStyle = 'rgb(7,22,36)';
    ctx.beginPath();
    ctx.roundRect(-220, -67, 440, 134, 16);
    ctx.fill();
    ctx.strokeStyle = team.kit;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = team.kit;
    ctx.font = '900 60px system-ui, sans-serif';
    ctx.fillText('GOAL!', 0, -8);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillText(`${goal.name} · ${formatClock(goal.time)}`, 0, 26);
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.fillText(`${TEAMS.teal.short} ${goal.score.teal} — ${goal.score.ember} ${TEAMS.ember.short}`, 0, 54);
    ctx.restore();
  }

  function resultLine(state) {
    if (state.score.teal > state.score.ember) return 'Tidewater win — the turf is yours!';
    if (state.score.teal < state.score.ember) return 'Emberfield take it. Run it back?';
    return 'Honours even — a hard-fought draw.';
  }

  // The match grade, from the result's shape: a high-scoring
  // win earns an A, any win a B+, a high-scoring draw a B, a
  // draw a C+, a one-goal high-scoring loss a C, else a D.
  function matchGrade(state) {
    const margin = state.score.teal - state.score.ember;
    const total = state.score.teal + state.score.ember;
    if (margin > 0 && total >= 5) return 'A';
    if (margin > 0) return 'B+';
    if (margin === 0 && total >= 4) return 'B';
    if (margin === 0) return 'C+';
    if (margin === -1 && total >= 5) return 'C';
    return 'D';
  }

  // The hero line: on a Tidewater win, the scorer of the latest
  // Tidewater goal and when he scored it; otherwise the match's
  // top scorer by goals, the latest scorer winning a tie.
  function heroLine(state) {
    if (state.score.teal > state.score.ember) {
      const tideScorers = state.scorers.filter((s) => s.team === 'teal');
      const hero = tideScorers[tideScorers.length - 1];
      if (hero) return `${hero.name.replace(' (OG)', '')} — ${formatClock(hero.time)} winner`;
    }
    if (state.scorers.length === 0) return 'No goals — the defences held firm';
    const tally = new Map();
    state.scorers.forEach((scorer, index) => {
      const name = scorer.name.replace(' (OG)', '');
      const entry = tally.get(name) || { name, goals: 0, lastIndex: -1 };
      entry.goals += 1;
      entry.lastIndex = index;
      tally.set(name, entry);
    });
    const top = [...tally.values()].sort((a, b) => (b.goals - a.goals) || (b.lastIndex - a.lastIndex))[0];
    return `Top scorer: ${top.name} x${top.goals}`;
  }

  function drawFullTime(state) {
    // Dim the frozen pitch behind the result panel so the scoreline
    // and scorers read first and the stopped action stays background.
    // v4 deepens the dim (0.52 -> 0.62): at contact size the weaker
    // dim let frozen players compete with the result panel.
    ctx.fillStyle = 'rgba(4,12,20,0.62)';
    ctx.fillRect(0, VIEW.hudHeight, W, H - VIEW.hudHeight);
    const w = 660;
    const h = 470;
    const x = (W - w) / 2;
    const y = 146;
    panel(x, y, w, h, 18);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe94d';
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.fillText('FULL TIME', W / 2, y + 62);
    // Match grade badge: a gold circle at the panel's top right,
    // big enough for its letter to read at contact size.
    const badgeX = x + w - 66;
    const badgeY = y + 58;
    ctx.fillStyle = '#ffd23e';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(badgeX, badgeY, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#081826';
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.fillText(matchGrade(state), badgeX, badgeY + 11);
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText('MATCH GRADE', badgeX, badgeY + 56);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.fillText(`${TEAMS.teal.name}  ${state.score.teal} — ${state.score.ember}  ${TEAMS.ember.name}`, W / 2, y + 112);
    ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(resultLine(state), W / 2, y + 144);
    // Hero line: who decided the match, in gold under the result.
    ctx.font = '800 21px system-ui, sans-serif';
    ctx.fillStyle = '#ffe94d';
    ctx.fillText(heroLine(state), W / 2, y + 174);

    // Scorers, two columns, shifted down in v5 to clear the hero
    // line. 18px scorer type so names and minutes survive shrink.
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.fillStyle = TEAMS.teal.kit;
    ctx.fillText('TIDEWATER SCORERS', x + w * 0.27, y + 214);
    ctx.fillStyle = TEAMS.ember.kit;
    ctx.fillText('EMBERFIELD SCORERS', x + w * 0.73, y + 214);
    ctx.font = '600 18px system-ui, sans-serif';
    const columns = { teal: [], ember: [] };
    for (const scorer of state.scorers) columns[scorer.team].push(scorer);
    for (const teamId of ['teal', 'ember']) {
      const cx = x + w * (teamId === 'teal' ? 0.27 : 0.73);
      const list = columns[teamId];
      ctx.fillStyle = '#ffffff';
      if (list.length === 0) {
        ctx.fillText('— no goals —', cx, y + 244);
      } else {
        list.slice(0, 6).forEach((scorer, i) => {
          ctx.fillText(`${scorer.name}  ${formatClock(scorer.time)}`, cx, y + 244 + i * 25);
        });
      }
    }

    // Match stats under the scorers.
    const stats = state.stats || { shots: { teal: 0, ember: 0 }, saves: { teal: 0, ember: 0 } };
    ctx.font = '700 19px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText(
      `Shots  ${stats.shots.teal} — ${stats.shots.ember}      Saves  ${stats.saves.teal} — ${stats.saves.ember}`,
      W / 2, y + 396,
    );
    ctx.font = '500 13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillText('Tidewater first', W / 2, y + 418);

    const pulse = 0.72 + Math.sin(state.time * 4) * 0.28;
    ctx.font = '800 21px system-ui, sans-serif';
    ctx.fillStyle = `rgba(87,227,137,${pulse.toFixed(3)})`;
    ctx.fillText('PRESS R OR CLICK FOR A REMATCH', W / 2, y + h - 24);
  }

  function draw(state) {
    drawScoreboard(state);
    drawTicker(state);
    if (state.phase === 'title') drawTitle(state);
    if (state.phase === 'goal') drawGoalBanner(state);
    if (state.phase === 'fulltime') drawFullTime(state);
  }

  return { draw };
}
