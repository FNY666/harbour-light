// The players: ten of them, five a side. Each has a role, a place on the pitch, legs that
// tire and a way of deciding what to do next.

import { PLAYER, PITCH, attacksRight } from './config.js';
import { clamp, dist } from './geometry.js';

export function createPlayer(team, index, spec, role) {
  return {
    team,
    index,
    num: spec.num,
    name: spec.name,
    role: role.role,
    homeX: role.x,
    homeY: role.y,
    x: role.x,
    y: role.y,
    vx: 0,
    vy: 0,
    // Which way the player is facing, in degrees, 0 pointing up the screen. The home side
    // faces right at the start, and the away side faces left.
    facing: team === 'home' ? 90 : -90,
    // How fast the player is running right now, and how hard they are trying.
    speed: 0,
    sprinting: false,
    stamina: PLAYER.staminaMax,
    // The cooldown on a tackle and on touching the ball again.
    tackleTimer: 0,
    touchTimer: 0,
    // How long before this player takes another shot.
    shotCooldown: 0,
    // The player's own aim, set by the controller or by the AI.
    aim: { x: 0, y: 0 },
    // The chosen action for this tick: 'move', 'pass', 'shoot', 'clear' or 'hold'.
    action: 'hold',
    // How long the player has been doing what they are doing, so the AI can commit. The
    // three decisions are counted apart, so that thinking about a shot does not stop the
    // player thinking about a pass.
    intent: 0,
    shotIntent: 0,
    passIntent: 0,
    clearIntent: 0,
    // The last thing the commentator said about this player.
    note: '',
    // A short burst of speed the player gives when the ball is theirs.
    burst: 0,
  };
}

/** Put every player back on their own patch of grass. */
export function resetPlayers(players) {
  for (const p of players) {
    p.x = p.homeX;
    p.y = p.homeY;
    p.vx = 0;
    p.vy = 0;
    p.facing = p.team === 'home' ? 90 : -90;
    p.speed = 0;
    p.sprinting = false;
    p.stamina = PLAYER.staminaMax;
    p.tackleTimer = 0;
    p.touchTimer = 0;
    p.shotCooldown = 0;
    p.action = 'hold';
    p.intent = 0;
    p.shotIntent = 0;
    p.passIntent = 0;
    p.clearIntent = 0;
    p.burst = 0;
  }
}

/**
 * A player's legs: an input is a direction and whether they want to sprint. The player moves
 * towards that direction, their stamina pays for the sprint, and they slow down when they stop.
 */
export function stepPlayer(p, dt, input) {
  p.tackleTimer = Math.max(0, p.tackleTimer - dt);
  p.touchTimer = Math.max(0, p.touchTimer - dt);
  p.shotCooldown = Math.max(0, p.shotCooldown - dt);
  p.burst = Math.max(0, p.burst - dt);

  const wants = input ? input.x !== 0 || input.y !== 0 : false;
  const canSprint = input ? input.sprint && p.stamina > PLAYER.tiredBelow : false;
  p.sprinting = canSprint && wants;

  if (p.sprinting) {
    p.stamina = clamp(p.stamina - PLAYER.staminaDrain * dt, 0, PLAYER.staminaMax);
  } else {
    p.stamina = clamp(p.stamina + PLAYER.staminaRecover * dt * (wants ? 0.7 : 1.15), 0, PLAYER.staminaMax);
  }

  let maxSpeed = PLAYER.walkSpeed;
  if (p.sprinting) maxSpeed = PLAYER.sprintSpeed;
  else if (p.stamina > 0.55) maxSpeed = PLAYER.runSpeed;
  // A tiring player slows down, and the effect grows the emptier the bar is.
  maxSpeed *= 0.68 + 0.32 * p.stamina;

  const len = Math.hypot(input ? input.x : 0, input ? input.y : 0);
  const targetVx = len > 0.01 ? (input.x / len) * maxSpeed : 0;
  const targetVy = len > 0.01 ? (input.y / len) * maxSpeed : 0;

  const accel = wants ? PLAYER.accel : PLAYER.friction;
  p.vx += (targetVx - p.vx) * Math.min(1, accel * dt * 0.25);
  p.vy += (targetVy - p.vy) * Math.min(1, accel * dt * 0.25);

  p.x += p.vx * dt;
  p.y += p.vy * dt;

  p.speed = Math.hypot(p.vx, p.vy);
  if (p.speed > 0.4) {
    const target = (Math.atan2(p.vx, -p.vy) * 180) / Math.PI;
    p.facing = turnToward(p.facing, target, dt * 12);
  }

  // The players stay on the ground the game allows: the pitch plus a strip of run-off.
  const minX = -PITCH.margin + PLAYER.radius;
  const maxX = PITCH.width + PITCH.margin - PLAYER.radius;
  const minY = -PITCH.margin + PLAYER.radius;
  const maxY = PITCH.height + PITCH.margin - PLAYER.radius;
  if (p.x < minX) { p.x = minX; p.vx = 0; }
  if (p.x > maxX) { p.x = maxX; p.vx = 0; }
  if (p.y < minY) { p.y = minY; p.vy = 0; }
  if (p.y > maxY) { p.y = maxY; p.vy = 0; }
}

/** Turn a heading towards another one, at most `maxTurn` degrees a second. */
export function turnToward(from, to, maxTurn) {
  let d = ((to - from + 540) % 360) - 180;
  if (d > maxTurn) d = maxTurn;
  if (d < -maxTurn) d = -maxTurn;
  return from + d;
}

/**
 * Where a player should be when their team is not in possession: a spot on the pitch that
 * shifts with the ball, so the shape of the side moves with the game.
 */
export function shapeSpot(p, ball, state) {
  const right = state ? attacksRight(state, p.team) : p.team === 'home';
  // Which way up the pitch this side is going. The push is always towards the goal the
  // side is attacking, and the side that goes further up the pitch when the ball is in
  // the attacking half.
  const dir = right ? 1 : -1;
  const ahead = dir * (ball.x - PITCH.width / 2);
  const push = clamp(ahead * 0.26, -12, 14);

  const shift = dir * push;
  let x = p.homeX + shift;
  let y = p.homeY;

  if (p.role === 'keeper') {
    // The keeper stands in front of the goal they are defending, which is the goal at the
    // end of the pitch their side is *not* attacking, and follows the ball across it.
    const ownGoalX = right ? 0 : PITCH.width;
    const inward = right ? 1 : -1;
    x = ownGoalX + inward * 2.6;
    y = clamp(PITCH.height / 2 + (ball.y - PITCH.height / 2) * 0.55, 6, PITCH.height - 6);
    return { x, y };
  }

  // The midfield and the forwards drift towards the ball's side of the pitch.
  const sidePull = (ball.y - PITCH.height / 2) * (p.role === 'forward' ? 0.38 : 0.3);
  y = clamp(p.homeY + sidePull, 2.5, PITCH.height - 2.5);
  x = clamp(x, 3, PITCH.width - 3);
  return { x, y };
}

/** How close this player is to the ball, in metres. */
export function playerBallDistance(p, ball) {
  return dist(p.x, p.y, ball.x, ball.y);
}

/** The player nearest the ball on a team, or null. */
export function nearestToBall(players, team, ball) {
  let best = null;
  let bestDist = Infinity;
  for (const p of players) {
    if (p.team !== team) continue;
    const d = playerBallDistance(p, ball);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

/** Every player on a team, in order of how far they are from the ball. */
export function byDistanceToBall(players, team, ball) {
  return players
    .filter((p) => p.team === team)
    .sort((a, b) => playerBallDistance(a, ball) - playerBallDistance(b, ball));
}
