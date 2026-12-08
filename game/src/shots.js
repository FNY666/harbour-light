// The screenshot scenes. Each one plays the real rules forward from a fresh match with a
// simple autopilot at the keyboard, so the frames are what a short match really looks like
// and the same seed always gives the same frame.

import { KICK, MATCH, PITCH } from './config.js';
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
  const attackingRight = p.team === 'home';
  const goalX = attackingRight ? PITCH.width : 0;
  const toGoal = Math.hypot(goalX - ball.x, PITCH.height / 2 - ball.y);
  const angleOff = Math.abs(ball.y - PITCH.height / 2) / Math.max(6, toGoal);

  // Has the ball?
  const hasBall = Math.hypot(ball.x - p.x, ball.y - p.y) < 1.9;

  if (hasBall) {
    // Shoot when the goal is in front.
    if (toGoal < 26 && angleOff < 0.5) {
      return {
        x: 0,
        y: 0,
        sprint: false,
        action: 'shoot',
        aim: { x: goalX, y: PITCH.height / 2 + (ball.y - PITCH.height / 2) * 0.2 },
      };
    }
    // Otherwise pass to the best team-mate ahead.
    const mate = findMate(state, p);
    if (mate) {
      return { x: 0, y: 0, sprint: false, action: 'pass', aim: { x: mate.x, y: mate.y } };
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
  const attackingRight = p.team === 'home';
  let best = null;
  let bestScore = -Infinity;
  for (const mate of state.players) {
    if (mate.team !== p.team || mate === p || mate.role === 'keeper') continue;
    const forward = attackingRight ? mate.x - p.x : p.x - mate.x;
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
 * `name` is one of start, play, shot or end.
 */
export function stageShot(name, seed = 1) {
  const state = createMatch(seed);
  const limit = name === 'end' ? MATCH.durationSec + 4 : name === 'play' ? 34 : 6;

  for (let i = 0; i < limit / STEP; i += 1) {
    // The pilot takes over the controlled player.
    const input = autopilotInput(state);
    stepMatch(state, STEP, input);
    // The ball's owner changes hands, and the possession is counted.
    if (state.ball.lastTouchTeam) {
      state.possessionTime[state.ball.lastTouchTeam] += STEP;
    }
    if (state.phase === PHASE.FULL_TIME) break;
  }

  if (name === 'start') {
    return { state, screen: 'title' };
  }
  if (name === 'end') {
    // The card is shown when the match is over; if it has not finished, run it on.
    if (state.phase !== PHASE.FULL_TIME) {
      for (let i = 0; i < 120; i += 1) {
        stepMatch(state, STEP, autopilotInput(state));
        if (state.phase === PHASE.FULL_TIME) break;
      }
    }
    return { state, screen: 'full' };
  }
  if (name === 'shot') {
    // A frame with a shot in the air: the ball is struck and the scene is caught a moment later.
    const p = state.controlled;
    if (p) {
      p.action = 'shoot';
      p.aim = { x: p.team === 'home' ? PITCH.width : 0, y: PITCH.height / 2 };
      p.charge = 0.85;
    }
    for (let i = 0; i < 14; i += 1) stepMatch(state, STEP, autopilotInput(state));
    return { state, screen: 'play' };
  }
  return { state, screen: 'play' };
}
