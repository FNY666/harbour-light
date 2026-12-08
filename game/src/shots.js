// The screenshot scenes. Each one plays the real rules forward from a fresh match with a
// simple autopilot at the keyboard, so the frames are what a short match really looks like
// and the same seed always gives the same frame.

import { KICK, MATCH, PITCH, attacksRight, targetGoalX } from './config.js';
import { createMatch, EVENT, PHASE, stepMatch } from './match.js';
import { byDistanceToBall } from './players.js';

const STEP = 1 / 60;

/**
 * A pilot that plays the human's team: it runs towards the ball, passes when it can and
 * shoots when the goal is there. It is deliberately simple: the frame only has to look
 * like a real game being played.
 */
export function autopilotInput(state) {
  const p = state.controlled;
  if (!p) return { x: 0, y: 0, sprint: false };

  const ball = state.ball;
  const goalX = targetGoalX(state, p.team);
  const toGoal = Math.hypot(goalX - ball.x, PITCH.height / 2 - ball.y);
  const angleOff = Math.abs(ball.y - PITCH.height / 2) / Math.max(6, toGoal);

  // Has the ball?
  const hasBall = Math.hypot(ball.x - p.x, ball.y - p.y) < 1.9;

  if (hasBall) {
    // Shoot when the goal is in front, but not every time the player is in range: a
    // striker who shoots from thirty metres every time is not playing football.
    state.pilotShot = (state.pilotShot ?? 0) + 1 / 60;
    if (toGoal < 18 && angleOff < 0.5 && state.pilotShot > 0.7) {
      state.pilotShot = 0;
      return {
        x: 0,
        y: 0,
        sprint: false,
        action: 'shoot',
        aim: { x: goalX, y: PITCH.height / 2 + (ball.y - PITCH.height / 2) * 0.2 },
      };
    }
    // Otherwise pass to the best team-mate ahead, but not on every tick: a player who
    // passes the ball every time they touch it is not playing football.
    state.pilotThought = (state.pilotThought ?? 0) + 1 / 60;
    if (state.pilotThought > 0.55) {
      state.pilotThought = 0;
      const mate = findMate(state, p);
      if (mate) {
        return { x: 0, y: 0, sprint: false, action: 'pass', aim: { x: mate.x, y: mate.y } };
      }
    }
    // Or carry it.
    const dx = goalX - p.x;
    const dy = (PITCH.height / 2 - p.y) * 0.4;
    const d = Math.hypot(dx, dy) || 1;
    return { x: dx / d, y: dy / d, sprint: p.stamina > 0.3, action: 'carry' };
  }

  // Chase the ball, but stay behind it.
  const lead = 0.2;
  const tx = ball.x + ball.vx * lead;
  const ty = ball.y + ball.vy * lead;
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy) || 1;
  if (d < 0.6) return { x: 0, y: 0, sprint: false };
  return { x: dx / d, y: dy / d, sprint: p.stamina > 0.25, action: 'move' };
}

/** The nearest team-mate that is ahead of the ball and in space. */
function findMate(state, p) {
  const right = attacksRight(state, p.team);
  let best = null;
  let bestScore = -Infinity;
  for (const mate of state.players) {
    if (mate.team !== p.team || mate === p || mate.role === 'keeper') continue;
    const forward = right ? mate.x - p.x : p.x - mate.x;
    if (forward < 1) continue;
    let space = 14;
    for (const opp of state.players) {
      if (opp.team === mate.team) continue;
      space = Math.min(space, Math.hypot(opp.x - mate.x, opp.y - mate.y));
    }
    const score = forward + space * 0.7;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/**
 * Set up the named scene and return the screen that is drawn over it.
 * `name` is one of start, play, goal, shot or end.
 */
export function stageShot(name, seed = 1) {
  const state = createMatch(seed);

  if (name === 'start') {
    // The title card sits over a match that has not begun: the sides are in their places.
    for (let i = 0; i < 6 / STEP; i += 1) stepMatch(state, STEP, autopilotInput(state));
    // No banner over the title card: the card is the thing on the screen.
    state.banner = null;
    return { state, screen: 'title' };
  }

  if (name === 'goal') {
    // The frame is caught just after a goal: the banner is up and the crowd is on its feet.
    for (let i = 0; i < 60 * 220; i += 1) {
      stepMatch(state, STEP, autopilotInput(state));
      if (state.phase === PHASE.GOAL) break;
    }
    // The banner is held up for the frame.
    if (state.banner) state.banner.timer = 2.6;
    return { state, screen: 'play' };
  }

  if (name === 'end') {
    // The match is played right through to the final whistle.
    for (let i = 0; i < 60 * 400; i += 1) {
      stepMatch(state, STEP, autopilotInput(state));
      if (state.phase === PHASE.FULL_TIME) break;
    }
    return { state, screen: 'full' };
  }

  if (name === 'shot') {
    // The match is played on, then a shot is struck and the frame is caught a moment later.
    for (let i = 0; i < 40 / STEP; i += 1) stepMatch(state, STEP, autopilotInput(state));
    const p = state.controlled;
    if (p) {
      p.action = 'shoot';
      p.aim = { x: targetGoalX(state, p.team), y: PITCH.height / 2 };
      p.charge = 0.85;
    }
    for (let i = 0; i < 14; i += 1) stepMatch(state, STEP, autopilotInput(state));
    return { state, screen: 'play' };
  }

  // The play scene: the match runs on with the pilot playing the human's side.
  for (let i = 0; i < 95 / STEP; i += 1) {
    stepMatch(state, STEP, autopilotInput(state));
    // The ball's owner changes hands, and the possession is counted.
    if (state.ball.lastTouchTeam) {
      state.possessionTime[state.ball.lastTouchTeam] += STEP;
    }
    if (state.phase === PHASE.FULL_TIME) break;
  }
  return { state, screen: 'play' };
}
