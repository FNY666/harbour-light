// The brains. Every player on the computer has one: it decides where to run and what to do
// with the ball when the ball is theirs. The human player is driven by the keyboard instead,
// but the same vocabulary of actions is used for both.

import { KICK, PITCH, PLAYER } from './config.js';
import { clamp, dist, pointSegment } from './geometry.js';
import { byDistanceToBall, shapeSpot } from './players.js';

export const AI = {
  // How far a player looks for a teammate to pass to.
  passRange: 20,
  // The distance a pass has to travel to count as safe.
  passSafe: 13,
  // The range of the shot.
  shootRange: 24,
  // How close to the goal a player must be before a shot is worth it.
  shootGoodAngle: 0.55,
  // How long a decision is held before it is taken again.
  rethink: 0.22,
  // How much a player's judgement wobbles, so the same team does not play the same way twice.
  wobble: 0.22,
};

/**
 * The whole team's mind for one tick. It returns the input each computer player should act on.
 */
export function thinkTeam(state, team, dt) {
  const ball = state.ball;
  const mates = byDistanceToBall(state.players, team, ball);
  const carrier = mates[0] ?? null;
  const inputs = new Map();

  for (const p of mates) {
    if (p === carrier) {
      inputs.set(p, decideWithBall(state, p));
    } else {
      inputs.set(p, decideWithoutBall(state, p, carrier));
    }
  }
  return inputs;
}

/**
 * A number that wobbles about zero, from the match's own random source. The same seed gives
 * the same wobble, so a match is the same match every time it is played.
 */
export function wobble(state, scale = AI.wobble) {
  return (state.random() * 2 - 1) * scale;
}

/** What a player does when their team does not have the ball. */
function decideWithoutBall(state, p, carrier) {
  const ball = state.ball;
  const spot = shapeSpot(p, ball);
  const chase = dist(p.x, p.y, ball.x, ball.y);

  // The two closest defenders press the ball; the rest hold the shape.
  const isPresser = p.role === 'defender' && chase < 15 + wobble(state, 3);
  const isSecond = p.role === 'defender' && chase < 24;

  let tx = spot.x;
  let ty = spot.y;

  if (isPresser) {
    // Go to where the ball will be, not where it is.
    const lead = 0.22;
    tx = ball.x + ball.vx * lead;
    ty = ball.y + ball.vy * lead;
  } else if (isSecond) {
    tx = (ball.x + spot.x) / 2;
    ty = (ball.y + spot.y) / 2;
  } else if (p.role === 'forward') {
    // The striker runs beyond the ball, towards the goal, to be in the passing lane.
    const attackingRight = p.team === 'home';
    tx = clamp(ball.x + (attackingRight ? 9 : -9), 8, PITCH.width - 8);
    ty = clamp(ball.y + (ball.y > PITCH.height / 2 ? -6 : 6), 5, PITCH.height - 5);
  }

  // A keeper stays on their line unless the ball is loose in front of them.
  if (p.role === 'keeper') {
    const loose = ball.lastTouchTeam !== p.team && dist(ball.x, ball.y, p.x, p.y) < 12;
    if (!loose) return { x: 0, y: 0, sprint: false };
  }

  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.7) return { x: 0, y: 0, sprint: false };
  // Move slowly when nearly in place, so the players do not shuffle about.
  const throttle = Math.min(1, d / 3);
  return {
    x: (dx / d) * throttle,
    y: (dy / d) * throttle,
    sprint: (isPresser || isSecond) && p.stamina > 0.3,
  };
}

/** What a player does when the ball is theirs: run with it, pass it, or shoot it. */
function decideWithBall(state, p) {
  const ball = state.ball;
  const attackingRight = p.team === 'home';
  const goalX = attackingRight ? PITCH.width : 0;
  const goalY = PITCH.height / 2;

  const toGoal = Math.hypot(goalX - ball.x, goalY - ball.y);
  const angleOff = Math.abs(ball.y - goalY) / Math.max(6, toGoal);

  // A defender under pressure near their own goal clears it.
  const underPressure = state.pressure > 0.55 && toGoal < 27;
  const ownHalf = attackingRight ? ball.x < 27 : ball.x > PITCH.width - 27;

  // A shot is worth taking when the goal is in front and the angle is good.
  if (toGoal < AI.shootRange && angleOff < AI.shootGoodAngle && !underPressure) {
    p.intent += AI.rethink;
    if (p.intent > 0.16) {
      p.intent = 0;
      // The shot goes at a corner of the goal, not at the middle of the goal line: the
      // keeper covers the middle, so the far corner is the chance.
      const side = ball.y < goalY ? -1 : 1;
      const corner = goalY + side * (PITCH.goalWidth * 0.42) + wobble(state, 0.7);
      return { x: 0, y: 0, sprint: false, action: 'shoot', aim: { x: goalX, y: corner } };
    }
  }

  // A pass: to a team-mate ahead of the ball, in space.
  const passTarget = findPassTarget(state, p);
  if (passTarget) {
    p.intent += AI.rethink;
    if (p.intent > 0.24) {
      p.intent = 0;
      return { x: 0, y: 0, sprint: false, action: 'pass', aim: { x: passTarget.x, y: passTarget.y }, teammate: passTarget };
    }
  }

  // Otherwise: carry the ball towards the goal.
  p.intent = 0;
  const targetY = clamp(goalY + (ball.y - goalY) * 0.35, 6, PITCH.height - 6);
  const dx = goalX - p.x;
  const dy = targetY - p.y;
  const d = Math.hypot(dx, dy) || 1;
  return {
    x: dx / d,
    y: dy / d,
    sprint: p.stamina > 0.28 && toGoal > 6,
    action: 'carry',
  };
}

/** The best teammate to pass to: ahead of the ball, in space, and not blocked. */
function findPassTarget(state, p) {
  const ball = state.ball;
  const attackingRight = p.team === 'home';
  let best = null;
  let bestScore = -Infinity;

  for (const mate of state.players) {
    if (mate.team !== p.team || mate === p) continue;
    if (mate.role === 'keeper') continue;
    const d = dist(p.x, p.y, mate.x, mate.y);
    if (d < 3.5 || d > AI.passRange) continue;

    // A pass should go forwards.
    const forward = attackingRight ? mate.x - p.x : p.x - mate.x;
    if (forward < -1.2) continue;

    // The pass should not run through an opponent.
    const blocked = passIsBlocked(state, p, mate);
    if (blocked) continue;

    // Prefer a mate who is on the move, in space, and ahead.
    const space = spaceAround(state, mate);
    const lane = Math.min(1, forward / 14);
    const score = forward * 0.9 + space * 5 + lane * 4 - d * 0.12 + wobble(state, 2.2);
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/** True when an opponent stands on the line between two points. */
function passIsBlocked(state, from, to) {
  for (const opp of state.players) {
    if (opp.team === from.team) continue;
    const hit = pointSegment(opp.x, opp.y, from.x, from.y, to.x, to.y);
    if (hit.dist < PLAYER.radius + 0.9) return true;
  }
  return false;
}

/** How much room a player has, in metres: the distance to the nearest opponent. */
function spaceAround(state, p) {
  let space = 11;
  for (const opp of state.players) {
    if (opp.team === p.team) continue;
    space = Math.min(space, dist(p.x, p.y, opp.x, opp.y));
  }
  return space;
}
