// The brains. Every player on the computer has one: it decides where to run and what to do
// with the ball when the ball is theirs. The human player is driven by the keyboard instead,
// but the same vocabulary of actions is used for both.

import { BALL, KICK, PITCH, PLAYER, attacksRight, targetGoalX } from './config.js';
import { clamp, dist, pointSegment } from './geometry.js';
import { byDistanceToBall, shapeSpot } from './players.js';

export const AI = {
  // How far a player looks for a teammate to pass to.
  passRange: 20,
  // How far back a player will lay the ball off when there is nobody ahead of him.
  backPassRange: 9,
  // The distance a pass has to travel to count as safe.
  passSafe: 13,
  // How far from the goal a player may be and still have a shot worth taking.
  shootRange: 20,
  // How square-on the player must be before the shot is worth it.
  shootGoodAngle: 0.42,
  // How long a player thinks about a decision before taking it, in seconds.
  rethink: 0.22,
  // How long a player waits before shooting again.
  shotCooldown: 2.4,
  // How much a player's judgement wobbles, so the same team does not play the same way twice.
  wobble: 0.22,
};

/**
 * The whole team's mind for one tick. It returns the input each computer player should act on.
 */
export function thinkTeam(state, team, dt) {
  const ball = state.ball;
  // The thought belongs to the side that has the ball, and is lost when the ball changes
  // hands: the new carrier has to think for themselves. A touch by the same side keeps
  // the thought going, because it is the same side's move.
  if (state.thought.side !== ball.lastTouchTeam) {
    state.thought.shot = 0;
    state.thought.pass = 0;
    state.thought.clear = 0;
    state.thought.side = ball.lastTouchTeam;
  }
  const mates = byDistanceToBall(state.players, team, ball);
  // The player with the ball is the one who decides what happens next. If the ball is not
  // at anybody's feet, the player nearest to it goes and gets it.
  let carrier = null;
  for (const p of mates) {
    // The owner is the player the ball is actually at the feet of.
    const reach = (p.role === 'keeper' ? PLAYER.keeperReach : PLAYER.controlRadius) + BALL.radius + 0.3;
    if (p === ball.lastTouch && dist(p.x, p.y, ball.x, ball.y) <= reach) {
      carrier = p;
      break;
    }
  }
  if (!carrier) carrier = mates[0] ?? null;
  const inputs = new Map();

  for (const p of mates) {
    if (p === carrier) {
      inputs.set(p, decideWithBall(state, p, dt));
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
  const spot = shapeSpot(p, ball, state);

  // The nearest players press the ball; the rest hold the shape of the side. Only the
  // players who are actually close to the ball go and press, so that the side does not
  // sprint itself tired chasing a ball nobody can reach.
  const chasing = dist(p.x, p.y, ball.x, ball.y);
  const isPresser = chasing < 16 && p.role !== 'keeper';
  const isSecond = chasing < 26 && p.role !== 'keeper';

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
    const right = attacksRight(state, p.team);
    tx = clamp(ball.x + (right ? 9 : -9), 8, PITCH.width - 8);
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
function decideWithBall(state, p, dt) {
  const ball = state.ball;
  const right = attacksRight(state, p.team);
  const goalX = targetGoalX(state, p.team);
  const goalY = PITCH.height / 2;

  // A keeper who has the ball gets rid of it: they never carry it up the pitch.
  if (p.role === 'keeper') {
    const mate = findPassTarget(state, p, true);
    if (mate) {
      state.thought.pass += AI.rethink * dt;
      if (state.thought.pass > 0.26) {
        state.thought.pass = 0;
        return { x: 0, y: 0, sprint: false, action: 'pass', aim: { x: mate.x, y: mate.y }, teammate: mate };
      }
    }
    // Nobody to pass to: the keeper puts the ball up the pitch along the ground.
    return { x: 0, y: 0, sprint: false, action: 'keeperClear' };
  }

  const toGoal = Math.hypot(goalX - ball.x, goalY - ball.y);
  const angleOff = Math.abs(ball.y - goalY) / Math.max(6, toGoal);

  // A defender under pressure in their own half gets rid of it rather than risk it.
  const ownHalf = right ? ball.x < PITCH.width / 2 : ball.x > PITCH.width / 2;
  const underPressure = state.pressure > 0.55 && ownHalf && toGoal > 24;

  // Under pressure in our own half: hoof it clear rather than lose it.
  if (underPressure) {
    state.thought.clear += AI.rethink * dt;
    if (state.thought.clear > 0.30) {
      state.thought.clear = 0;
      state.thought.shot = 0;
      return { x: 0, y: 0, sprint: false, action: 'clear' };
    }
  }

  // A pass: to a team-mate ahead of the ball, in space.
  const passTarget = findPassTarget(state, p);

  // A shot is worth taking when the goal is in front and the angle is good. The player
  // waits a moment before pulling the trigger, and does not shoot again straight away.
  // A player who has a good pass on will play the pass instead of the shot: the pass is
  // the better chance, because it moves the ball past the defenders.
  const closeRange = toGoal < AI.closeShotRange;
  if (toGoal < AI.shootRange && angleOff < AI.shootGoodAngle && !underPressure && p.shotCooldown <= 0) {
    if (closeRange || !passTarget) {
      state.thought.shot += AI.rethink * dt;
      if (state.thought.shot > 0.30) {
        state.thought.shot = 0;
        state.thought.pass = 0;
        p.shotCooldown = AI.shotCooldown;
        // The shot goes at a corner of the goal, not at the middle of the goal line: the
        // keeper covers the middle, so the far corner is the chance.
        const side = ball.y < goalY ? -1 : 1;
        const corner = goalY + side * (PITCH.goalWidth * 0.42) + wobble(state, 0.7);
        return { x: 0, y: 0, sprint: false, action: 'shoot', aim: { x: goalX, y: corner } };
      }
    }
  }

  if (passTarget) {
    state.thought.pass += AI.rethink * dt;
    if (state.thought.pass > 0.26) {
      state.thought.pass = 0;
      state.thought.shot = 0;
      return { x: 0, y: 0, sprint: false, action: 'pass', aim: { x: passTarget.x, y: passTarget.y }, teammate: passTarget };
    }
    // The player is thinking about the pass: they hold the ball and keep the thought.
    return carryDecision(state, p, goalX, goalY);
  }

  // Otherwise: carry the ball towards the goal. There is no pass to think about now, so
  // that thought is cleared; the thought about shooting is kept, because the player is
  // still walking into range.
  state.thought.pass = 0;
  return carryDecision(state, p, goalX, goalY);
}

/**
 * Running with the ball towards the goal. The player stops at the edge of the box rather
 * than carrying the ball over the goal line, because a ball run out of play is a ball
 * lost.
 */
function carryDecision(state, p, goalX, goalY) {
  const ball = state.ball;
  const toGoal = Math.hypot(goalX - ball.x, goalY - ball.y);
  const targetY = clamp(goalY + (ball.y - goalY) * 0.35, 6, PITCH.height - 6);
  // The line the player stops at: in front of the goal, at the edge of the penalty area.
  const stopX = goalX === 0 ? PITCH.penaltyDepth + 1.5 : PITCH.width - PITCH.penaltyDepth - 1.5;
  const dx = goalX === 0 ? stopX - p.x : stopX - p.x;
  const dy = targetY - p.y;
  const d = Math.hypot(dx, dy) || 1;
  // Once the player is at the edge of the box, the ball is not carried any further
  // towards the goal: they wait for a pass or take the shot.
  const atBox = goalX === 0 ? p.x < stopX + 2 : p.x > stopX - 2;
  const runX = atBox ? 0 : dx;
  const len = Math.hypot(runX, dy);
  if (len < 0.5) return { x: 0, y: 0, sprint: false, action: 'carry' };
  return {
    x: runX / len,
    y: dy / len,
    sprint: p.stamina > 0.28 && toGoal > 6 && !atBox,
    action: 'carry',
  };
}

/**
 * The best teammate to pass to: ahead of the ball, in space, and not blocked. A keeper
 * passes differently: they want a short safe ball out of their own half, not a pass
 * forwards.
 */
function findPassTarget(state, p, forKeeper = false) {
  const ball = state.ball;
  const right = attacksRight(state, p.team);
  let best = null;
  let bestScore = -Infinity;

  for (const mate of state.players) {
    if (mate.team !== p.team || mate === p) continue;
    if (mate.role === 'keeper' && !forKeeper) continue;
    const d = dist(p.x, p.y, mate.x, mate.y);
    if (d < 2.6 || d > AI.passRange) continue;

    // A pass should go forwards, but a player who has run past everybody can still lay it
    // off backwards rather than carry it on his own.
    const forward = right ? mate.x - p.x : p.x - mate.x;
    if (forward < -1.2 && d > AI.backPassRange) continue;

    // The pass should not run through an opponent.
    const blocked = passIsBlocked(state, p, mate);
    if (blocked) continue;

    if (forKeeper) {
      // A keeper wants a short ball to a team-mate in their own half, in space.
      const space = spaceAround(state, mate);
      const score = space * 4 - d * 0.5 + wobble(state, 2.2);
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
      continue;
    }

    // Prefer a mate who is on the move, in space, and ahead.
    const space = spaceAround(state, mate);
    const lane = Math.min(1, Math.max(0, forward) / 14);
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
