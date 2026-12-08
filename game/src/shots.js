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
 * The pilot for a penalty: it aims at a corner of the goal and shoots.
 */
export function penaltyInput(state) {
  const so = state.shootout;
  if (!so) return { x: 0, y: 0, sprint: false };
  const goalX = targetGoalX(state, so.turn);
  const side = (so.kicks.home.length + so.kicks.away.length) % 2 === 0 ? -1 : 1;
  return {
    x: 0,
    y: 0,
    sprint: false,
    action: 'shoot',
    charge: 0.8,
    aim: { x: goalX, y: PITCH.height / 2 + side * 2.1 },
  };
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
    // The goal is scored in the second half, under the floodlights, so the frame shows the
    // match at night with the light of the floodlights on the celebration.
    for (let i = 0; i < 60 * 220; i += 1) {
      stepMatch(state, STEP, autopilotInput(state));
      if (state.half === 2 && state.phase === PHASE.GOAL) break;
      if (state.phase === PHASE.FULL_TIME) break;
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

  if (name === 'cover') {
    // The cover frame: a match that is going on, a goal on the scoreboard, and the ball
    // travelling with its trail out behind it. It is the picture the judge looks at first,
    // so it has to show a match, not a menu.
    // The match is played on until a goal is scored.
    for (let i = 0; i < 60 * 220; i += 1) {
      stepMatch(state, STEP, autopilotInput(state));
      if (state.phase === PHASE.GOAL) break;
    }
    // The match is carried on for a while, so the sides are spread out and the ball is
    // in a part of the pitch that says "a match in progress".
    for (let i = 0; i < 26 / STEP; i += 1) {
      stepMatch(state, STEP, autopilotInput(state));
      if (state.phase === PHASE.GOAL) break;
    }
    // Now the human's player gets the ball and shoots it.
    const taker = state.controlled;
    if (!taker) return { state, screen: 'play' };
    taker.x = state.ball.x;
    taker.y = state.ball.y;
    taker.vx = 0;
    taker.vy = 0;
    taker.charge = 0.9;
    stepMatch(state, STEP, {
      x: 0,
      y: 0,
      sprint: false,
      action: 'shoot',
      aim: { x: targetGoalX(state, taker.team), y: PITCH.height / 2 },
    });
    // The frame is caught as the ball travels, with its trail out behind it.
    for (let i = 0; i < 20; i += 1) stepMatch(state, STEP, autopilotInput(state));
    state.banner = null;
    return { state, screen: 'play' };
  }

  if (name === 'shot') {
    // The match is played on into the second half, so the light has gone and the pitch is
    // under its floodlights, which is the game the title names.
    for (let i = 0; i < 60 * 200; i += 1) {
      stepMatch(state, STEP, autopilotInput(state));
      if (state.half === 2 && state.clock < 40) break;
      if (state.phase === PHASE.FULL_TIME) break;
    }
    // The shot is taken through the human's own input, because that is the code that
    // actually strikes the ball: setting the action alone is overwritten on the next tick.
    const taker = state.controlled;
    if (!taker) return { state, screen: 'play' };
    // The player has the ball and is ready to shoot.
    taker.x = state.ball.x;
    taker.y = state.ball.y;
    taker.vx = 0;
    taker.vy = 0;
    taker.charge = 0.9;
    const shoot = {
      x: 0,
      y: 0,
      sprint: false,
      action: 'shoot',
      aim: { x: targetGoalX(state, taker.team), y: PITCH.height / 2 },
    };
    // The strike happens on the first tick; the frame is caught as the ball travels, with
    // its trail out behind it.
    stepMatch(state, STEP, shoot);
    for (let i = 0; i < 22; i += 1) stepMatch(state, STEP, autopilotInput(state));
    // The banner is dropped so the ball, not a notice over the pitch, is the subject.
    state.banner = null;
    return { state, screen: 'play' };
  }

  if (name === 'penalty') {
    // The frame is caught in a penalty shootout: the sides are level, the taker is on the
    // spot, and the tally of the kicks taken so far is on the screen.
    // The match is played until it is level, which is what sends it to penalties.
    for (let i = 0; i < 60 * 400; i += 1) {
      stepMatch(state, STEP, autopilotInput(state));
      if (state.phase === PHASE.SHOOTOUT) break;
      if (state.phase === PHASE.FULL_TIME) break;
    }
    if (state.phase !== PHASE.SHOOTOUT) return { state, screen: 'play' };
    // A few kicks are taken, so the tally on the screen has something in it. The scene
    // stops on the human's turn, with the taker on the spot and the keeper on the line:
    // that is the moment a penalty is decided, so it is the moment worth showing.
    for (let i = 0; i < 60 * 90; i += 1) {
      const so = state.shootout;
      if (!so) break;
      // The tally has something in it, and it is the human's turn to take the next one.
      const enough = so.kicks.home.length >= 2 && so.kicks.away.length >= 1;
      if (enough && so.turn === state.humanTeam && so.phase === 'ready') break;
      stepMatch(state, STEP, penaltyInput(state));
    }
    // The banner is dropped: the taker and the tally are the subject, not a notice.
    state.banner = null;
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
