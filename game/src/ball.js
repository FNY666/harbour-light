// The ball: a sphere that rolls, bounces and rises. Every touch of it is a physical event the
// commentary and the crowd hear about, so the ball also carries a little history.

import { BALL } from './config.js';
import { clamp, dist } from './geometry.js';

export function createBall(x, y) {
  return {
    x,
    y,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    spin: 0,
    // The last touch: which side touched it, and how hard.
    lastTouch: null,
    lastTouchTeam: null,
    // The trail the ball leaves when it is moving fast, for the drawing.
    trail: [],
    // A short counter the crowd reacts to.
    heat: 0,
  };
}

export function resetBall(ball, x, y) {
  ball.x = x;
  ball.y = y;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.spin = 0;
  ball.lastTouch = null;
  ball.lastTouchTeam = null;
  ball.trail.length = 0;
  ball.heat = 0;
}

/** How fast the ball is travelling, on the ground plane. */
export function ballSpeed(ball) {
  return Math.hypot(ball.vx, ball.vy);
}

/**
 * The ball's own step: gravity pulls it down, the ground pushes it back up, and the ground
 * takes the pace out of it a little at a time.
 */
export function stepBall(ball, dt) {
  if (ball.z > 0 || ball.vz > 0) {
    ball.vz -= BALL.gravity * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      // A ball that lands softly stops dead; one that lands hard bounces.
      if (ball.vz < -BALL.minBounceSpeed) {
        ball.vz = -ball.vz * BALL.restitution;
        ball.heat = Math.max(ball.heat, Math.abs(ball.vz));
      } else {
        ball.vz = 0;
      }
    }
  } else {
    ball.z = 0;
    // Rolling friction.
    const drag = Math.exp(-BALL.groundDrag * dt);
    ball.vx *= drag;
    ball.vy *= drag;
    if (Math.abs(ball.vx) < 0.02) ball.vx = 0;
    if (Math.abs(ball.vy) < 0.02) ball.vy = 0;
  }

  const airDrag = Math.exp(-BALL.airDrag * dt);
  ball.vx *= airDrag;
  ball.vy *= airDrag;

  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > BALL.maxSpeed) {
    const k = BALL.maxSpeed / speed;
    ball.vx *= k;
    ball.vy *= k;
  }

  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.spin += speed * dt * 9;

  ball.heat = Math.max(0, ball.heat - dt * 2.4);

  // The trail: a short tail the drawing uses to show the ball at speed.
  ball.trail.push({ x: ball.x, y: ball.y, z: ball.z });
  if (ball.trail.length > 14) ball.trail.shift();
}

/** A touch of the ball by a player: it sets the pace and direction and remembers who did it. */
export function kickBall(ball, dirX, dirY, speed, lift, player) {
  const len = Math.hypot(dirX, dirY) || 1;
  ball.vx = (dirX / len) * speed;
  ball.vy = (dirY / len) * speed;
  ball.vz = lift;
  if (ball.z <= 0.001) ball.z = 0.02;
  ball.lastTouch = player;
  ball.lastTouchTeam = player ? player.team : null;
  ball.heat = Math.max(ball.heat, speed / 22);
}

/** True when the ball is near the given point on the ground. */
export function ballNear(ball, x, y, radius) {
  return dist(ball.x, ball.y, x, y) <= radius;
}

/** The ball's height above the ground, clamped for drawing. */
export function ballHeight(ball) {
  return clamp(ball.z, 0, 30);
}
