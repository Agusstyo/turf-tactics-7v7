// Seeded replay verification for Turf Tactics 7v7.
//
// Plays full 3-minute matches with the autopilot driving Tidewater for
// seeds 1..5 and asserts that every match reaches full time, that goals
// happen, and that re-running seed 3 reproduces the identical final
// score and scorer list (determinism).

import { MATCH } from './game/src/config.js';
import { createMatch, startMatch, stepMatch, formatClock } from './game/src/match.js';
import { autopilotInput } from './game/src/ai.js';

function playMatch(seed) {
  const state = createMatch(seed);
  startMatch(state);
  const maxSteps = Math.ceil((MATCH.durationSeconds + 30) / MATCH.fixedStep);
  for (let i = 0; i < maxSteps && state.phase !== 'fulltime'; i += 1) {
    stepMatch(state, autopilotInput(state, MATCH.fixedStep), MATCH.fixedStep);
  }
  return state;
}

function summarize(state) {
  return {
    phase: state.phase,
    clock: formatClock(state.clock),
    score: { ...state.score },
    scorers: state.scorers.map((s) => `${s.name} (${s.team}) ${formatClock(s.time)}`),
  };
}

let failures = 0;
let totalGoals = 0;
const results = {};

for (const seed of [1, 2, 3, 4, 5]) {
  const state = playMatch(seed);
  const summary = summarize(state);
  results[seed] = summary;
  totalGoals += state.score.teal + state.score.ember;
  console.log(`seed ${seed}: ${summary.phase} at ${summary.clock}, TIDE ${summary.score.teal} — ${summary.score.ember} EMB`);
  console.log(`  scorers: ${summary.scorers.length ? summary.scorers.join('; ') : '(none)'}`);
  console.log(`  shots ${state.stats.shots.teal}—${state.stats.shots.ember}, saves ${state.stats.saves.teal}—${state.stats.saves.ember}`);
  if (summary.phase !== 'fulltime') {
    console.log(`  FAIL: seed ${seed} did not reach full time`);
    failures += 1;
  }
}

if (totalGoals === 0) {
  console.log('FAIL: no goals across seeds 1..5');
  failures += 1;
}

// Determinism: seed 3 twice must be identical.
const rerun = summarize(playMatch(3));
const sameScore = rerun.score.teal === results[3].score.teal && rerun.score.ember === results[3].score.ember;
const sameScorers = JSON.stringify(rerun.scorers) === JSON.stringify(results[3].scorers);
console.log(`determinism: seed 3 rerun TIDE ${rerun.score.teal} — ${rerun.score.ember} EMB, scorers identical: ${sameScorers}`);
if (!sameScore || !sameScorers) {
  console.log('FAIL: seed 3 rerun diverged');
  failures += 1;
}

if (failures > 0) {
  console.log(`verify-match: ${failures} failure(s)`);
  process.exit(1);
}
console.log(`verify-match: all checks passed (${totalGoals} goals across seeds 1..5)`);
