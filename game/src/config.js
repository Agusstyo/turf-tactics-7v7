// Turf Tactics 7v7 — every tuning constant lives in this one file.

export const PITCH = {
  width: 105,          // touchline to touchline is `height`; goal to goal is `width`
  height: 68,
  goalHalfWidth: 3.66, // half the distance between the posts
  boxDepth: 14,        // penalty box depth from each goal line
  boxHalfWidth: 15,    // penalty box half width
  penaltySpot: 9,      // distance of the penalty spot from the goal line
  centreRadius: 9.15,
};

export const MATCH = {
  durationSeconds: 180,   // a 3:00 match clock, counting up
  goalPauseSeconds: 2.4,  // celebration pause after a goal
  restartPauseSeconds: 0.9,
  fixedStep: 1 / 60,
};

export const TEAMS = {
  teal: {
    id: 'teal',
    name: 'Tidewater',
    short: 'TIDE',
    kit: '#0fb5a8',
    kitDark: '#067a71',
    trim: '#e8fffc',
    attackDirection: 1, // Tidewater attacks the right-hand goal
    players: [
      { role: 'GK', name: 'Bimo', home: [-49.5, 0] },
      { role: 'DF', name: 'Dimas', home: [-38, -11] },
      { role: 'DF', name: 'Galih', home: [-38, 11] },
      { role: 'MF', name: 'Rafi', home: [-22, -15] },
      { role: 'MF', name: 'Nanda', home: [-22, 15] },
      { role: 'FW', name: 'Fajar', home: [-9, -8] },
      { role: 'FW', name: 'Yoga', home: [-9, 8] },
    ],
  },
  ember: {
    id: 'ember',
    name: 'Emberfield',
    short: 'EMB',
    kit: '#f2622e',
    kitDark: '#b83f14',
    trim: '#fff3e8',
    attackDirection: -1, // Emberfield attacks the left-hand goal
    players: [
      { role: 'GK', name: 'Seno', home: [49.5, 0] },
      { role: 'DF', name: 'Bara', home: [38, 11] },
      { role: 'DF', name: 'Cakra', home: [38, -11] },
      { role: 'MF', name: 'Deni', home: [22, 15] },
      { role: 'MF', name: 'Eko', home: [22, -15] },
      { role: 'FW', name: 'Fikri', home: [9, 8] },
      { role: 'FW', name: 'Galang', home: [9, -8] },
    ],
  },
};

export const GK_KIT = '#ffd23e';

// The systems a match is built from, in the order a move develops:
// teams hold a formation shape, press the carrier, open passing
// lanes, charge shots, spend stamina on sprints, and keepers dive
// and save — all inside seeded, deterministic 3-minute matches.
// The title screen lists these so a player knows what to shape.
export const GAME_SYSTEMS = [
  'formation shape',
  'pressing',
  'passing lanes',
  'charged shots',
  'stamina sprints',
  'keeper dives and saves',
  'seeded deterministic matches',
];

export const PHYSICS = {
  playerRadius: 0.95,
  ballRadius: 0.38,
  ballFrictionPerSecond: 0.85, // exponential velocity decay
  dribbleOffset: 1.05,         // how far ahead of the carrier the ball sits
  pickupRadius: 1.25,
  pickupMaxBallSpeed: 30,
  receiverMaxBallSpeed: 40,
  postRadius: 0.45,
};

export const SPEEDS = {
  playerBase: 12.6,
  playerSprint: 18.4,
  carrier: 12.4,
  press: 13.2,
  chase: 13.8,
  goalkeeper: 15.5,
  supportRun: 12.2,
};

export const STAMINA = {
  max: 100,
  drainPerSecond: 34,
  refillPerSecond: 16,
  refillDelaySeconds: 0.6,
};

export const KICKS = {
  passSpeedPerUnit: 1.55,
  passMinSpeed: 15,
  passMaxSpeed: 36,
  shotBaseSpeed: 40,
  shotChargeSpeed: 30,     // extra speed at full charge
  shotChargeSeconds: 0.85, // hold time to reach full charge
  tapSeconds: 0.22,        // a release quicker than this is a pass, not a shot
  shotSpreadRadians: 0.02,
};

export const AI_TUNING = {
  decisionSeconds: 0.28,      // how often AI carriers re-decide
  shootRange: 30,             // AI shoots inside this distance to goal
  pressuredRadius: 3.6,       // an opponent this close makes a carrier pass
  stealRatePerSecond: 1.3,    // tackle success rate while in range
  stealRadius: 1.7,           // must exceed the player separation distance
  stealCooldownSeconds: 0.7,
  shapeShiftWithBall: 0.24,   // team shape slides with the ball's x
  attackPush: 7,              // forwards push this far up when their team has it
  defendDrop: 4,              // lines drop this far when defending
  keeperSaveRadius: 1.85,
  keeperTrackClamp: 4.8,      // keeper follows ball y only within this band
};

export const VIEW = {
  canvasWidth: 1280,
  canvasHeight: 800,
  hudHeight: 66,
  pitchMarginX: 56,
  pitchTop: 82,
  pitchBottomPad: 18,
};

// Drawing-only sizes. These never feed the simulation: PHYSICS keeps
// its own radii for collisions and pickups, while the renderer draws
// players and the ball larger than life so kits, facing wedges and
// the ball trail stay readable when a screenshot is shrunk to
// contact-sheet size. v4 sizes these for a 300px-wide contact sheet
// (roughly 23% scale): bodies, ball and name labels must survive
// that shrink, so the drawn ball and bodies step up again.
export const VISUAL = {
  playerRadius: 2.15,  // metres, drawn body radius (PHYSICS.playerRadius is 0.95)
  ballRadiusPx: 16,    // canvas pixels, drawn ball radius
  labelFontPx: 18,     // name-label font size over the carrier / controlled player
};
