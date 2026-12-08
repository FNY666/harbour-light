// The pitch, the two clubs, and every number the game plays by, in one place.
// Nothing here changes while a match runs: the feel of the game is set here and read from here.
//
// The pitch is measured in metres: 84 by 47, the size of a real five-a-side ground.

export const PITCH = {
  width: 84,
  height: 47,
  // The strip of ground beyond the touchlines the players may run on.
  margin: 4,
  // The goal: a mouth on the goal line, a net box behind it, and a bar across the top.
  goalWidth: 6.4,
  goalDepth: 5.4,
  goalHeight: 5.2,
  penaltyWidth: 30,
  penaltyDepth: 11.5,
  sixWidth: 13,
  sixDepth: 4.4,
  penaltySpot: 8,
  centreRadius: 7.2,
  cornerRadius: 1,
  lineWidth: 0.28,
};

export const BALL = {
  radius: 0.72,
  gravity: 30,
  restitution: 0.58,
  groundDrag: 0.55,
  airDrag: 0.14,
  maxSpeed: 40,
  minBounceSpeed: 4.5,
};

export const PLAYER = {
  radius: 1.25,
  walkSpeed: 6.2,
  runSpeed: 8.8,
  sprintSpeed: 12.4,
  // Stamina: a full bar, how fast it empties while sprinting and how fast it fills back.
  staminaMax: 1,
  staminaDrain: 0.085,
  staminaRecover: 0.135,
  // Under this much stamina a player cannot sprint at all.
  tiredBelow: 0.16,
  accel: 46,
  friction: 7.2,
  controlRadius: 1.75,
  // A keeper's hands reach further than a boot.
  keeperReach: 2.2,
  tackleRadius: 2.2,
  tackleCooldown: 0.75,
  // How long before anybody may make another challenge.
  challengeCooldown: 1.1,
  tackleWindow: 0.34,
  // A player may not touch the ball again the instant after letting it go.
  touchCooldown: 0.16,
};

export const KICK = {
  passSpeedMin: 8,
  passSpeedMax: 26,
  passLead: 0.28,
  passLiftFar: 3.6,
  shotSpeedMin: 17,
  shotSpeedMax: 38,
  shotLiftMin: 1.1,
  shotLiftMax: 11,
  // A shot that is charged all the way goes a long way.
  chargeTime: 0.85,
  clearSpeed: 23,
};

// The penalty shootout: the tie-break when the match ends level. The taker stands eleven
// metres out, the keeper on the line, and the crowd counts each kick.
export const SHOOTOUT = {
  // How far from the goal the taker stands.
  spot: 11,
  // How far the taker may aim: the width of the goal and a little beyond each post.
  aimWidth: 7.32,
  // How long the taker has to strike the ball.
  takeTime: 6,
  // How long the computer waits before it takes its kick: the run-up, and no more.
  computerTake: 1.6,
  // How long the kicker and the keeper have to run at the ball.
  runTime: 1.6,
  // How long the ball has to reach the goal line before it is a miss.
  reachTime: 2.6,
  // How far the keeper's hands reach, and how high they can get.
  reach: 2.1,
  reachHigh: 2.2,
  // How long the crowd has to celebrate a goal before the next kick.
  celebration: 2.2,
  // The chances each side is given.
  kicks: 5,
};

export const MATCH = {
  // Three minutes on the clock: long enough for a match, short enough to replay.
  durationSec: 180,
  kickoffDelay: 1.1,
  goalCelebration: 3.4,
  // The two clubs. The keeper kit is given separately: the keeper never wears the outfield shirt.
  home: {
    id: 'home',
    name: 'Kestrel FC',
    short: 'KST',
    // The home side attacks towards the right-hand goal in the first half, and towards the
    // left-hand goal in the second: the sides change ends at half-time.
    attackRight: true,
    kit: { shirt: '#f4f6fa', trim: '#d12b3c', shorts: '#d12b3c', socks: '#d12b3c', number: '#20242e' },
    keeperKit: { shirt: '#25a06b', trim: '#0d5a3a', shorts: '#0d5a3a', socks: '#0d5a3a', number: '#f4f6fa' },
  },
  away: {
    id: 'away',
    name: 'Marlin FC',
    short: 'MRN',
    attackRight: false,
    kit: { shirt: '#1b2d66', trim: '#54d6ee', shorts: '#111d47', socks: '#54d6ee', number: '#eaf6fb' },
    keeperKit: { shirt: '#e8a92b', trim: '#6d4c07', shorts: '#6d4c07', socks: '#6d4c07', number: '#241a02' },
  },
};

/**
 * Which way a side is attacking: right or left. The home side attacks to the right in the
 * first half; at half-time the sides change ends, so it attacks to the left in the second.
 * Every part of the game asks this question, so they all get the same answer.
 */
export function attacksRight(state, team) {
  const base = team === 'home' ? MATCH.home.attackRight : MATCH.away.attackRight;
  return state.half === 2 ? !base : base;
}

/** The x of the goal a side is attacking. */
export function targetGoalX(state, team) {
  return attacksRight(state, team) ? PITCH.width : 0;
}

/** The side that is attacking the goal standing at `goalX`. */
export function teamAttackingGoal(state, goalX) {
  return targetGoalX(state, 'home') === goalX ? 'home' : 'away';
}

// The squads: a keeper, two defenders, a midfielder and a striker, five a side.
export const SQUAD = {
  home: [
    { num: 1, name: 'Voss', role: 'keeper' },
    { num: 4, name: 'Okafor', role: 'defender' },
    { num: 5, name: 'Ferreira', role: 'defender' },
    { num: 8, name: 'Lindqvist', role: 'midfield' },
    { num: 10, name: 'Reyes', role: 'forward' },
  ],
  away: [
    { num: 1, name: 'Kaleta', role: 'keeper' },
    { num: 3, name: 'Duarte', role: 'defender' },
    { num: 6, name: 'Nakamura', role: 'defender' },
    { num: 8, name: 'Solberg', role: 'midfield' },
    { num: 9, name: 'Adeyemi', role: 'forward' },
  ],
};

// Where each player stands when the ball is in the middle: the shape of a five-a-side side.
export const FORMATION = {
  home: [
    { x: 4.5, y: 23.5, role: 'keeper' },
    { x: 24, y: 9, role: 'defender' },
    { x: 26, y: 38, role: 'defender' },
    { x: 38, y: 23.5, role: 'midfield' },
    { x: 50, y: 23.5, role: 'forward' },
  ],
  away: [
    { x: 79.5, y: 23.5, role: 'keeper' },
    { x: 60, y: 9, role: 'defender' },
    { x: 58, y: 38, role: 'defender' },
    { x: 46, y: 23.5, role: 'midfield' },
    { x: 34, y: 23.5, role: 'forward' },
  ],
};

// The floodlit harbour ground the match is played in: the palette every drawing takes.
export const GROUND = {
  turfA: '#1f6b39',
  turfB: '#256f3c',
  turfEdge: '#175030',
  line: 'rgba(244,250,242,0.92)',
  night: '#0a1420',
  stand: '#101f30',
  crowdA: '#2c4a68',
  crowdB: '#3d6a8f',
  floodlight: 'rgba(190,225,255,0.10)',
  net: 'rgba(232,244,255,0.55)',
  post: '#f3f7fb',
};
